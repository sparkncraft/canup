import { InvalidArgumentError } from 'commander';

const WHOLE_NUMBER_PATTERN = /^\d+$/;

/** Commander `argParser` for an option that takes a count, such as `--limit`. */
export function parsePositiveInteger(value: string): number {
  const parsed = Number(value);
  if (!WHOLE_NUMBER_PATTERN.test(value) || parsed < 1) {
    throw new InvalidArgumentError('must be a whole number greater than 0');
  }
  return parsed;
}
