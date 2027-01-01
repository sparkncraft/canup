import { hostname as osHostname } from 'node:os';
import { randomBytes } from 'node:crypto';
import open from 'open';
import {
  LOGIN_TIMEOUT_MINUTES,
  LoginNeedsBrowserError,
  startCallbackServer,
  type AuthorizationCallback,
} from './oauth-server.js';
import { createPkcePair, PKCE_CHALLENGE_METHOD } from './pkce.js';
import { revokeStoredUserKey, USER_KEYS_PAGE } from './revoke.js';
import { loadCredentials, saveCredentials, type UserCredentials } from './token-store.js';
import { CanupClient } from '../api-client.js';
import { DEFAULT_CANUP_URL } from '@canup/contracts';
import { info, success, warn } from '../ui/output.js';

const STATE_NONCE_BYTES = 16;

/** Values of `CI` that say it isn't a CI run, as some setups write it. */
const NOT_CI_VALUES: ReadonlySet<string> = new Set(['', 'false', '0']);

/** True on a CI runner: every common one sets `CI`. */
const isCiRun = (): boolean => {
  const ci = process.env.CI;
  return ci !== undefined && !NOT_CI_VALUES.has(ci.toLowerCase());
};

/** Stop a login in a CI run, where nobody can open its link. */
export function refuseLoginInCi(): void {
  if (isCiRun()) throw new LoginNeedsBrowserError();
}

export interface LoginOptions {
  /** How long to wait for the person; {@link LOGIN_TIMEOUT_MINUTES} by default. */
  minutes?: number;
  /** Takes the link instead of the terminal, for a login nobody watches. */
  onLink?: (url: string) => void;
}

/**
 * Perform the full OAuth login flow (authorization code with PKCE):
 *
 * 1. Start a local callback server (random OS-assigned port).
 * 2. Print the CLI login page URL, with `port`, `host`, a fresh `state`
 *    nonce and the PKCE `code_challenge`, and try to open it in the browser.
 * 3. Wait for the loopback callback carrying the state we sent and a
 *    one-time `code`; the callback server ignores replies with any other state.
 * 4. Exchange the code and the PKCE verifier for an API key, so the key
 *    never travels in a URL.
 * 5. Save credentials and print "Logged in as <email>."
 * 6. Revoke the key this login replaces on this machine, best effort.
 *
 * Returns the saved credentials for callers/tests that want them. In a CI run
 * it throws {@link LoginNeedsBrowserError} at once, rather than wait for a
 * browser nobody will open.
 */
export async function performLogin({
  minutes = LOGIN_TIMEOUT_MINUTES,
  onLink,
}: LoginOptions = {}): Promise<UserCredentials> {
  refuseLoginInCi();
  const apiUrl = process.env.CANUP_URL ?? DEFAULT_CANUP_URL;
  const previous = loadCredentials();
  const host = osHostname();
  const state = randomBytes(STATE_NONCE_BYTES).toString('hex');
  const pkce = createPkcePair();
  const { port, callbackPromise, close } = await startCallbackServer(state, minutes);

  let callback: AuthorizationCallback;
  try {
    const url = new URL('/cli/login', apiUrl);
    url.searchParams.set('port', String(port));
    if (host) url.searchParams.set('host', host);
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', pkce.challenge);
    url.searchParams.set('code_challenge_method', PKCE_CHALLENGE_METHOD);
    const targetUrl = url.toString();

    if (onLink) {
      onLink(targetUrl);
    } else {
      info('Opening your browser to sign in to CanUp...');
      console.log(`If the browser does not open, go to:\n\n  ${targetUrl}\n`);
    }
    await openBrowser(targetUrl);
    info(
      `Waiting for you to finish in the browser (up to ${minutes} minutes). Press Ctrl-C to stop.`,
    );

    callback = await callbackPromise;
  } finally {
    close();
  }

  const issued = await new CanupClient({ apiUrl }).exchangeCliLoginCode({
    code: callback.code,
    codeVerifier: pkce.verifier,
  });
  const credentials: UserCredentials = { userKey: issued.key, keyId: issued.keyId };
  saveCredentials(credentials);

  // Fetch identity for the success message. This also confirms the key
  // works against `/v1/me` before we tell the user they're logged in.
  try {
    const client = new CanupClient({ token: credentials.userKey });
    const me = await client.getMe();
    success(`Logged in as ${me.email}.`);
  } catch {
    // Credentials are saved either way; surface a generic confirmation if
    // the identity fetch fails (e.g. transient network).
    success('Logged in.');
  }

  if (previous && previous.keyId !== credentials.keyId) {
    const outcome = await revokeStoredUserKey(previous);
    if (!outcome.revoked) {
      warn(`Could not revoke your previous key on this machine; revoke it in ${USER_KEYS_PAGE}.`);
    }
  }

  return credentials;
}

/**
 * Best effort: the URL is already on screen, so a browser that cannot be
 * opened (SSH, containers, no `xdg-open`) must not stop the login.
 */
async function openBrowser(url: string): Promise<void> {
  try {
    const opener = await open(url);
    // `open` reports a missing opener as an 'error' event on the spawned
    // process, not as a rejection; left unhandled, that event crashes the CLI.
    opener.on('error', () => {});
  } catch {
    // The user opens the URL by hand.
  }
}
