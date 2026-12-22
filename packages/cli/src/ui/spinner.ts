import chalk from 'chalk';
import ora from 'ora';
import type { Ora } from 'ora';
import { formatDuration } from '../lib/format.js';

/**
 * Ora spinner wrapper with duration tracking.
 *
 * Provides a minimal Vercel-feel spinner experience with automatic
 * duration display on success.
 */

export interface Spinner {
  /** Update the spinner text */
  update(text: string): void;
  /** Stop with a green checkmark + text + gray duration */
  succeed(text: string): void;
  /** Stop with a red X + text */
  fail(text: string): void;
  /** Stop and leave no line behind */
  stop(): void;
}

/**
 * Create a spinner with duration tracking.
 *
 * Usage:
 *   const spin = createSpinner('Deploying...')
 *   // ...do work...
 *   spin.succeed('Deployed')  // shows: ✓ Deployed (1.2s)
 */
export function createSpinner(text: string): Spinner {
  const startTime = Date.now();
  const spinner: Ora = ora({ text, color: 'cyan' }).start();

  return {
    update(newText: string) {
      spinner.text = newText;
    },
    succeed(successText: string) {
      spinner.stopAndPersist({
        symbol: chalk.green('✓'),
        text: `${successText} ${chalk.gray(`(${formatDuration(Date.now() - startTime)})`)}`,
      });
    },
    fail(failText: string) {
      spinner.stopAndPersist({ symbol: chalk.red('✗'), text: failText });
    },
    stop() {
      spinner.stop();
    },
  };
}

/**
 * Async helper that runs a function with a spinner.
 *
 * Starts the spinner, runs fn, shows succeed/fail with duration.
 *
 * Usage:
 *   const result = await withSpinner('Deploying...', async () => {
 *     return await deploy()
 *   }, 'Deployed')
 */
export async function withSpinner<T>(
  text: string,
  fn: () => Promise<T>,
  successText?: string,
): Promise<T> {
  const spin = createSpinner(text);

  try {
    const result = await fn();
    spin.succeed(successText ?? text);
    return result;
  } catch (err) {
    spin.fail(text);
    throw err;
  }
}
