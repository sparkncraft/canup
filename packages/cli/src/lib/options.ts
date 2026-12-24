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

/** The language of an action's file, as `--language` takes it. */
export type SourceLanguage = 'typescript' | 'javascript' | 'python';

/** The values `--language` takes, for help texts and messages. */
export const LANGUAGE_CHOICES = 'typescript, javascript or python';

/**
 * Reads the `--language` option, exiting with a message on anything else.
 * `nodejs`, the runtime's name, still means JavaScript.
 */
export function parseSourceLanguage(value: string): SourceLanguage {
  if (value === 'nodejs') return 'javascript';
  if (value === 'typescript' || value === 'javascript' || value === 'python') return value;
  error(`Invalid language: "${value}". Use ${LANGUAGE_CHOICES}.`);
  process.exit(USAGE_ERROR_EXIT_CODE);
}

/** The runtime CanUp runs a file of this language on: TypeScript and JavaScript share Node.js. */
export function runtimeOf(language: SourceLanguage): Language {
  return language === 'python' ? 'python' : 'nodejs';
}
