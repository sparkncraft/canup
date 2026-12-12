import { isCanupError } from '@canup/contracts';
import { isRateLimitError, RateLimitedError } from '../rate-limit.js';
import { error, hint } from './output.js';

/**
 * Which key a command sends to the API: the user key saved by `canup login`,
 * or the project's app key saved by `canup init`. It decides how to recover
 * from a rejected key.
 */
export type ApiCredential = 'user' | 'app';

const UNAUTHENTICATED_HINTS: Record<ApiCredential, string> = {
  user: 'Run `canup login`.',
  app: 'Run `canup init` to create a new key for this project.',
};

/** Exit code for a prompt closed with Ctrl-C: 128 + SIGINT, as shells report an interrupt. */
export const PROMPT_CANCELLED_EXIT_CODE = 130;

/** `@inquirer/prompts` rejects with an error of this name on Ctrl-C; it does not export the class. */
const PROMPT_EXIT_ERROR_NAME = 'ExitPromptError';

/**
 * Print `Cancelled.` when the user closed an interactive prompt with Ctrl-C.
 * Returns true when it printed, so the command only exits with
 * {@link PROMPT_CANCELLED_EXIT_CODE}; returns false for any other error.
 */
export function reportPromptCancelled(err: unknown): boolean {
  if (!(err instanceof Error) || err.name !== PROMPT_EXIT_ERROR_NAME) return false;
  error('Cancelled.');
  return true;
}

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
