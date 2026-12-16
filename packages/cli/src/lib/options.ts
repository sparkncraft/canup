import type { Language } from '@canup/contracts';
import { InvalidArgumentError } from 'commander';
import { error } from '../ui/output.js';
import { USAGE_ERROR_EXIT_CODE } from './exit-codes.js';

const WHOLE_NUMBER_PATTERN = /^\d+$/;

/** Commander `argParser` for an option that takes a count, such as `--limit`. */
export function parsePositiveInteger(value: string): number {
  const parsed = Number(value);
  if (!WHOLE_NUMBER_PATTERN.test(value) || parsed < 1) {
    throw new InvalidArgumentError('must be a whole number greater than 0');
  }
  return parsed;
}

/** Validate the `--language` option, exiting with a message on anything else. */
export function assertLanguage(language: string): asserts language is Language {
  if (language !== 'python' && language !== 'nodejs') {
    error(`Invalid language: "${language}". Must be "python" or "nodejs".`);
    process.exit(USAGE_ERROR_EXIT_CODE);
  }
}
