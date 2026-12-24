import { isCanupError } from '@canup/contracts';
import { isRateLimitError, RateLimitedError } from '../rate-limit.js';
import { error, hint } from './output.js';
import { CLI_COMMAND } from '../lib/command.js';
import { API_KEY_ENV, APP_KEYS_PAGE, apiKeyFromEnv } from '../config/api-key-env.js';
import { loadProjectConfig } from '../config/project-config.js';

/**
 * Which key a command sends to the API: the user key saved by `canup login`,
 * or the project's app key saved by `canup init`. It decides how to recover
 * from a rejected key.
 */
export type ApiCredential = 'user' | 'app';

export const UNAUTHENTICATED_HINTS: Record<ApiCredential, string> = {
  user: `Run \`${CLI_COMMAND} login\`.`,
  app: `Run \`${CLI_COMMAND} init\` to create a new key for this app.`,
};

/**
 * Print the API errors every command handles the same way: rate limiting and
 * a rejected key (401). Returns true when it printed, so the command only
 * exits; returns false for anything else, which the command handles itself.
 */
export function reportApiError(err: unknown, credential: ApiCredential): boolean {
  if (!isCanupError(err)) return false;

  if (isRateLimitError(err)) {
    const seconds = err instanceof RateLimitedError ? err.retryAfterSeconds : undefined;
    error('Too many requests.');
    hint(seconds === undefined ? 'Try again in a moment.' : `Try again in ${seconds} s.`);
    return true;
  }

  // In CI the key comes from the variable, where init can't run: CanUp rejects
  // it (401), or it is another app's key, so this app isn't found for it.
  if (
    credential === 'app' &&
    apiKeyFromEnv() !== null &&
    (err.httpStatus === 401 || err.code === 'APP_NOT_FOUND')
  ) {
    error(`${API_KEY_ENV} isn't a valid key for ${appLabel()}.`);
    hint(`Create one in ${APP_KEYS_PAGE}.`);
    return true;
  }

  if (err.httpStatus === 401) {
    error('Not authenticated.');
    hint(UNAUTHENTICATED_HINTS[credential]);
    return true;
  }

  return false;
}

/** "this app (<id>)", from canup/canup.json, or "this app" when it can't be read. */
function appLabel(): string {
  try {
    const appId = loadProjectConfig()?.config.appId;
    return appId ? `this app (${appId})` : 'this app';
  } catch {
    return 'this app';
  }
}
