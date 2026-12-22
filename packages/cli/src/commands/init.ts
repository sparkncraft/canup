import type { Command } from 'commander';
import type { PackageJson } from 'type-fest';
import { mkdirSync, readFileSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { confirm, input, select, Separator } from '@inquirer/prompts';
import {
  CONFIG_HOME_DIR,
  loadApiKey,
  loadCredentials,
  saveApiKey,
  type UserCredentials,
} from '../auth/token-store.js';
import { LoginCancelledError } from '../auth/oauth-server.js';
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
  addCommand,
  installCommand,
  packageManagerOf,
  runInstall,
} from '../lib/package-manager.js';
import { addCanupNote, agentFilesForNote, refreshCanupNotes } from '../config/agents-file.js';
import { DEFAULT_CANUP_URL, isCanupError, type App, type AppListItem } from '@canup/contracts';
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
import { CLI_COMMAND } from '../lib/command.js';

const API_KEY_SOURCE = 'canup-cli';

/** The app picker's choice for an app it does not list. */
const OTHER_APP = '__other__';

/**
 * Why CanUp refuses to register an app, each answered with a message for the
 * developer: another account has it, or Canva knows no app with its ID.
 */
const REFUSED_APP_CODES: ReadonlySet<string> = new Set([
  'APP_OWNERSHIP_CONFLICT',
  'CANVA_APP_NOT_FOUND',
]);

/** Where Canva tells CanUp that a user uninstalled the app, under the CanUp URL. */
const CANVA_UNINSTALL_PATH = '/canva/uninstall';
/** The dashboard page of an app's plans, under the CanUp site. */
const plansPage = (appId: string) => `/apps/${appId}/plans`;

/** What a declined registration prints; nothing was registered or written. */
const NOTHING_CHANGED_MESSAGE = 'Nothing changed.';

const NO_APP_ID_MESSAGE =
  'No Canva App ID found. Pass --app-id or set CANVA_APP_ID in .env when not running in a terminal.';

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
 * Detect CANVA_APP_ID from a .env file in the current directory.
 *
 * Returns the value if found, or null otherwise.
 */
function detectCanvaAppId(): string | null {
  const envPath = join(process.cwd(), '.env');
  if (!existsSync(envPath)) return null;
  try {
    const content = readFileSync(envPath, 'utf-8');
    return CANVA_APP_ID_LINE.exec(content)?.[1] ?? null;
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
  if (!process.stdin.isTTY) throw new Error(NO_APP_NAME_MESSAGE);
  return input({
    message: "Your Canva app's name (users see it in credit and subscription messages):",
    default: basename(process.cwd()),
    validate: (v) => v.trim().length > 0 || 'Name is required',
  });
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
 * logged in (yes by default). Without a terminal the flags are the consent.
 */
async function confirmRegistration(
  client: CanupClient,
  appId: string,
  name: string,
): Promise<boolean> {
  if (!process.stdin.isTTY) return true;
  const spin = createSpinner(CHECKING_ACCOUNT_MESSAGE);
  let email: string;
  try {
    ({ email } = await client.getMe());
  } catch (err) {
    spin.fail(CHECKING_ACCOUNT_MESSAGE);
    throw err;
  }
  spin.succeed(`Logged in as ${email}`);
  return confirm({
    message: `Register ${appId} as "${name}" in ${email}'s CanUp account?`,
    default: true,
  });
}

/**
 * The app to link for a Canva App ID. One already in the user's account is
 * linked as it is: its name stays, and a different --name is reported, not
 * applied. Otherwise it is registered under the name from --name, Canva or the
 * prompt, after the user confirms; null when they decline.
 */
async function registerOrFindApp(
  client: CanupClient,
  appId: string,
  nameOption: string | undefined,
  known: { apps?: AppListItem[]; canvaApps?: CanvaApp[] } = {},
): Promise<LinkedApp | null> {
  const existing = (known.apps ?? (await client.listApps())).find((app) => app.id === appId);
  if (existing) {
    const { id, name, stripeConnected } = existing;
    return { id, name, alreadyRegistered: true, stripeConnected };
  }

  const name = await resolveAppName(appId, nameOption, known.canvaApps);
  if (!(await confirmRegistration(client, appId, name))) return null;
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
async function installUi(install: boolean): Promise<string | null> {
  const projectDir = process.cwd();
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

/** The CanUp site this CLI talks to: the dashboard's pages are under it. */
function canupUrl(): string {
  return process.env.CANUP_URL ?? DEFAULT_CANUP_URL;
}

/**
 * What is left to do after linking, in order: install `@canup/ui` unless init
 * did, add the components, get the first action, and, unless Stripe is
 * connected, connect it and create a paid plan, which needs Stripe.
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
      : `Create an action: \`${CLI_COMMAND} actions new <name>\`. Add \`--language nodejs\` or \`--language python\` when its code should run on CanUp.`;
  return [
    ...(uiInstallLeft ? [`Install ${UI_PACKAGE}: \`${uiInstallLeft}\``] : []),
    `Add <ActionButton> and <SubscriptionStatus> from ${UI_PACKAGE} to your app.`,
    firstAction,
    ...(stripeConnected
      ? []
      : [
          `Connect Stripe: \`${CLI_COMMAND} stripe connect\``,
          `Create a paid plan in the dashboard: ${canupUrl()}${plansPage(appId)}`,
        ]),
  ];
}

/** What can wait until the app goes live: the icon, and the uninstall endpoint in Canva. */
function goLiveSteps(): string[] {
  return [
    `Set your app's icon, shown when your users pay: \`${CLI_COMMAND} icon <file>\``,
    `In Canva's Developer Portal, set your app's uninstall endpoint to ${canupUrl()}${CANVA_UNINSTALL_PATH}`,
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
 * reads the current CanUp docs from its first session. Asks first in a
 * terminal; without one, as when a coding agent runs init, adds it and says
 * how to skip it. A note already there is only brought up to date.
 */
async function addAgentNote(projectDir: string): Promise<void> {
  refreshAgentNotes(projectDir);
  const files = agentFilesForNote(projectDir);
  if (files.length === 0) return;
  const names = files.join(' and ');
  if (process.stdin.isTTY) {
    try {
      const message = `Add a short CanUp note to ${names}, so coding agents read the current docs?`;
      if (!(await confirm({ message }))) return;
    } catch (err) {
      // The project is linked by now, so Ctrl-C here only declines the note.
      if (isPromptCancelled(err)) return;
      throw err;
    }
  }
  files.forEach((file) => {
    addCanupNote(projectDir, file);
  });
  info(`Added a CanUp note to ${names} for coding agents`);
  if (!process.stdin.isTTY) hint('To leave agent files alone, run init with --no-agents-md.');
}

/** The stored login, or a new one from the browser login flow when there is none. */
async function loadOrPerformLogin(): Promise<UserCredentials> {
  const credentials = loadCredentials();
  if (credentials) return credentials;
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
) {
  try {
    return await client.createApiKey(appId, API_KEY_SOURCE);
  } catch (err) {
    if (!isCanupError(err) || err.code !== 'APP_NOT_FOUND') throw err;
  }
  info(`App ${appId} is not in your CanUp account.`);
  const name = await resolveAppName(appId, nameOption);
  if (!(await confirmRegistration(client, appId, name))) return null;
  await client.registerApp(appId, name);
  return client.createApiKey(appId, API_KEY_SOURCE);
}

/**
 * Re-running `init` in a linked project keeps a project key the API accepts.
 * Without one (a fresh clone, another machine, a revoked key) it creates a new
 * key for the configured app with the user's login, logging in first if
 * needed. canup.json is left as is; the app is registered only when CanUp
 * does not know it.
 */
async function ensureProjectKey(
  { config, canupDir }: LoadedProject,
  nameOption: string | undefined,
): Promise<void> {
  const apiKey = loadApiKey(config.appId);
  const app = apiKey ? await appForProjectKey(config.appId, apiKey) : null;
  if (app) {
    info('Project already initialized.');
    label('App ID', config.appId);
    label('Config', join(canupDir, CONFIG_FILE));
    reportKeptName(app.name, nameOption);
    return;
  }

  const credentials = await loadOrPerformLogin();
  const client = new CanupClient({ token: credentials.userKey });
  const created = await createLinkedAppKey(client, config.appId, nameOption);
  if (!created) {
    info(NOTHING_CHANGED_MESSAGE);
    return;
  }
  const { id, key, prefix } = created;
  saveApiKey(config.appId, key, id);

  success('Created a new API key for this project.');
  label('App ID', config.appId);
  showApiKey(prefix);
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
    .description('Initialize a CanUp project in this directory')
    .option('--app-id <id>', 'Canva App ID (skip interactive prompt)')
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

        const existing = loadValidProjectConfig();

        try {
          // a. Already linked: make sure this machine has a working project key
          if (existing) {
            if (opts.appId && opts.appId !== existing.config.appId) {
              error(
                `This directory is linked to app ${existing.config.appId}. Remove ${join(existing.canupDir, CONFIG_FILE)} to link a different app.`,
              );
              process.exit(1);
              return;
            }
            await ensureProjectKey(existing, opts.name);
            if (opts.agentsMd) refreshAgentNotes(existing.projectRoot);
            return;
          }

          // Without a terminal nothing can be picked or typed, so the app must
          // come from --app-id or .env; fail before logging in.
          const detected = opts.appId ? null : detectCanvaAppId();
          if (!opts.appId && !detected && !process.stdin.isTTY) {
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
          // Read once, before logging in, so a missing name is said before too.
          let canvaApps: CanvaApp[] | undefined;
          if (!opts.name && !process.stdin.isTTY) {
            canvaApps = await readCanvaApps();
            if (!canvaApps.some((app) => app.id === (opts.appId ?? detected))) {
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

          if (opts.appId) {
            linked = await registerOrFindApp(client, opts.appId, opts.name, { canvaApps });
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
                const canvaAppId = (
                  await input({
                    message: "Canva App ID (in Canva's Developer Portal, under Your apps):",
                  })
                ).trim();

                if (!canvaAppId) {
                  error('Canva App ID is required.');
                  process.exit(1);
                  return;
                }

                linked = await registerOrFindApp(client, canvaAppId, opts.name, {
                  apps: existingApps,
                  canvaApps,
                });
              }
            }
          }

          if (!linked) {
            info(NOTHING_CHANGED_MESSAGE);
            return;
          }
          const appId = linked.id;

          // d. Create API key
          const {
            id: keyId,
            key: fullKey,
            prefix,
          } = await client.createApiKey(appId, API_KEY_SOURCE);

          // e. Store API key
          saveApiKey(appId, fullKey, keyId);

          // f. Create canup/ folder structure with actions/ subdirectory
          mkdirSync(join(process.cwd(), CANUP_DIR, DEFAULT_ACTIONS_DIR), { recursive: true });

          // g. Save project config
          saveProjectConfig(process.cwd(), { appId });

          // h. Report the project, then what is left to do
          reportExistingApp(linked, opts.name);
          success('Project initialized');
          label('App ID', appId);
          label('Config', join(CANUP_DIR, CONFIG_FILE));
          showApiKey(prefix);

          // i. Install @canup/ui with the project's package manager
          const uiInstallLeft = await installUi(opts.install);

          if (opts.agentsMd) await addAgentNote(process.cwd());

          hint('Add the canup/ folder to your git repository.');

          // j. What is left to do; an app joined from the account may have actions to pull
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
          goLiveSteps().forEach((step, index) => {
            hint(`${index + 1}. ${step}`);
          });
        } catch (err) {
          if (reportPromptCancelled(err)) {
            process.exit(PROMPT_CANCELLED_EXIT_CODE);
            return;
          }

          if (err instanceof LoginCancelledError) {
            error(err.message);
            process.exit(1);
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
