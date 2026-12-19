import type { Command } from 'commander';
import type { PackageJson } from 'type-fest';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { confirm, input, select, Separator } from '@inquirer/prompts';
import {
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
import { addCanupBlock, agentsFileToUpdate } from '../config/agents-file.js';
import { isCanupError } from '@canup/contracts';
import { USAGE_ERROR_EXIT_CODE } from '../lib/exit-codes.js';
import { success, error, hint, info, label } from '../ui/output.js';
import { reportApiError } from '../ui/api-errors.js';
import {
  PROMPT_CANCELLED_EXIT_CODE,
  isPromptCancelled,
  reportPromptCancelled,
} from '../ui/prompts.js';
import { CLI_VERSION } from '../version.js';

const API_KEY_SOURCE = 'canup-cli';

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

/**
 * The display name for an app being registered: --name when given, otherwise a
 * prompt that suggests the directory name. End users read this name in every
 * credit and subscription message, so a folder name is never taken unasked.
 */
async function resolveAppName(nameOption: string | undefined): Promise<string> {
  if (nameOption) return nameOption.trim();
  if (!process.stdin.isTTY) throw new Error(NO_APP_NAME_MESSAGE);
  return input({
    message: "Your Canva app's name (users see it in credit and subscription messages):",
    default: basename(process.cwd()),
    validate: (v) => v.trim().length > 0 || 'Name is required',
  });
}

/**
 * Offer to add the CanUp block to the project's agent instructions, so a
 * coding agent knows about CanUp from its first session. Asks only in a
 * terminal, and not when the block is already there.
 */
async function offerAgentsBlock(projectDir: string): Promise<void> {
  if (!process.stdin.isTTY) return;
  const file = agentsFileToUpdate(projectDir);
  if (!file) return;
  try {
    const message = `Add a short CanUp section to ${file} for coding agents?`;
    if (!(await confirm({ message }))) return;
  } catch (err) {
    // The project is linked by now, so Ctrl-C here only declines the section.
    if (isPromptCancelled(err)) return;
    throw err;
  }
  addCanupBlock(projectDir, file);
  info(`Added a CanUp section to ${file}`);
}

/** The stored login, or a new one from the browser login flow when there is none. */
async function loadOrPerformLogin(): Promise<UserCredentials> {
  const credentials = loadCredentials();
  if (credentials) return credentials;
  info('Not logged in. Starting login...');
  return performLogin();
}

/**
 * True when the API accepts the project key. A rejected key (401) is false;
 * any other failure (network, 5xx, rate limiting) is thrown, so an outage
 * never leads to a new key being created.
 */
async function isProjectKeyAccepted(appId: string, apiKey: string): Promise<boolean> {
  try {
    await new CanupClient({ token: apiKey }).getAppInfo(appId);
    return true;
  } catch (err) {
    if (isCanupError(err) && err.httpStatus === 401) return false;
    throw err;
  }
}

/**
 * Create a project key for the linked app. When CanUp answers APP_NOT_FOUND
 * (the app was never registered, or was deleted in the dashboard), register
 * it under the same ID and create the key once more.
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
  info(`App ${appId} is not registered with CanUp. Registering it.`);
  await client.registerApp(appId, await resolveAppName(nameOption));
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
  if (apiKey && (await isProjectKeyAccepted(config.appId, apiKey))) {
    info('Project already initialized.');
    label('App ID', config.appId);
    label('Config', join(canupDir, CONFIG_FILE));
    return;
  }

  const credentials = await loadOrPerformLogin();
  const client = new CanupClient({ token: credentials.userKey });
  const { key, prefix } = await createLinkedAppKey(client, config.appId, nameOption);
  saveApiKey(config.appId, key);

  success('Created a new API key for this project.');
  label('App ID', config.appId);
  label('API Key', `${prefix}...`);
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
    .option('--name <name>', "Your Canva app's name (skips the interactive prompt)")
    .action(async (opts: { appId?: string; name?: string }) => {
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
          return;
        }

        // Without a terminal nothing can be picked or typed, so the app must
        // come from --app-id or .env; fail before logging in.
        const detected = opts.appId ? null : detectCanvaAppId();
        if (!opts.appId && !detected && !process.stdin.isTTY) {
          error(NO_APP_ID_MESSAGE);
          process.exit(USAGE_ERROR_EXIT_CODE);
          return;
        }
        if (!opts.name && !process.stdin.isTTY) {
          error(NO_APP_NAME_MESSAGE);
          process.exit(USAGE_ERROR_EXIT_CODE);
          return;
        }

        // b. Auto-login: check for stored credentials, trigger login if missing
        const credentials = await loadOrPerformLogin();
        const client = new CanupClient({ token: credentials.userKey });

        // c. Determine the app to link: --app-id flag, .env detection, app picker, or create new
        let appId: string | undefined;
        let isExistingApp = false;

        if (opts.appId) {
          // Fast path: --app-id flag provided, register directly
          const name = await resolveAppName(opts.name);
          const app = await client.registerApp(opts.appId, name);
          appId = app.id;
        } else {
          if (detected) {
            info(`Detected Canva App ID from .env: ${detected}`);
            const name = await resolveAppName(opts.name);
            const app = await client.registerApp(detected, name);
            appId = app.id;
          } else {
            // No --app-id, no .env -- try app picker
            const existingApps = await client.listApps();

            if (existingApps.length > 0) {
              // Show interactive app picker
              const appChoice = await select({
                message: 'Select an app',
                choices: [
                  ...existingApps.map((app) => ({
                    name: `${app.name} (${app.id})`,
                    value: app.id,
                  })),
                  new Separator(),
                  { name: 'Create a new app', value: '__new__' },
                ],
              });

              if (appChoice !== '__new__') {
                // User selected an existing app
                appId = appChoice;
                isExistingApp = true;
              }
            }

            // If no apps exist or user chose "Create a new app", prompt for Canva App ID
            if (!appId) {
              const canvaAppId = (await input({ message: 'Canva App ID:' })).trim();

              if (!canvaAppId) {
                error('Canva App ID is required.');
                process.exit(1);
              }

              const name = await resolveAppName(opts.name);
              const app = await client.registerApp(canvaAppId, name);
              appId = app.id;
            }
          }
        }

        // d. Create API key
        const { key: fullKey, prefix } = await client.createApiKey(appId, API_KEY_SOURCE);

        // e. Store API key
        saveApiKey(appId, fullKey);

        // f. Create canup/ folder structure with actions/ subdirectory
        mkdirSync(join(process.cwd(), CANUP_DIR, DEFAULT_ACTIONS_DIR), { recursive: true });

        // g. Save project config
        saveProjectConfig(process.cwd(), { appId });

        // h. Report the project, then what is left to do
        success('Project initialized');
        label('App ID', appId);
        label('Config', join(CANUP_DIR, CONFIG_FILE));
        label('API Key', `${prefix}...`);

        // i. Add @canup/ui as a dependency in the project's package.json
        try {
          const projectPkgPath = join(process.cwd(), 'package.json');
          if (existsSync(projectPkgPath)) {
            const pkgContent = readFileSync(projectPkgPath, 'utf-8');
            const pkg = JSON.parse(pkgContent) as PackageJson;
            pkg.dependencies ??= {};
            if (!pkg.dependencies['@canup/ui']) {
              pkg.dependencies['@canup/ui'] = uiDependencyRange(CLI_VERSION);
              writeFileSync(projectPkgPath, JSON.stringify(pkg, null, 2) + '\n');
              info('Added "@canup/ui" to package.json dependencies');
            }
          }
        } catch {
          // Non-critical: user can add manually
          hint('Add "@canup/ui" to your package.json dependencies');
        }

        await offerAgentsBlock(process.cwd());

        // j. Suggest install command based on lockfile detection
        try {
          const lockfiles: [string, string][] = [
            ['pnpm-lock.yaml', 'pnpm install'],
            ['yarn.lock', 'yarn install'],
            ['package-lock.json', 'npm install'],
            ['bun.lockb', 'bun install'],
          ];
          const detectedLockfile = lockfiles.find(([file]) =>
            existsSync(join(process.cwd(), file)),
          );
          if (detectedLockfile) {
            hint(`Run: ${detectedLockfile[1]}`);
          } else {
            hint("Run your package manager's install command");
          }
        } catch {
          // Non-critical: lockfile detection is best-effort
        }

        hint('Add the canup/ folder to your git repository.');

        // k. If joining existing app, check for deployed actions and suggest pull
        const deployedCount = isExistingApp
          ? (await client.listActions(appId)).filter((a) => a.deployed).length
          : 0;
        if (deployedCount > 0) {
          hint(
            `This app has ${deployedCount} deployed action${deployedCount > 1 ? 's' : ''}. Run \`canup pull\` to download them.`,
          );
        } else {
          hint('Next: `canup actions new <name>`.');
        }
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

        if (isCanupError(err) && err.code === 'APP_OWNERSHIP_CONFLICT') {
          error(err.message);
          process.exit(1);
        }

        error(`Init failed: ${message}`);
        process.exit(1);
      }
    });
}
