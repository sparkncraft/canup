import { hostname as osHostname } from 'node:os';
import { randomBytes } from 'node:crypto';
import open from 'open';
import { startCallbackServer, type AuthorizationCallback } from './oauth-server.js';
import { createPkcePair, PKCE_CHALLENGE_METHOD } from './pkce.js';
import { saveCredentials, type UserCredentials } from './token-store.js';
import { CanupClient } from '../api-client.js';
import { DEFAULT_CANUP_URL } from '@canup/contracts';
import { info, success } from '../ui/output.js';

const STATE_NONCE_BYTES = 16;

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
 *
 * Returns the saved credentials for callers/tests that want them.
 */
export async function performLogin(): Promise<UserCredentials> {
  const apiUrl = process.env.CANUP_URL ?? DEFAULT_CANUP_URL;
  const host = osHostname();
  const state = randomBytes(STATE_NONCE_BYTES).toString('hex');
  const pkce = createPkcePair();
  const { port, callbackPromise, close } = await startCallbackServer(state);

  let callback: AuthorizationCallback;
  try {
    const url = new URL('/cli/login', apiUrl);
    url.searchParams.set('port', String(port));
    if (host) url.searchParams.set('host', host);
    url.searchParams.set('state', state);
    url.searchParams.set('code_challenge', pkce.challenge);
    url.searchParams.set('code_challenge_method', PKCE_CHALLENGE_METHOD);
    const targetUrl = url.toString();

    info('Opening browser for GitHub login...');
    console.log(`If the browser does not open, go to:\n\n  ${targetUrl}\n`);
    await openBrowser(targetUrl);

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
