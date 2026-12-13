import {
  InvalidProjectConfigError,
  loadProjectConfig,
  type LoadedProject,
  type ProjectConfig,
} from './project-config.js';
import { loadApiKey } from '../auth/token-store.js';
import { CanupClient } from '../api-client.js';
import { error, hint } from '../ui/output.js';

/** The project config, or null when there is none; a broken one is reported and exits 1. */
export function loadValidProjectConfig(): LoadedProject | null {
  try {
    return loadProjectConfig();
  } catch (err) {
    if (!(err instanceof InvalidProjectConfigError)) throw err;
    error(err.message);
    hint('Fix the file, or delete it and run `canup init`.');
    process.exit(1);
  }
}

/**
 * Guard function for commands that require an initialized project.
 *
 * Loads canup/canup.json and the stored API key. If either is missing or the
 * config is broken, prints a helpful error message and exits.
 *
 * Returns the project config, API key, projectRoot, and canupDir on success.
 */
export function requireProject(): {
  config: ProjectConfig;
  apiKey: string;
  projectRoot: string;
  canupDir: string;
} {
  const project = loadValidProjectConfig();

  if (!project) {
    error('No CanUp project found.');
    hint('Run `canup init` to link this directory to a Canva App.');
    process.exit(1);
  }

  const { config, projectRoot, canupDir } = project;

  const apiKey = loadApiKey(config.appId);

  if (!apiKey) {
    error('No API key found for this project.');
    hint('Run `canup init` to set up authentication.');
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
