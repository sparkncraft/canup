import { describe, expect, test, vi } from 'vitest';
import { canAsk } from './terminal.js';

describe('canAsk', () => {
  test.for([
    [true, true, true],
    [true, false, false],
    [false, true, false],
  ] as const)('input terminal %s, output terminal %s: %s', ([input, output, expected]) => {
    vi.stubGlobal('process', { stdin: { isTTY: input }, stdout: { isTTY: output } });
    expect(canAsk()).toBe(expected);
  });
});
