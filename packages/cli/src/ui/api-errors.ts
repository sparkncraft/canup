import { isCanupError } from '@canup/contracts';
import { isRateLimitError, RateLimitedError } from '../rate-limit.js';
import { error, hint } from './output.js';
import { CLI_COMMAND } from '../lib/command.js';

/**
 * Which key a command sends to the API: the user key saved by `canup login`,
 * or the project's app key saved by `canup init`. It decides how to recover
 * from a rejected key.
 */
export type ApiCredential = 'user' | 'app';

export const UNAUTHENTICATED_HINTS: Record<ApiCredential, string> = {
  user: `Run \`${CLI_COMMAND} login\`.`,
  app: `Run \`${CLI_COMMAND} init\` to create a new key for this project.`,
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

  if (err.httpStatus === 401) {
    error('Not authenticated.');
    hint(UNAUTHENTICATED_HINTS[credential]);
    return true;
  }

  return false;
}
