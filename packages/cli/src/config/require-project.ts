import {
  InvalidProjectConfigError,
  loadProjectConfig,
  type LoadedProject,
  type ProjectConfig,
} from './project-config.js';
import { loadApiKey, loadCredentials } from '../auth/token-store.js';
import { CanupClient } from '../api-client.js';
import { error, hint } from '../ui/output.js';
import { CLI_COMMAND } from '../lib/command.js';
import { stripePageUrl } from '../lib/payments.js';
import { API_KEY_ENV, APP_KEYS_PAGE, apiKeyFromEnv } from './api-key-env.js';

/** The project config, or null when there is none; a broken one is reported and exits 1. */
export function loadValidProjectConfig(): LoadedProject | null {
  try {
    return loadProjectConfig();
  } catch (err) {
    if (!(err instanceof InvalidProjectConfigError)) throw err;
    error(err.message);
    hint(`Fix the file, or delete it and run \`${CLI_COMMAND} init\`.`);
    process.exit(1);
  }
}

/** The project config; without one, prints how to create it and exits 1. */
function requireProjectConfig(): LoadedProject {
  const project = loadValidProjectConfig();

  if (!project) {
    error('No CanUp app found in this folder.');
    hint(`Run \`${CLI_COMMAND} init\` in your Canva app's folder to link it to CanUp.`);
    process.exit(1);
  }

  return project;
}

/**
 * Guard function for commands that require an initialized project.
 *
 * Loads canup/canup.json and the API key: {@link API_KEY_ENV} when set, as in
 * CI, else the one `init` stored. If either is missing or the config is
 * broken, prints a helpful error message and exits.
 *
 * Returns the project config, API key, projectRoot, and canupDir on success.
 */
export function requireProject(): {
  config: ProjectConfig;
  apiKey: string;
  projectRoot: string;
  canupDir: string;
} {
  const { config, projectRoot, canupDir } = requireProjectConfig();

  const apiKey = apiKeyFromEnv() ?? loadApiKey(config.appId);

  if (!apiKey) {
    error('No API key found for this app.');
    hint(
      `Run \`${CLI_COMMAND} init\` to set up authentication. In CI, set ${API_KEY_ENV} to an API key from ${APP_KEYS_PAGE}.`,
    );
    process.exit(1);
  }

  return { config, apiKey, projectRoot, canupDir };
}

/**
 * Like {@link requireProject}, but also constructs the authenticated API client
 * from the project's API key. Use this in the common case where a command needs
 * both the project config and a client; reach for {@link requireProject} when a
 * command only needs config or paths.
 */
export function requireClient(): {
  config: ProjectConfig;
  apiKey: string;
  projectRoot: string;
  canupDir: string;
  client: CanupClient;
} {
  const project = requireProject();
  return { ...project, client: new CanupClient({ token: project.apiKey }) };
}

/**
 * The project config and an API client that acts as the logged-in developer,
 * not with the project's app key. For commands the API refuses to app keys:
 * changing the Stripe connection.
 */
export function requireAccountClient(): { config: ProjectConfig; client: CanupClient } {
  const { config } = requireProjectConfig();
  const credentials = loadCredentials();

  // Said up front: in CI, a login would only send the developer back to the
  // app's API key, which the API refuses here on purpose.
  if (!credentials) {
    error(
      "Changing the Stripe connection needs you, logged in: an app's API key can't, so it doesn't run in CI.",
    );
    hint(
      `Run \`${CLI_COMMAND} login\` first, or use your app's Stripe page in the dashboard: ${stripePageUrl(config.appId)}`,
    );
    process.exit(1);
  }

  return { config, client: new CanupClient({ token: credentials.userKey }) };
}
