import type { Command } from 'commander';
import type { PackageJson } from 'type-fest';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { confirm, input, select, Separator } from '@inquirer/prompts';
import {
  CONFIG_HOME_DIR,
  loadApiKey,
  loadCredentials,
  saveApiKey,
  type UserCredentials,
} from '../auth/token-store.js';
import { LoginStoppedError } from '../auth/oauth-server.js';
import { backgroundLoginLink, SignInNeededError } from '../auth/background-login.js';
import { performLogin } from '../auth/perform-login.js';
import { CanupClient } from '../api-client.js';
import { loadValidProjectConfig } from '../config/require-project.js';
import {
  saveProjectConfig,
  CANUP_DIR,
  CONFIG_FILE,
  DEFAULT_ACTIONS_DIR,
  type LoadedProject,
} from '../config/project-config.js';
import { listCanvaApps, type CanvaApp } from '../lib/canva-cli.js';
import {
  appNameProblem,
  canvaAppIdFrom,
  canvaAppIdProblem,
  isUnknownToCanva,
} from '../lib/canva-app.js';
import {
  addCommand,
  installCommand,
  packageManagerOf,
  runInstall,
} from '../lib/package-manager.js';
import { addCanupNote, agentFilesForNote, refreshCanupNotes } from '../config/agents-file.js';
import {
  CanupError,
  isCanupError,
  type ApiKeyCreateResult,
  type App,
  type AppListItem,
} from '@canup/contracts';
import { USAGE_ERROR_EXIT_CODE } from '../lib/exit-codes.js';
import { success, error, hint, info, label } from '../ui/output.js';
import { reportApiError } from '../ui/api-errors.js';
import { createSpinner } from '../ui/spinner.js';
import {
  PROMPT_CANCELLED_EXIT_CODE,
  isPromptCancelled,
  reportPromptCancelled,
} from '../ui/prompts.js';
import { CLI_VERSION } from '../version.js';
import { canupUrl, plansPageUrl, turnOnRealPayments } from '../lib/payments.js';
import { CLI_COMMAND } from '../lib/command.js';
import { canAsk } from '../lib/terminal.js';

/** The longest name CanUp accepts for a key. */
const KEY_NAME_MAX_LENGTH = 96;

/** `YYYY-MM-DD`, the date part of an ISO 8601 timestamp. */
const ISO_DATE_LENGTH = 10;

/** What macOS adds to a computer's name: `<name>.local`. */
const LOCAL_HOST_SUFFIX = /\.local$/i;

/**
 * The name of a project key this computer creates, as the dashboard lists it:
 * the computer and the day (UTC), so keys made on two computers, or on two
 * days, can be told apart. A host too long for the limit is shortened.
 */
function projectKeyName(): string {
  const prefix = 'CanUp CLI on ';
  const suffix = ` (${new Date().toISOString().slice(0, ISO_DATE_LENGTH)})`;
  // macOS names computers `<name>.local`: the suffix says nothing.
  const host = hostname().replace(LOCAL_HOST_SUFFIX, '');
  return `${prefix}${host.slice(0, KEY_NAME_MAX_LENGTH - prefix.length - suffix.length)}${suffix}`;
}

/** The app picker's choice for an app it does not list. */
const OTHER_APP = '__other__';

/**
 * Why CanUp refuses to register an app, each answered with a message for the
 * developer: another account has it, or Canva knows no app with its ID.
 */
export const REFUSED_APP_CODES: ReadonlySet<string> = new Set([
  'APP_OWNERSHIP_CONFLICT',
  'CANVA_APP_NOT_FOUND',
]);

/** Where Canva tells CanUp that a user uninstalled the app, under the CanUp URL. */
const CANVA_UNINSTALL_PATH = '/canva/uninstall';

/** What a declined registration prints; nothing was registered or written. */
const NOTHING_CHANGED_MESSAGE = 'Nothing changed.';

const NO_APP_ID_MESSAGE =
  'No Canva App ID found. Pass --app-id or set CANVA_APP_ID in .env when not running in a terminal.';

const NO_MANIFEST_MESSAGE = `No package.json here. Run \`${CLI_COMMAND} init\` in your Canva app's folder.`;

const NO_APP_NAME_MESSAGE =
  "Your Canva app's name is missing. Pass it with --name when not running in a terminal; users see it in credit and subscription messages.";

/**
 * `CANVA_APP_ID=<value>` in a .env file. The value stays on its line and ends
 * at whitespace, a quote or a `#` comment, so a blank value does not match.
 */
const CANVA_APP_ID_LINE = /^[ \t]*CANVA_APP_ID[ \t]*=[ \t]*["']?([^\s"'#]+)/m;

/**
 * The `@canup/ui` range for a CLI version: a caret range from the same
 * major.minor, as the packages share major.minor and release patches
 * independently. Below 1.0 a caret range admits only patches of that minor;
 * from 1.0 it also admits later minors.
 */
export function uiDependencyRange(cliVersion: string): string {
  const [major, minor] = cliVersion.split('.');
  return `^${major}.${minor}.0`;
}

/**
 * Detect CANVA_APP_ID from a .env file in the current directory: an app ID,
 * or the address of the app's page in the Developer Portal, read as its ID.
 *
 * Returns the value if found, or null otherwise.
 */
export function detectCanvaAppId(): string | null {
  const envPath = join(process.cwd(), '.env');
  if (!existsSync(envPath)) return null;
  try {
    const content = readFileSync(envPath, 'utf-8');
    const value = CANVA_APP_ID_LINE.exec(content)?.[1];
    return value === undefined ? null : canvaAppIdFrom(value);
  } catch {
    return null;
  }
}

const READING_CANVA_MESSAGE = 'Reading your apps from Canva...';

/**
 * The apps in the developer's Canva account, or none when Canva's CLI is not
 * here or cannot tell; the developer is then asked instead.
 */
async function readCanvaApps(): Promise<CanvaApp[]> {
  const spin = createSpinner(READING_CANVA_MESSAGE);
  const apps = await listCanvaApps();
  spin.stop();
  return apps ?? [];
}

/** An app to register has no name, and without a terminal none can be asked. */
class MissingAppNameError extends Error {}

/**
 * The display name for an app being registered: --name when given, else the
 * name it has in Canva, else a prompt that suggests the directory name. End
 * users read this name in every credit and subscription message, so a folder
 * name is never taken unasked.
 */
async function resolveAppName(
  appId: string,
  nameOption: string | undefined,
  knownCanvaApps?: CanvaApp[],
): Promise<string> {
  if (nameOption) return nameOption.trim();
  const canvaApp = (knownCanvaApps ?? (await readCanvaApps())).find((app) => app.id === appId);
  if (canvaApp) {
    info(`Its name in Canva is "${canvaApp.name}".`);
    return canvaApp.name;
  }
  if (!canAsk()) throw new MissingAppNameError(NO_APP_NAME_MESSAGE);
  return input({
    message: "Your Canva app's name (users see it in credit and subscription messages):",
    default: basename(process.cwd()),
    validate: (v) => appNameProblem(v) ?? true,
  });
}

const CHECKING_CANVA_MESSAGE = 'Checking the app ID with Canva...';
const unknownToCanvaMessage = (appId: string) =>
  `Canva has no app with the ID '${appId}'. Copy it again from the Developer Portal.`;

/**
 * Stop before asking to register an app Canva doesn't have: CanUp would
 * refuse it, after the developer had answered every question.
 */
async function refuseUnknownToCanva(appId: string): Promise<void> {
  const spin = createSpinner(CHECKING_CANVA_MESSAGE);
  const unknown = await isUnknownToCanva(appId);
  spin.stop();
  if (unknown) {
    throw new CanupError('CANVA_APP_NOT_FOUND', unknownToCanvaMessage(appId), 422);
  }
}

/** An app this init links, and what was set up in the user's CanUp account already. */
interface LinkedApp {
  id: string;
  name: string;
  alreadyRegistered: boolean;
  stripeConnected: boolean;
}

const CHECKING_ACCOUNT_MESSAGE = 'Checking your CanUp account...';

/**
 * In a terminal, ask before registering a Canva app in the account that is
 * logged in (yes by default). Without one the flags are the consent, and the
 * account is only said.
 */
async function confirmRegistration(
  client: CanupClient,
  appId: string,
  name: string,
): Promise<boolean> {
  const spin = createSpinner(CHECKING_ACCOUNT_MESSAGE);
  let email: string;
  try {
    ({ email } = await client.getMe());
  } catch (err) {
    spin.fail(CHECKING_ACCOUNT_MESSAGE);
    throw err;
  }
  spin.succeed(`Logged in as ${email}`);
  if (!canAsk()) return true;
  return confirm({
    message: `Register ${appId} as "${name}" in ${email}'s CanUp account?`,
    default: true,
  });
}

/**
 * The app to link for a Canva App ID. One already in the user's account is
 * linked as it is: its name stays, and a different --name is reported, not
 * applied. Otherwise it is registered under the name from --name, Canva or the
 * prompt, after the user confirms, unless they `agreed` before; null when they
 * decline.
 */
export async function registerOrFindApp(
  client: CanupClient,
  appId: string,
  nameOption: string | undefined,
  known: {
    apps?: AppListItem[];
    canvaApps?: CanvaApp[];
    knownToCanva?: boolean;
    agreed?: boolean;
  } = {},
): Promise<LinkedApp | null> {
  const existing = (known.apps ?? (await client.listApps())).find((app) => app.id === appId);
  if (existing) {
    const { id, name, stripeConnected } = existing;
    return { id, name, alreadyRegistered: true, stripeConnected };
  }

  if (!known.knownToCanva) await refuseUnknownToCanva(appId);
  const name = await resolveAppName(appId, nameOption, known.canvaApps);
  if (!known.agreed && !(await confirmRegistration(client, appId, name))) return null;
  const app = await client.registerApp(appId, name);
  return { id: app.id, name: app.name, alreadyRegistered: false, stripeConnected: false };
}

/** A --name that differs from the name an existing app keeps is reported, not applied. */
function reportKeptName(name: string, nameOption: string | undefined): void {
  if (nameOption && nameOption.trim() !== name) {
    info(`Kept the name "${name}"; rename it in the dashboard.`);
  }
}

/** Say that the app was in the account already, and that its name was kept over a different --name. */
function reportExistingApp(app: LinkedApp, nameOption: string | undefined): void {
  if (!app.alreadyRegistered) return;
  info(`Linked to ${app.name}, already in your CanUp account.`);
  reportKeptName(app.name, nameOption);
}

/**
 * The command that gets {@link UI_PACKAGE} into a project that doesn't have
 * it; null when it is installed, here or in a folder above, as in a workspace.
 */
export function missingUiCommand(projectDir: string): string | null {
  const manifest = readManifest(projectDir);
  const listed = manifest?.dependencies?.[UI_PACKAGE] ?? manifest?.devDependencies?.[UI_PACKAGE];
  for (let dir = projectDir; ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'node_modules', UI_PACKAGE, 'package.json'))) return null;
    // Yarn's Plug'n'Play keeps packages out of node_modules.
    if (listed && existsSync(join(dir, '.pnp.cjs'))) return null;
    if (dirname(dir) === dir) break;
  }
  const manager = packageManagerOf(projectDir);
  return listed ? installCommand(manager) : addCommand(manager, UI_PACKAGE);
}

/** The package the app's components and hooks come from. */
const UI_PACKAGE = '@canup/ui';

/** The project's package.json in `dir`, or null when there is none that reads as JSON. */
function readManifest(dir: string): PackageJson | null {
  try {
    return JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')) as PackageJson;
  } catch {
    return null;
  }
}

/**
 * Get {@link UI_PACKAGE} into the project with its package manager, at the
 * range matching this CLI, unless `install` is false. Returns the command
 * still to run by hand, or null when nothing is left. A range package.json
 * already lists is never changed: when the package is listed but not
 * installed, as in a fresh clone, what is left is installing what it lists.
 */
async function installUi(projectDir: string, install: boolean): Promise<string | null> {
  if (existsSync(join(projectDir, 'node_modules', UI_PACKAGE, 'package.json'))) {
    info(`${UI_PACKAGE} is already installed.`);
    return null;
  }

  const manager = packageManagerOf(projectDir);
  const add = addCommand(manager, UI_PACKAGE);
  const manifest = readManifest(projectDir);
  if (!manifest) {
    hint(
      existsSync(join(projectDir, 'package.json'))
        ? `package.json couldn't be read, so ${UI_PACKAGE} isn't installed.`
        : `No package.json here, so ${UI_PACKAGE} isn't installed. Install it in your app's folder.`,
    );
    return add;
  }
  if (manifest.dependencies?.[UI_PACKAGE] || manifest.devDependencies?.[UI_PACKAGE]) {
    return installCommand(manager);
  }
  if (!install) return add;

  const spin = createSpinner(`Installing ${UI_PACKAGE} with ${manager}...`);
  const result = await runInstall(
    addCommand(manager, UI_PACKAGE, uiDependencyRange(CLI_VERSION)),
    projectDir,
  );
  if (result.ok) {
    spin.succeed(`Installed ${UI_PACKAGE}`);
    return null;
  }
  spin.fail(`Couldn't install ${UI_PACKAGE}`);
  error(result.output);
  return add;
}

/**
 * What is left to do after linking, in order: install `@canup/ui` unless init
 * did, get the first action, add the components, whose button needs that
 * action, and, unless Stripe is connected, connect it and create a paid plan,
 * which needs Stripe.
 */
function nextSteps(
  appId: string,
  deployedCount: number,
  stripeConnected: boolean,
  uiInstallLeft: string | null,
): string[] {
  const firstAction =
    deployedCount > 0
      ? `This app has ${deployedCount} deployed action${deployedCount > 1 ? 's' : ''}. Run \`${CLI_COMMAND} pull\` to download them.`
      : `Create an action: \`${CLI_COMMAND} actions new <name>\`. Add \`--language typescript\` (or javascript, or python) when its code should run on CanUp.`;
  return [
    ...(uiInstallLeft ? [`Install ${UI_PACKAGE}: \`${uiInstallLeft}\``] : []),
    firstAction,
    `Add <ActionButton> and <SubscriptionStatus> from ${UI_PACKAGE} to your app.`,
    ...(stripeConnected
      ? []
      : [
          `Connect Stripe: \`${CLI_COMMAND} stripe connect\``,
          `Create a paid plan in the dashboard: ${plansPageUrl(appId)}`,
        ]),
  ];
}

/**
 * What can wait until the app goes live: the icon, the uninstall endpoint in
 * Canva, and, last, real payments: until then nobody is charged.
 */
function goLiveSteps(appId: string): string[] {
  return [
    `Set your app's icon, shown when your users pay: \`${CLI_COMMAND} icon <file>\``,
    `In Canva's Developer Portal, set your app's uninstall endpoint to ${canupUrl()}${CANVA_UNINSTALL_PATH}`,
    turnOnRealPayments(appId),
  ];
}

/** The key itself stays out of the project folder: say where it is, so nobody looks for it in git. */
function showApiKey(prefix: string): void {
  label('API Key', `${prefix}... (saved in ~/${CONFIG_HOME_DIR})`);
}

/** Say which agent files got a newer CanUp note, if any. */
function refreshAgentNotes(projectDir: string): void {
  const files = refreshCanupNotes(projectDir);
  if (files.length > 0) info(`Updated the CanUp note in ${files.join(' and ')}`);
}

/**
 * Add a short CanUp note to the project's agent instructions, so a coding agent
 * reads the current CanUp docs from its first session. With `ask`, asks first;
 * otherwise, as when a coding agent runs init, adds it and says so. True when it
 * added one. A note already there is only brought up to date.
 */
async function addAgentNote(projectDir: string, ask: boolean): Promise<boolean> {
  refreshAgentNotes(projectDir);
  const files = agentFilesForNote(projectDir);
  if (files.length === 0) return false;
  const names = files.join(' and ');
  if (ask) {
    try {
      const message = `Add a short CanUp note to ${names}, so coding agents read the current docs?`;
      if (!(await confirm({ message }))) return false;
    } catch (err) {
      // The project is linked by now, so Ctrl-C here only declines the note.
      if (isPromptCancelled(err)) return false;
      throw err;
    }
  }
  files.forEach((file) => {
    addCanupNote(projectDir, file);
  });
  info(`Added a CanUp note to ${names} for coding agents`);
  return true;
}

/**
 * The stored login, or a new one from the browser login flow when there is
 * none. Without a terminal it doesn't wait: see {@link SignInNeededError}.
 */
async function loadOrPerformLogin(): Promise<UserCredentials> {
  const credentials = loadCredentials();
  if (credentials) return credentials;
  if (!canAsk()) {
    throw new SignInNeededError(
      await backgroundLoginLink(),
      "Nothing was linked. Once the page says you're signed in, run the same command again.",
    );
  }
  info('Not logged in. Starting login...');
  return performLogin();
}

/**
 * The app, when the API accepts the project key. A rejected key (401) is
 * null; any other failure (network, 5xx, rate limiting) is thrown, so an
 * outage never leads to a new key being created.
 */
async function appForProjectKey(appId: string, apiKey: string): Promise<App | null> {
  try {
    return await new CanupClient({ token: apiKey }).getAppInfo(appId);
  } catch (err) {
    if (isCanupError(err) && err.httpStatus === 401) return null;
    throw err;
  }
}

/**
 * Create a project key for the linked app. When CanUp answers APP_NOT_FOUND
 * (the app was never registered, or was deleted in the dashboard), register
 * it under the same ID, once the user confirms, and create the key once
 * more. Null when the user declines.
 */
async function createLinkedAppKey(
  client: CanupClient,
  appId: string,
  nameOption: string | undefined,
  agreed: boolean,
) {
  try {
    return await client.createApiKey(appId, projectKeyName());
  } catch (err) {
    if (!isCanupError(err) || err.code !== 'APP_NOT_FOUND') throw err;
  }
  info(`App ${appId} is not in your CanUp account.`);
  await refuseUnknownToCanva(appId);
  const name = await resolveAppName(appId, nameOption);
  if (!agreed && !(await confirmRegistration(client, appId, name))) return null;
  await client.registerApp(appId, name);
  return client.createApiKey(appId, projectKeyName());
}

/**
 * Re-running `init` in a linked project keeps a project key the API accepts.
 * Without one (a fresh clone, another machine, a revoked key) it creates a new
 * key for the configured app with the user's login, logging in first if
 * needed. canup.json is left as is; the app is registered only when CanUp
 * does not know it.
 */
export async function ensureProjectKey(
  { config, canupDir }: LoadedProject,
  nameOption: string | undefined,
  { agreed = false }: { agreed?: boolean } = {},
): Promise<void> {
  const apiKey = loadApiKey(config.appId);
  const app = apiKey ? await appForProjectKey(config.appId, apiKey) : null;
  if (app) {
    info('This app is already linked to CanUp.');
    label('App ID', config.appId);
    label('Config', join(canupDir, CONFIG_FILE));
    reportKeptName(app.name, nameOption);
    return;
  }

  const credentials = await loadOrPerformLogin();
  const client = new CanupClient({ token: credentials.userKey });
  const created = await createLinkedAppKey(client, config.appId, nameOption, agreed);
  if (!created) {
    info(NOTHING_CHANGED_MESSAGE);
    return;
  }
  const { id, key, prefix } = created;
  saveApiKey(config.appId, key, id);

  success('Created a new API key for this app.');
  label('App ID', config.appId);
  showApiKey(prefix);
}

/**
 * Link a folder to an app: a project key for it, the canup/ folder and
 * canup.json. The key this computer keeps for the app, as when another folder
 * links the same app, stays while CanUp accepts it, so `logout` can still
 * revoke it; otherwise a new one is created, stored and returned.
 */
async function linkFolder(
  client: CanupClient,
  projectDir: string,
  appId: string,
): Promise<ApiKeyCreateResult | null> {
  const keptKey = loadApiKey(appId);
  const created =
    keptKey && (await appForProjectKey(appId, keptKey))
      ? null
      : await client.createApiKey(appId, projectKeyName());
  if (created) saveApiKey(appId, created.key, created.id);
  mkdirSync(join(projectDir, CANUP_DIR, DEFAULT_ACTIONS_DIR), { recursive: true });
  saveProjectConfig(projectDir, { appId });
  return created;
}

/**
 * Everything `init` does to a folder once its app is known, without a
 * question: the person agreed to it before.
 */
export async function setUpFolder(
  client: CanupClient,
  projectDir: string,
  appId: string,
): Promise<void> {
  await linkFolder(client, projectDir, appId);
  await installUi(projectDir, true);
  await addAgentNote(projectDir, false);
}

/**
 * Register the `init` command.
 *
 * Creates the canup/ folder structure, auto-triggers login when needed,
 * detects CANVA_APP_ID from .env, shows an app picker for existing apps,
 * and links the directory to a Canva App. In an already linked project it
 * only makes sure this machine has a working project key.
 */
export function registerInitCommand(program: Command): void {
  program
    .command('init')
    .description('Link the Canva app in this folder to CanUp')
    .option(
      '--app-id <id>',
      "Canva App ID, or the address of the app's page in the Developer Portal (skips the question)",
    )
    .option('--name <name>', "Your app's name in CanUp (default: its name in Canva, else a prompt)")
    .option('--no-install', `Don't install ${UI_PACKAGE} (init says how to install it)`)
    .option(
      '--no-agents-md',
      'Leave AGENTS.md and CLAUDE.md alone (no CanUp note for coding agents)',
    )
    .action(
      async (opts: { appId?: string; name?: string; install: boolean; agentsMd: boolean }) => {
        if (opts.name !== undefined && !opts.name.trim()) {
          error('--name cannot be empty.');
          process.exit(USAGE_ERROR_EXIT_CODE);
          return;
        }
        // The ID may come as the address of the app's page in the Developer Portal.
        const appIdOption = opts.appId === undefined ? undefined : canvaAppIdFrom(opts.appId);
        const optionProblem =
          (appIdOption === undefined ? null : canvaAppIdProblem(appIdOption)) ??
          (opts.name === undefined ? null : appNameProblem(opts.name));
        if (optionProblem) {
          error(optionProblem);
          process.exit(USAGE_ERROR_EXIT_CODE);
          return;
        }

        const existing = loadValidProjectConfig();

        try {
          // a. Already linked: make sure this machine has a working project key.
          // From a subfolder, a different --app-id links the subfolder on its
          // own instead: the nearest canup/ folder wins.
          const projectDir = process.cwd();
          const inSubfolder = existing != null && existing.projectRoot !== projectDir;
          const otherApp = appIdOption != null && appIdOption !== existing?.config.appId;
          if (existing && !(inSubfolder && otherApp)) {
            if (otherApp) {
              error(
                `This folder is linked to app ${existing.config.appId}. Remove ${join(existing.canupDir, CONFIG_FILE)} to link a different app.`,
              );
              process.exit(1);
              return;
            }
            if (inSubfolder) {
              info(`This folder is inside the CanUp app in ${existing.projectRoot}.`);
              if (!appIdOption) {
                hint(
                  `To link this folder to another app on its own, run \`${CLI_COMMAND} init --app-id <Canva App ID>\` here.`,
                );
              }
            }
            await ensureProjectKey(existing, opts.name);
            if (opts.agentsMd) refreshAgentNotes(existing.projectRoot);
            return;
          }

          // canup/ and @canup/ui belong in the app's folder; anywhere else the
          // app would be registered for a project that can't use it.
          if (!existsSync(join(projectDir, 'package.json'))) {
            error(NO_MANIFEST_MESSAGE);
            process.exit(USAGE_ERROR_EXIT_CODE);
            return;
          }

          // Without a terminal nothing can be picked or typed, so the app must
          // come from --app-id or .env; fail before logging in.
          const detected = appIdOption ? null : detectCanvaAppId();
          const detectedProblem = detected === null ? null : canvaAppIdProblem(detected);
          if (detectedProblem) {
            error(`CANVA_APP_ID in .env: ${detectedProblem}`);
            process.exit(USAGE_ERROR_EXIT_CODE);
            return;
          }
          if (!appIdOption && !detected && !canAsk()) {
            const canvaApps = await readCanvaApps();
            error(NO_APP_ID_MESSAGE);
            if (canvaApps.length > 0) {
              hint('Your Canva apps:');
              canvaApps.forEach((app) => {
                hint(`  ${app.id}  ${app.name}`);
              });
            }
            process.exit(USAGE_ERROR_EXIT_CODE);
            return;
          }
          // Before a login, say a missing name first. Once logged in, an app
          // already in the account keeps its name, so it is asked only for an
          // app to register.
          let canvaApps: CanvaApp[] | undefined;
          if (!opts.name && !canAsk() && !loadCredentials()) {
            canvaApps = await readCanvaApps();
            if (!canvaApps.some((app) => app.id === (appIdOption ?? detected))) {
              error(NO_APP_NAME_MESSAGE);
              process.exit(USAGE_ERROR_EXIT_CODE);
              return;
            }
          }

          // b. Auto-login: check for stored credentials, trigger login if missing
          const credentials = await loadOrPerformLogin();
          const client = new CanupClient({ token: credentials.userKey });

          // c. Determine the app to link: --app-id flag, .env detection, app picker, or create new
          let linked: LinkedApp | null = null;

          if (appIdOption) {
            linked = await registerOrFindApp(client, appIdOption, opts.name, { canvaApps });
          } else {
            if (detected) {
              info(`Detected Canva App ID from .env: ${detected}`);
              linked = await registerOrFindApp(client, detected, opts.name, { canvaApps });
            } else {
              // No --app-id, no .env -- try app picker
              const existingApps = await client.listApps();
              canvaApps = await readCanvaApps();
              const newCanvaApps = canvaApps.filter(
                ({ id }) => !existingApps.some((app) => app.id === id),
              );

              if (existingApps.length > 0 || newCanvaApps.length > 0) {
                // Show interactive app picker
                const appChoice = await select({
                  message: 'Select an app',
                  choices: [
                    ...existingApps.map((app) => ({
                      name: `${app.name} (${app.id})`,
                      value: app.id,
                    })),
                    ...(newCanvaApps.length > 0
                      ? [
                          new Separator('In your Canva account, not in CanUp yet:'),
                          ...newCanvaApps.map((app) => ({
                            name: `${app.name} (${app.id})`,
                            value: app.id,
                          })),
                        ]
                      : []),
                    new Separator(),
                    { name: 'Another app: enter its Canva App ID', value: OTHER_APP },
                  ],
                });

                if (appChoice !== OTHER_APP) {
                  linked = await registerOrFindApp(client, appChoice, opts.name, {
                    apps: existingApps,
                    canvaApps,
                  });
                  if (!linked) {
                    info(NOTHING_CHANGED_MESSAGE);
                    return;
                  }
                }
              }

              // With no app to pick, or another one wanted, ask for its Canva App ID
              if (!linked) {
                const canvaAppId = canvaAppIdFrom(
                  await input({
                    message:
                      "Canva App ID (in Canva's Developer Portal, under Your apps), or the address of the app's page:",
                    // A mistyped ID is asked again, Canva's answer included.
                    validate: async (v) => {
                      const id = canvaAppIdFrom(v);
                      const problem = canvaAppIdProblem(id);
                      if (problem) return problem;
                      const registered = existingApps.some((app) => app.id === id);
                      return registered || !(await isUnknownToCanva(id))
                        ? true
                        : unknownToCanvaMessage(id);
                    },
                  }),
                );

                linked = await registerOrFindApp(client, canvaAppId, opts.name, {
                  apps: existingApps,
                  canvaApps,
                  knownToCanva: true,
                });
              }
            }
          }

          if (!linked) {
            info(NOTHING_CHANGED_MESSAGE);
            return;
          }
          const appId = linked.id;

          // d. Give this folder the app and a working key
          const created = await linkFolder(client, projectDir, appId);

          // e. Report the project, then what is left to do
          reportExistingApp(linked, opts.name);
          success('App linked to CanUp');
          if (existing) {
            info(
              `The folder ${existing.projectRoot} stays linked to app ${existing.config.appId}.`,
            );
          }
          label('App ID', appId);
          label('Config', join(CANUP_DIR, CONFIG_FILE));
          if (created) showApiKey(created.prefix);
          else
            label(
              'API Key',
              `the one this computer already keeps for this app (in ~/${CONFIG_HOME_DIR})`,
            );

          // f. Install @canup/ui with the project's package manager
          const uiInstallLeft = await installUi(projectDir, opts.install);

          if (opts.agentsMd && (await addAgentNote(projectDir, canAsk())) && !canAsk()) {
            hint('To leave agent files alone, run init with --no-agents-md.');
          }

          hint('Add the canup/ folder to your git repository.');

          // g. What is left to do; an app joined from the account may have actions to pull
          const deployedCount = linked.alreadyRegistered
            ? (await client.listActions(appId)).filter((a) => a.deployed).length
            : 0;
          info('Next steps:');
          nextSteps(appId, deployedCount, linked.stripeConnected, uiInstallLeft).forEach(
            (step, index) => {
              hint(`${index + 1}. ${step}`);
            },
          );
          info('Before you go live:');
          goLiveSteps(appId).forEach((step, index) => {
            hint(`${index + 1}. ${step}`);
          });
        } catch (err) {
          if (reportPromptCancelled(err)) {
            process.exit(PROMPT_CANCELLED_EXIT_CODE);
            return;
          }

          if (err instanceof MissingAppNameError) {
            error(err.message);
            process.exit(USAGE_ERROR_EXIT_CODE);
            return;
          }

          if (err instanceof LoginStoppedError) {
            error(err.message);
            process.exit(1);
            return;
          }

          const message = err instanceof Error ? err.message : String(err);

          if (reportApiError(err, 'user')) {
            process.exit(1);
          }

          if (isCanupError(err) && REFUSED_APP_CODES.has(err.code)) {
            error(err.message);
            process.exit(1);
          }

          error(`Init failed: ${message}`);
          process.exit(1);
        }
      },
    );
}
