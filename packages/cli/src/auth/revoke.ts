import { isCanupError } from '@canup/contracts';
import { CanupClient } from '../api-client.js';
import type { StoredProjectKey, UserCredentials } from './token-store.js';

/**
 * How long a key revoke may take before it is given up. Long enough for a slow
 * network; an offline machine fails at once anyway (connection refused, no DNS).
 */
export const REVOKE_TIMEOUT_MS = 5_000;

/** The dashboard page where a user revokes a user key by hand. */
export const USER_KEYS_PAGE = 'Account, API keys';

/** The dashboard page where a user revokes a project key by hand. */
export const PROJECT_KEYS_PAGE = 'Config, API keys';

/** Why a project key saved without its id cannot be revoked from here. */
const NO_KEY_ID_REASON = 'it was saved without its id by an older CLI';

export type RevokeOutcome = { revoked: true } | { revoked: false; reason: string };

const TRAILING_PERIOD = /\.$/;

/**
 * Revoke a stored user key on the server. The request carries that key itself,
 * because a user key may revoke only itself; a 401 means the key no longer
 * authenticates (already revoked in the dashboard), so nothing is left to revoke.
 */
export function revokeStoredUserKey({ userKey, keyId }: UserCredentials): Promise<RevokeOutcome> {
  const client = new CanupClient({ token: userKey });
  return revokeWithTimeout(async (signal) => {
    try {
      await client.revokeUserKey(keyId, { signal });
    } catch (err) {
      if (isCanupError(err) && err.httpStatus === 401) return;
      throw err;
    }
  });
}

/**
 * Revoke a stored project key on the server, with that key itself: an app key
 * may revoke its own row. A 401 (the key no longer authenticates) or a 404
 * (the key or its app is gone) leaves nothing to revoke.
 */
export function revokeStoredProjectKey({
  appId,
  apiKey,
  keyId,
}: StoredProjectKey): Promise<RevokeOutcome> {
  if (!keyId) return Promise.resolve({ revoked: false, reason: NO_KEY_ID_REASON });
  const client = new CanupClient({ token: apiKey });
  return revokeWithTimeout(async (signal) => {
    try {
      await client.revokeAppKey(appId, keyId, { signal });
    } catch (err) {
      if (isCanupError(err) && (err.httpStatus === 401 || err.httpStatus === 404)) return;
      throw err;
    }
  });
}

/**
 * Run a server-side key revoke, bounded by `REVOKE_TIMEOUT_MS`: the callback
 * gets a signal that aborts when the time is up. Never throws, so logout and
 * re-login always finish locally; the outcome says whether the key is revoked
 * and, if not, why, without a trailing period so it can end the caller's
 * sentence.
 */
export async function revokeWithTimeout(
  revoke: (signal: AbortSignal) => Promise<unknown>,
): Promise<RevokeOutcome> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, REVOKE_TIMEOUT_MS);
  try {
    await revoke(controller.signal);
    return { revoked: true };
  } catch (err) {
    if (controller.signal.aborted) {
      return { revoked: false, reason: `timed out after ${REVOKE_TIMEOUT_MS / 1000} s` };
    }
    const message = err instanceof Error ? err.message : String(err);
    return { revoked: false, reason: message.replace(TRAILING_PERIOD, '') };
  } finally {
    clearTimeout(timer);
  }
}
