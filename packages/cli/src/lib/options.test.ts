import { describe, test, expect } from 'vitest';
import { InvalidArgumentError } from 'commander';
import { parsePositiveInteger } from './options.js';

describe('parsePositiveInteger', () => {
  test('returns the number for a whole number greater than 0', () => {
    expect(parsePositiveInteger('5')).toBe(5);
  });

  test.for(['0', '-1', '1.5', 'abc', ''])('refuses %j', (value) => {
    expect(() => parsePositiveInteger(value)).toThrow(InvalidArgumentError);
    expect(() => parsePositiveInteger(value)).toThrow('must be a whole number greater than 0');
  });
});
