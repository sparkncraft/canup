import { describe, expect, test } from 'vitest';
import { CanupError, isCanupError } from './index.js';

describe('CanupError', () => {
  test('an error built in a test is told apart by isCanupError', () => {
    const error = new CanupError('CREDITS_EXHAUSTED', 'No credits left.', 402);

    expect(isCanupError(error)).toBe(true);
    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({ code: 'CREDITS_EXHAUSTED', httpStatus: 402 });
    expect(isCanupError(new Error('other'))).toBe(false);
  });
});
