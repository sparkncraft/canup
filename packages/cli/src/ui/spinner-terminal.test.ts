import { describe, expect, test, vi } from 'vitest';
import { createSpinner } from './spinner.js';

/** More terminal calls than any spinner frame and its erasure take: past it, drawing never ends. */
const MAX_CALLS = 1_000;

/** What a spinner does to a terminal: writes, and the cursor moves of a real one. */
const TERMINAL_CALLS = ['write', 'cursorTo', 'moveCursor', 'clearLine'] as const;

/**
 * Make stderr a terminal reporting `columns`, as some terminals do (a minimized
 * window, a scripted one a coding agent drives), and count the calls made on it.
 */
function terminalOf(columns: number) {
  const stderr = process.stderr as NodeJS.WriteStream;
  const own = Object.fromEntries(
    ['isTTY', 'columns', ...TERMINAL_CALLS].map((key) => [
      key,
      Object.getOwnPropertyDescriptor(stderr, key),
    ]),
  );
  let calls = 0;
  const call = vi.fn(() => {
    if (++calls > MAX_CALLS) throw new Error('the spinner never stops drawing');
    return true;
  });
  const define = (key: string, value: unknown) =>
    Object.defineProperty(stderr, key, { value, configurable: true, writable: true });
  define('isTTY', true);
  define('columns', columns);
  for (const key of TERMINAL_CALLS) define(key, call);
  vi.stubEnv('CI', undefined);
  vi.stubEnv('TERM', 'xterm-256color');
  return {
    call,
    [Symbol.dispose]() {
      for (const [key, descriptor] of Object.entries(own)) {
        if (descriptor) Object.defineProperty(stderr, key, descriptor);
        else Reflect.deleteProperty(stderr, key);
      }
    },
  };
}

describe('the spinner in a real terminal', () => {
  test.for([0, 80])('stops after a few calls in a terminal of %i columns', (columns) => {
    using terminal = terminalOf(columns);

    const spin = createSpinner('Checking the app ID with Canva...');
    spin.update('Still checking...');
    spin.stop();
    createSpinner('Deploying...').succeed('Deployed');

    expect(terminal.call.mock.calls.length).toBeGreaterThan(0);
    expect(terminal.call.mock.calls.length).toBeLessThan(MAX_CALLS);
  });
});
