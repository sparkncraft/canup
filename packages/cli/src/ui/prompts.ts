import { confirm } from '@inquirer/prompts';
import { readStdinPipe, reduceHiddenInput, type HiddenInputState } from '../lib/input.js';
import { canAsk } from '../lib/terminal.js';
import { USAGE_ERROR_EXIT_CODE } from '../lib/exit-codes.js';
import { error, hint, info } from './output.js';

/** Exit code for a prompt closed with Ctrl-C: 128 + SIGINT, as shells report an interrupt. */
export const PROMPT_CANCELLED_EXIT_CODE = 130;

/** What every prompt prints when the user closes it with Ctrl-C. */
const PROMPT_CANCELLED_MESSAGE = 'Cancelled.';

/** `@inquirer/prompts` rejects with an error of this name on Ctrl-C; it does not export the class. */
const PROMPT_EXIT_ERROR_NAME = 'ExitPromptError';

/** Help text of the `--yes` option on commands that ask before changing data. */
export const YES_OPTION_DESCRIPTION = 'Skip the confirmation prompt';

/** True when the user closed an interactive prompt with Ctrl-C. */
export function isPromptCancelled(err: unknown): boolean {
  return err instanceof Error && err.name === PROMPT_EXIT_ERROR_NAME;
}

/**
 * Print `Cancelled.` when the user closed an interactive prompt with Ctrl-C.
 * Returns true when it printed, so the command only exits with
 * {@link PROMPT_CANCELLED_EXIT_CODE}; returns false for any other error.
 */
export function reportPromptCancelled(err: unknown): boolean {
  if (!isPromptCancelled(err)) return false;
  error(PROMPT_CANCELLED_MESSAGE);
  return true;
}

/**
 * Ask before a command changes or deletes data. True to proceed, false when
 * declined, after printing `Nothing changed.`. `--yes` proceeds without asking.
 * Exits 2 without a terminal and without --yes; exits 130 on Ctrl-C.
 */
export async function confirmDestructive(
  question: string,
  { yes }: { yes?: boolean },
): Promise<boolean> {
  if (yes) return true;

  if (!canAsk()) {
    error('This command changes data and needs confirmation.');
    hint('Run it in a terminal, or pass `--yes`.');
    process.exit(USAGE_ERROR_EXIT_CODE);
    return false;
  }

  let confirmed: boolean;
  try {
    confirmed = await confirm({ message: question, default: false });
  } catch (err) {
    if (!reportPromptCancelled(err)) throw err;
    process.exit(PROMPT_CANCELLED_EXIT_CODE);
    return false;
  }

  if (!confirmed) info('Nothing changed.');
  return confirmed;
}

/**
 * Read a line of hidden input from the terminal, echoing nothing. Cancelling
 * prints `Cancelled.` and exits with {@link PROMPT_CANCELLED_EXIT_CODE}.
 */
export function readHiddenInput(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    process.stderr.write(prompt);

    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf-8');

    let state: HiddenInputState = { value: '', outcome: 'pending' };

    const onData = (chunk: string): void => {
      state = reduceHiddenInput(state, chunk);
      if (state.outcome === 'pending') return;

      cleanup();
      process.stderr.write('\n');
      if (state.outcome === 'cancelled') {
        error(PROMPT_CANCELLED_MESSAGE);
        process.exit(PROMPT_CANCELLED_EXIT_CODE);
      }
      resolve(state.value);
    };

    const cleanup = (): void => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
    };

    stdin.on('data', onData);
  });
}

/**
 * Acquire a sensitive value using the standard precedence: an explicit
 * `--value` flag (CI/scripting), then a piped stdin (non-TTY), then an
 * interactive hidden prompt, unless nobody would see it. The flag is honored whenever it is present —
 * including an explicit empty string — so callers apply their own
 * empty-value guard on the result.
 */
export async function readSecretInput(
  flagValue: string | undefined,
  { prompt }: { prompt: string },
): Promise<string> {
  if (flagValue !== undefined) return flagValue;
  if (!process.stdin.isTTY) return readStdinPipe();
  if (!process.stderr.isTTY) {
    error('The value is typed in a terminal, and nobody would see the question here.');
    hint('Run it in a terminal, or pipe the value in.');
    process.exit(USAGE_ERROR_EXIT_CODE);
    return '';
  }
  return readHiddenInput(prompt);
}
