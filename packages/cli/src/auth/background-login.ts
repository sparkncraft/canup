import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CLI_COMMAND } from '../lib/command.js';
import { canupUrl } from '../lib/payments.js';
import { isRefusedBySystem, LoginRefusedBySystemError, LoginStoppedError } from './oauth-server.js';
import { performLogin, refuseLoginInCi } from './perform-login.js';
import { CONFIG_HOME_DIR } from './token-store.js';

/** How long the link of a background login works: nobody is watching a terminal, so the person may come back later. */
export const BACKGROUND_LOGIN_MINUTES = 60;
const MS_PER_MINUTE = 60_000;

/** How long the background process may take to have its link ready. */
const START_TIMEOUT_MS = 20_000;
const START_POLL_MS = 100;

/** How often the background process checks that no newer login, or a logout, has replaced it. */
const REPLACED_POLL_MS = 1000;

const DIR_PERMISSION = 0o700;
const FILE_PERMISSION = 0o600;

const COULD_NOT_START = `The sign-in couldn't start. Run the command again; if it still can't, the person can run \`${CLI_COMMAND} login\` in their own terminal.`;
const LINK_EXPIRED = `its link worked for ${BACKGROUND_LOGIN_MINUTES} minutes, and they have passed.`;
const PROCESS_GONE = `something on this computer ended it, as some coding agents do when a command ends. If it happens again, the person can run \`${CLI_COMMAND} login\` in their own terminal.`;

/**
 * Where a background login is: `waiting` for the person to finish in the
 * browser, or `failed`, as when they cancelled or the time ran out. One that
 * succeeded leaves nothing but the saved login.
 */
export type BackgroundLogin =
  | { state: 'waiting'; url: string; pid: number; site: string; expiresAt: number }
  | { state: 'failed'; reason: string };

/** What the state file holds: `starting` until the background process has a link. */
type SavedState = BackgroundLogin | { state: 'starting'; since: number };

const stateFile = (): string => join(homedir(), CONFIG_HOME_DIR, 'background-login.json');

function saveState(state: SavedState): void {
  mkdirSync(join(homedir(), CONFIG_HOME_DIR), { recursive: true, mode: DIR_PERMISSION });
  writeFileSync(stateFile(), JSON.stringify(state), { mode: FILE_PERMISSION });
}

function readState(): SavedState | null {
  try {
    return JSON.parse(readFileSync(stateFile(), 'utf-8')) as SavedState;
  } catch {
    return null;
  }
}

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // Refused, as in a sandbox, means there is a process to refuse.
    return isRefusedBySystem(err);
  }
}

/** The last background login of this computer for this CanUp site, unless it succeeded; null when there is none. */
export function readBackgroundLogin(): BackgroundLogin | null {
  const login = readState();
  if (login === null || login.state === 'starting') return null;
  if (login.state === 'failed') return login;
  if (login.site !== canupUrl()) return null;
  if (Date.now() > login.expiresAt) return { state: 'failed', reason: LINK_EXPIRED };
  return isRunning(login.pid) ? login : { state: 'failed', reason: PROCESS_GONE };
}

/**
 * Forget the background login. Its process ends by itself when it finds its
 * state gone, so no process is ever stopped by a number that may be another's.
 */
export function forgetBackgroundLogin(): void {
  rmSync(stateFile(), { force: true });
}

/** The link of the login being started, once its process has it; null when `ended` or the time is up. */
async function waitForLink(ended: () => boolean): Promise<string | null> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const last = ended();
    const login = readBackgroundLogin();
    if (login?.state === 'waiting') return login.url;
    if (login?.state === 'failed') throw new LoginStoppedError(login.reason);
    if (last) break;
    await sleep(START_POLL_MS);
  }
  return null;
}

/**
 * Start a login that outlives this command, and return the link the person
 * opens. A coding agent's commands end in seconds, while signing up and
 * confirming an email takes minutes.
 */
export async function startBackgroundLogin(): Promise<string> {
  refuseLoginInCi();
  try {
    forgetBackgroundLogin();
    // Written here first, so a folder that refuses it is found before anything starts.
    saveState({ state: 'starting', since: Date.now() });
  } catch (err) {
    throw isRefusedBySystem(err) ? new LoginRefusedBySystemError() : err;
  }
  const child = spawn(process.execPath, [process.argv[1], 'login', '--background'], {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  });
  let stopped = false;
  child.on('error', () => (stopped = true));
  child.on('exit', () => (stopped = true));
  child.unref();

  const url = await waitForLink(() => stopped);
  if (url !== null) return url;
  child.kill();
  throw new LoginStoppedError(COULD_NOT_START);
}

/** The link to sign in with: of the login already waiting or just starting, else of a new one. */
export async function backgroundLoginLink(): Promise<string> {
  const login = readBackgroundLogin();
  if (login?.state === 'waiting') return login.url;
  // Another command is starting one: a second would make its link a dead one.
  const state = readState();
  if (state?.state === 'starting' && Date.now() - state.since < START_TIMEOUT_MS) {
    const url = await waitForLink(() => readState() === null);
    if (url !== null) return url;
  }
  return startBackgroundLogin();
}

/**
 * Nobody is at the terminal to sign in, so the command ends here with the link
 * to give them. `nextStep` says what to do once they have.
 */
export class SignInNeededError extends LoginStoppedError {
  constructor(url: string, nextStep: string) {
    super(
      `Not signed in yet. Open this link on this computer, sign in to CanUp or create a free account, then click Authorize:\n\n  ${url}\n\nThe link works for ${BACKGROUND_LOGIN_MINUTES} minutes. Nothing has to stay running here. ${nextStep}`,
    );
    this.name = 'SignInNeededError';
  }
}

/**
 * The background process itself: log in, keeping the state file true for the
 * commands that read it. It ends without a word once the file is another's.
 */
export async function runBackgroundLogin(): Promise<void> {
  const isMine = (): boolean => {
    const state = readState();
    return state?.state === 'waiting' && state.pid === process.pid;
  };
  let waiting = false;
  let watch: NodeJS.Timeout | undefined;
  try {
    await performLogin({
      minutes: BACKGROUND_LOGIN_MINUTES,
      onLink: (url) => {
        const expiresAt = Date.now() + BACKGROUND_LOGIN_MINUTES * MS_PER_MINUTE;
        saveState({ state: 'waiting', url, pid: process.pid, site: canupUrl(), expiresAt });
        waiting = true;
        watch = setInterval(() => {
          if (!isMine()) process.exit(0);
        }, REPLACED_POLL_MS);
      },
    });
    if (isMine()) forgetBackgroundLogin();
  } catch (err) {
    if (!waiting || isMine()) {
      saveState({ state: 'failed', reason: err instanceof Error ? err.message : String(err) });
    }
    process.exit(1);
  } finally {
    clearInterval(watch);
  }
}
