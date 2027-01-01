import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Command } from 'commander';
import { isCanupError, type Action, type StripeStatusResult } from '@canup/contracts';
import { CanupClient } from '../api-client.js';
import { backgroundLoginLink, readBackgroundLogin } from '../auth/background-login.js';
import { loadApiKey, loadCredentials } from '../auth/token-store.js';
import { LoginStoppedError } from '../auth/oauth-server.js';
import { discoverActions } from '../config/actions-discovery.js';
import { apiKeyFromEnv } from '../config/api-key-env.js';
import { getActionsDir, type LoadedProject } from '../config/project-config.js';
import { loadValidProjectConfig, requireClient } from '../config/require-project.js';
import { readAppSource, type AppSource } from '../lib/app-source.js';
import { appNameProblem, canvaAppIdProblem } from '../lib/canva-app.js';
import { CLI_COMMAND } from '../lib/command.js';
import { USAGE_ERROR_EXIT_CODE } from '../lib/exit-codes.js';
import { plansPageUrl, stripePageUrl } from '../lib/payments.js';
import { reportApiError } from '../ui/api-errors.js';
import { error, hint, success } from '../ui/output.js';
import {
  detectCanvaAppId,
  ensureProjectKey,
  missingUiCommand,
  REFUSED_APP_CODES,
  registerOrFindApp,
  setUpFolder,
} from './init.js';

const NEXT = `${CLI_COMMAND} next`;
const LOCAL_DOCS = 'node_modules/@canup/ui/docs';

/** The setup's steps, in order; each is numbered by its place here. */
const STEPS = {
  plan: { title: 'agree on the plan', who: 'you, then the person' },
  signIn: { title: 'sign in to CanUp', who: 'the person' },
  action: { title: 'create the action', who: 'you' },
  button: { title: 'put the button in the app', who: 'you' },
  payments: { title: 'payments and a trial in Canva', who: 'the person' },
} as const;
type Step = keyof typeof STEPS;

/** Print a step: what it is, who does it, and what to do. Plain text, as a coding agent reads it. */
function printStep(step: Step, lines: string[]): void {
  const names = Object.keys(STEPS);
  const { title, who } = STEPS[step];
  console.log(
    [
      `STEP ${names.indexOf(step) + 1} of ${names.length}: ${title}`,
      `WHO: ${who}`,
      '',
      ...lines,
    ].join('\n'),
  );
}

/** A value as one shell argument: in double quotes, or in single ones when a shell would read into it. */
function shellArgument(value: string): string {
  return /["$`\\!]/.test(value) ? `'${value.replaceAll("'", `'\\''`)}'` : `"${value}"`;
}

const nextWithName = (name: string | undefined): string =>
  `${NEXT} --name ${name === undefined ? '"<the name they agreed to>"' : shellArgument(name)}`;

function printPlanStep(): void {
  printStep('plan', [
    '1. Read the app and find the button that runs its main feature.',
    '2. Send the person one short message with your plan:',
    '   - which button will use credits;',
    '   - the name their users will see next to the credits;',
    '   - whether the feature needs a server, for example to hide an API key;',
    `   - that ${CLI_COMMAND} installs @canup/ui and adds a short CanUp note to AGENTS.md;`,
    '   - what they will do themselves: sign in to CanUp (they can create a free account there), connect Stripe in test mode, create a paid plan, and try the app in Canva.',
    '3. Wait for their OK. Change nothing before.',
    '',
    `WHEN THEY AGREE, OR IF THEY ALREADY DID, RUN: ${nextWithName(undefined)}`,
  ]);
}

/** Start a sign-in, or show the link of the one already waiting. */
async function printSignInStep(command: string): Promise<void> {
  const login = readBackgroundLogin();
  if (login?.state === 'waiting') {
    console.log("Not signed in yet: the person hasn't clicked Authorize.\n");
  } else if (login?.state === 'failed') {
    console.log(`The last sign-in stopped: ${login.reason}\n`);
  }
  const url = await backgroundLoginLink();
  printStep('signIn', [
    'Send the person this message, then stop and wait for their reply:',
    '',
    '  Open this link on this computer, sign in to CanUp or create a free account, then click Authorize:',
    `  ${url}`,
    '',
    'The link keeps working while they create the account. Nothing has to stay running here.',
    '',
    `WHEN THEY SAY IT'S DONE, RUN: ${command}`,
  ]);
}

/** Register the app, or find it in the account, and set this folder up. */
async function linkApp(userKey: string, appId: string, name: string): Promise<void> {
  const client = new CanupClient({ token: userKey });
  const { email } = await client.getMe();
  const app = await registerOrFindApp(client, appId, name, { agreed: true });
  if (!app) return;
  await setUpFolder(client, process.cwd(), app.id);
  success(`Signed in as ${email}, and ${app.name} is linked to CanUp.`);
  console.log();
}

function printDeployStep(action: string): void {
  printStep('action', [
    `The code of "${action}" is in canup/actions/, and not on CanUp yet.`,
    `Write it, and test it with \`${CLI_COMMAND} actions test ${action}\`. Then ask the person if you can deploy it.`,
    '',
    `WHEN THEY AGREE, RUN: ${CLI_COMMAND} deploy ${action}`,
    `THEN RUN: ${NEXT}`,
  ]);
}

function printActionStep(): void {
  printStep('action', [
    'An action is the feature that uses credits. Name it after the button, in lowercase with hyphens, such as add-headline.',
    '',
    `RUN: ${CLI_COMMAND} actions new <name>`,
    `THEN RUN: ${NEXT}`,
    '',
    `If the feature needs a server, follow steps 1 to 5 of ${LOCAL_DOCS}/guides/run-backend-code.md instead, then run ${NEXT}.`,
  ]);
}

function printButtonStep(actions: string[], source: AppSource): void {
  const { usedActions, unknownActions, showsSubscription, filesWithButtons } = source;
  const missing = [
    ...unknownActions.map(
      (action) =>
        `- The app uses the action "${action}", which CanUp doesn't have. It has: ${actions.join(', ')}.`,
    ),
    ...(usedActions.length === 0 ? ['- No button uses an action yet.'] : []),
    ...(showsSubscription ? [] : ["- <SubscriptionStatus /> isn't in the app yet."]),
  ];
  printStep('button', [
    'What is missing:',
    ...missing,
    '',
    `Files with buttons: ${filesWithButtons.join(', ') || 'none found'}`,
    "Replace the feature's <Button> with this, and keep its label, variant, stretch and disabled:",
    '',
    "  import { ActionButton, SubscriptionStatus } from '@canup/ui';",
    '',
    `  <ActionButton action="${usedActions[0] ?? actions[0]}" onSuccess={theOldOnClick} variant="primary" stretch>`,
    '    The same label',
    '  </ActionButton>',
    '  <SubscriptionStatus />',
    '',
    'The old onClick becomes onSuccess. Remove loading and pressed: the button sets them.',
    `If the action's code runs on CanUp, onSuccess receives its result: see ${LOCAL_DOCS}/guides/run-backend-code.md.`,
    `If the app has tests, add the stand-in from "In tests" in ${LOCAL_DOCS}/reference/components.md.`,
    "Then run the app's own type check, lint and tests, and fix what fails.",
    '',
    `THEN RUN: ${NEXT}`,
  ]);
}

function printPaymentsStep(appId: string, action: string, stripe: StripeStatusResult): void {
  const connected = stripe.mode !== null && stripe.state !== 'key_invalid';
  if (connected && stripe.mode === 'live') {
    success(`CanUp is set up, and payments are real. Plans: ${plansPageUrl(appId)}`);
    return;
  }
  const steps = [
    ...(connected
      ? []
      : [
          `Connect Stripe in test mode, free: ${stripePageUrl(appId)} (click Create a test key, then paste the key on that page, never in this chat)`,
        ]),
    `Create a paid plan: ${plansPageUrl(appId)} (New plan, set its credits for ${action}, Save changes, then Add price)`,
    'Start the app and open its preview in Canva. In Chrome, click Allow if it asks about your local network.',
    'Use up the free credits, click the link to get more, and pay with the test card 4242 4242 4242 4242, any future date and any CVC. Nobody is charged.',
  ];
  printStep('payments', [
    `Your part is done: the app uses "${action}", and CanUp knows it.`,
    'Tell the person what you changed, then send them these steps as they are, links included:',
    '',
    ...steps.map((step, index) => `  ${index + 1}. ${step}`),
    '',
    'At the end the app says "You\'re subscribed". Before real users pay, they follow https://canup.link/docs/guides/go-live.',
  ]);
}

/** The actions whose code is in this project and not on CanUp. */
function undeployedActions(actionsDir: string, remote: Action[]): string[] {
  const deployed = new Set(remote.filter((action) => action.deployed).map(({ slug }) => slug));
  return discoverActions(actionsDir)
    .map(({ name }) => name)
    .filter((name) => !deployed.has(name));
}

/** The steps of a linked app, from what CanUp and its source say. */
async function printLinkedAppStep({ projectRoot }: LoadedProject): Promise<void> {
  const install = missingUiCommand(projectRoot);
  if (install !== null) {
    console.log(`@canup/ui isn't installed in this app.\n\nRUN: ${install}\nTHEN RUN: ${NEXT}`);
    return;
  }

  const { config, canupDir, client } = requireClient();
  const [remote, stripe] = await Promise.all([
    client.listActions(config.appId),
    client.stripeStatus(config.appId),
  ]);
  const actions = remote.map(({ slug }) => slug);
  const source = readAppSource(projectRoot, actions);
  const wanted = [...source.usedActions, ...source.unknownActions];
  const undeployed = undeployedActions(getActionsDir(canupDir, config), remote).find(
    (name) => wanted.length === 0 || wanted.includes(name),
  );
  if (undeployed !== undefined) printDeployStep(undeployed);
  else if (actions.length === 0) printActionStep();
  else if (
    wanted.length !== source.usedActions.length ||
    wanted.length === 0 ||
    !source.showsSubscription
  ) {
    printButtonStep(actions, source);
  } else printPaymentsStep(config.appId, source.usedActions[0], stripe);
}

/** True when the linked app is in the account that is signed in. */
async function isInAccount(userKey: string, appId: string): Promise<boolean> {
  const apps = await new CanupClient({ token: userKey }).listApps();
  return apps.some(({ id }) => id === appId);
}

/** What stops a folder from being linked, in words the agent can act on; null when nothing does. */
function folderProblem(appId: string | null): string | null {
  if (!existsSync(join(process.cwd(), 'package.json'))) {
    return `No package.json here. Run \`${NEXT}\` in the Canva app's folder.`;
  }
  if (appId === null) {
    return `No Canva App ID found. Ask the person for it (in Canva's Developer Portal, under Your apps; the address of the app's page works too), write it in .env as CANVA_APP_ID=<ID>, then run \`${NEXT}\`.`;
  }
  const problem = canvaAppIdProblem(appId);
  return problem && `CANVA_APP_ID in .env: ${problem}`;
}

/** Do what can be done without the person, then print the one step that comes next. */
async function runNext(name: string | undefined): Promise<void> {
  const project = loadValidProjectConfig();
  const credentials = loadCredentials();

  if (project) {
    const hasKey = (apiKeyFromEnv() ?? loadApiKey(project.config.appId)) !== null;
    if (!hasKey) {
      if (!credentials) {
        await printSignInStep(name === undefined ? NEXT : nextWithName(name));
        return;
      }
      // An app the account doesn't have would be registered: that is agreed on first.
      if (name === undefined && !(await isInAccount(credentials.userKey, project.config.appId))) {
        printPlanStep();
        return;
      }
      await ensureProjectKey(project, name, { agreed: true });
    }
    await printLinkedAppStep(project);
    return;
  }

  const appId = detectCanvaAppId();
  const problem = folderProblem(appId) ?? (name === undefined ? null : appNameProblem(name));
  if (problem || appId === null) {
    error(problem ?? '');
    process.exit(USAGE_ERROR_EXIT_CODE);
    return;
  }
  if (name === undefined) {
    printPlanStep();
    return;
  }
  if (!credentials) {
    await printSignInStep(nextWithName(name));
    return;
  }
  await linkApp(credentials.userKey, appId, name);
  const linked = loadValidProjectConfig();
  if (linked) await printLinkedAppStep(linked);
}

/**
 * Register the `next` command: the guided setup a coding agent follows. It
 * never asks and never waits, so an agent can run it again at any time, in a
 * new session too, and get the step the app is really at.
 */
export function registerNextCommand(program: Command): void {
  program
    .command('next')
    .description('Add CanUp to this app step by step: says the next step, and who does it')
    .option('--name <name>', "Your app's name, as its users will see it, once you agreed on it")
    .action(async ({ name }: { name?: string }) => {
      try {
        await runNext(name);
      } catch (err) {
        const explained =
          err instanceof LoginStoppedError ||
          (isCanupError(err) && REFUSED_APP_CODES.has(err.code));
        if (explained) error(err.message);
        else if (!reportApiError(err, loadValidProjectConfig() ? 'app' : 'user')) {
          error(err instanceof Error ? err.message : String(err));
          hint(`Once that's solved, run \`${NEXT}\` again.`);
        }
        process.exit(1);
      }
    });
}
