import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test } from '#test/fixtures.js';
import { REVOKE_TIMEOUT_MS, revokeWithTimeout } from './revoke.js';

/** A revoke that settles only when its signal aborts, as `fetch` does. */
function revokeThatWaitsForAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    signal.addEventListener('abort', () => {
      reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' }));
    });
  });
}

describe('revokeWithTimeout', () => {
  test('a resolved revoke is revoked and leaves no timer running', async ({ timers: _ }) => {
    const outcome = await revokeWithTimeout(async () => undefined);

    expect(outcome).toEqual({ revoked: true });
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a rejection is not revoked, with the reason', async () => {
    const outcome = await revokeWithTimeout(async () => {
      throw new CanupError('TRANSPORT_ERROR', "Couldn't reach localhost:59999 (ECONNREFUSED).");
    });

    expect(outcome).toEqual({
      revoked: false,
      reason: "Couldn't reach localhost:59999 (ECONNREFUSED)",
    });
  });

  test('a revoke slower than the timeout is aborted and not revoked', async ({ timers }) => {
    let received: AbortSignal | undefined;
    const pending = revokeWithTimeout((signal) => {
      received = signal;
      return revokeThatWaitsForAbort(signal);
    });

    await timers.advance(REVOKE_TIMEOUT_MS - 1);
    expect(received?.aborted).toBe(false);

    await timers.advance(1);
    await expect(pending).resolves.toEqual({ revoked: false, reason: 'timed out after 5 s' });
    expect(received?.aborted).toBe(true);
  });
});
