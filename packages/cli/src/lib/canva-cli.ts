import { exec } from 'node:child_process';

/** An app in the developer's Canva account. */
export interface CanvaApp {
  id: string;
  name: string;
}

/** Longest wait for Canva's CLI, all tries included; asking the developer is better than a longer one. */
const CANVA_TIMEOUT_MS = 10_000;

/** Runs a package that is already on this machine: never installs, never asks, never goes online for it. */
const NPX_INSTALLED_ONLY = 'npx --no --offline';

/**
 * The ways a developer comes to have Canva's CLI. The first finds one in the
 * project, one installed globally and the copy `npx @canva/cli` keeps; `npx`
 * keeps the copy of `@latest` apart.
 */
const CANVA_CLI_PACKAGES = ['@canva/cli', '@canva/cli@latest'];

/**
 * What `npx --package=... canup` or `npx -c` leaves in the environment. The
 * `npx` run from here would take it for its own and run the wrong thing.
 */
const OUTER_NPX_VARIABLES = ['npm_config_package', 'npm_config_call'];

const LIST_APPS = 'api get /v1/apps';

/**
 * The apps in the developer's Canva account, read with the Canva CLI and the
 * login this machine already has. `null` when it cannot tell: no CLI, one too
 * old for `canva api`, nobody logged in, or no answer in time.
 */
export async function listCanvaApps(): Promise<CanvaApp[] | null> {
  const deadline = Date.now() + CANVA_TIMEOUT_MS;
  // One at a time: two runs would use, and maybe renew, the same login at once.
  for (const canvaCli of CANVA_CLI_PACKAGES) {
    const stdout = await run(
      `${NPX_INSTALLED_ONLY} ${canvaCli} ${LIST_APPS}`,
      deadline - Date.now(),
    );
    const apps = stdout === null ? null : parseApps(stdout);
    if (apps) return apps;
  }
  return null;
}

/** What a command prints; `null` when it fails or takes longer than `timeoutMs`. */
function run(command: string, timeoutMs: number): Promise<string | null> {
  return new Promise((resolve) => {
    if (timeoutMs <= 0) {
      resolve(null);
      return;
    }
    const child = exec(command, { env: envForNpx() }, (err, stdout) => {
      clearTimeout(timer);
      resolve(err ? null : stdout);
    });
    // It must fail rather than wait for an answer nobody is asked for.
    child.stdin?.end();
    // Lets go of a run that is late even if it does not stop when told to.
    const timer = setTimeout(() => {
      child.kill();
      child.stdout?.destroy();
      child.stderr?.destroy();
      child.unref();
      resolve(null);
    }, timeoutMs);
  });
}

function envForNpx(): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !OUTER_NPX_VARIABLES.includes(name)),
  );
}

function parseApps(stdout: string): CanvaApp[] | null {
  try {
    return appsIn(JSON.parse(stdout));
  } catch {
    return null;
  }
}

/** The apps in the answer of `canva api get /v1/apps`; `null` when it has another shape. */
function appsIn(answer: unknown): CanvaApp[] | null {
  const items = field(field(answer, 'data'), 'items');
  if (!Array.isArray(items)) return null;
  return items.flatMap((item: unknown) => {
    const id = field(item, 'id');
    const name = field(item, 'name');
    return typeof id === 'string' && typeof name === 'string' && name.trim()
      ? [{ id, name: name.trim() }]
      : [];
  });
}

function field(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)[key]
    : undefined;
}
