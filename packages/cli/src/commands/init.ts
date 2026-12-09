import type { Command } from 'commander';
import type { PackageJson } from 'type-fest';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { basename, join, resolve } from 'node:path';
import { input, select, Separator } from '@inquirer/prompts';
import {
  loadApiKey,
  loadCredentials,
  saveApiKey,
  type UserCredentials,
} from '../auth/token-store.js';
import { LoginCancelledError } from '../auth/oauth-server.js';
import { performLogin } from '../auth/perform-login.js';
import { CanupClient } from '../api-client.js';
import {
  loadProjectConfig,
  saveProjectConfig,
  CANUP_DIR,
  DEFAULT_ACTIONS_DIR,
  type LoadedProject,
} from '../config/project-config.js';
import { isCanupError } from '@canup/contracts';
import { success, error, hint, info, label } from '../ui/output.js';
import { reportApiError } from '../ui/api-errors.js';

const API_KEY_SOURCE = 'canup-cli';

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
    const match = /^CANVA_APP_ID\s*=\s*["']?([^\s"']+)["']?/m.exec(content);
    return match?.[1] ?? null;
  } catch {
    return null;
  }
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
 * Re-running `init` in a linked project keeps a project key the API accepts.
 * Without one (a fresh clone, another machine, a revoked key) it creates a new
 * key for the configured app with the user's login, logging in first if
 * needed. canup.json is left as is
 * and the app is not registered again.
 */
async function ensureProjectKey({ config, canupDir }: LoadedProject): Promise<void> {
  const apiKey = loadApiKey(config.appId);
  if (apiKey && (await isProjectKeyAccepted(config.appId, apiKey))) {
    info('Project already initialized.');
    label('App ID', config.appId);
    label('Config', join(canupDir, 'canup.json'));
    return;
  }

  const credentials = await loadOrPerformLogin();
  const client = new CanupClient({ token: credentials.userKey });
  const { key, prefix } = await client.createApiKey(config.appId, API_KEY_SOURCE);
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
    .option('--name <name>', 'Display name for the app (skip interactive prompt)')
    .action(async (opts: { appId?: string; name?: string }) => {
      try {
        // a. Already linked: make sure this machine has a working project key
        const existing = loadProjectConfig();
        if (existing) {
          await ensureProjectKey(existing);
          return;
        }

        // b. Auto-login: check for stored credentials, trigger login if missing
        const credentials = await loadOrPerformLogin();
        const client = new CanupClient({ token: credentials.userKey });

        // Resolve the display name for a newly registered app: use --name if
        // provided, otherwise prompt (defaulting to the current directory's
        // basename — the user is expected to run this from inside their
        // Canva app folder).
        async function resolveName(): Promise<string> {
          if (opts.name) {
            const trimmed = opts.name.trim();
            if (!trimmed) {
              error('--name cannot be empty.');
              process.exit(1);
            }
            return trimmed;
          }
          return input({
            message: 'App name:',
            default: basename(process.cwd()),
            validate: (v) => v.trim().length > 0 || 'Name is required',
          });
        }

        // c. Determine the app to link: --app-id flag, .env detection, app picker, or create new
        let appId: string | undefined;
        let isExistingApp = false;

        if (opts.appId) {
          // Fast path: --app-id flag provided, register directly
          const name = await resolveName();
          const app = await client.registerApp(opts.appId, name);
          appId = app.id;
        } else {
          // Try detecting from .env
          const detected = detectCanvaAppId();
          if (detected) {
            info(`Detected Canva App ID from .env: ${detected}`);
            const name = await resolveName();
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
              const rl = createInterface({ input: process.stdin, output: process.stderr });
              let canvaAppId: string;
              try {
                canvaAppId = await rl.question('Enter your Canva App ID: ');
              } finally {
                rl.close();
              }

              if (!canvaAppId.trim()) {
                error('Canva App ID is required.');
                process.exit(1);
              }
              canvaAppId = canvaAppId.trim();

              const name = await resolveName();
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

        // h. Add @canup/ui as a dependency in the project's package.json
        try {
          const sdkPkgPath = resolve(import.meta.dirname, '../../package.json');
          const sdkPkg = JSON.parse(readFileSync(sdkPkgPath, 'utf-8')) as PackageJson;
          const sdkVersion = sdkPkg.version!;

          const projectPkgPath = join(process.cwd(), 'package.json');
          if (existsSync(projectPkgPath)) {
            const pkgContent = readFileSync(projectPkgPath, 'utf-8');
            const pkg = JSON.parse(pkgContent) as PackageJson;
            pkg.dependencies ??= {};
            if (!pkg.dependencies['@canup/ui']) {
              pkg.dependencies['@canup/ui'] = '^' + sdkVersion;
              writeFileSync(projectPkgPath, JSON.stringify(pkg, null, 2) + '\n');
              info('Added "@canup/ui" to package.json dependencies');
            }
          }
        } catch {
          // Non-critical: user can add manually
          hint('Add "@canup/ui" to your package.json dependencies');
        }

        // i. Suggest install command based on lockfile detection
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

        // j. Output
        success('Project initialized');
        label('App ID', appId);
        label('Config', join(CANUP_DIR, 'canup.json'));
        label('API Key', `${prefix}...`);
        hint('Add the canup/ folder to your git repository.');

        // k. If joining existing app, check for deployed actions and suggest pull
        if (isExistingApp) {
          const appActions = await client.listActions(appId);
          const deployedCount = appActions.filter((a) => a.deployed).length;
          if (deployedCount > 0) {
            hint(
              `This app has ${deployedCount} deployed action${deployedCount > 1 ? 's' : ''}. Run \`canup pull\` to download them.`,
            );
          }
        }
      } catch (err) {
        if (err instanceof LoginCancelledError) {
          error(err.message);
          process.exit(1);
        }

        const message = err instanceof Error ? err.message : String(err);

        if (reportApiError(err, 'user')) {
          process.exit(1);
        }

        if (isCanupError(err) && err.code === 'APP_OWNERSHIP_CONFLICT') {
          error('This Canva App ID is already registered by another user.');
          process.exit(1);
        }

        error(`Init failed: ${message}`);
        process.exit(1);
      }
    });
}
