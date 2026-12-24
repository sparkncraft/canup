import { describe, expect, test as baseTest, vi } from 'vitest';
import { renderHook, waitFor, cleanup } from '@testing-library/react';
import { useCredits } from './use-credits.js';
import { fetchCredits } from '../internal/api-client.js';
import { queryClient, creditKey } from '../internal/query.js';
import { acquire } from '../internal/realtime.js';
import { CanupError } from '@canup/contracts';
import type { CreditBalance } from '@canup/contracts';

vi.mock('../internal/api-client.js', () => ({
  fetchCredits: vi.fn(),
}));
vi.mock('../internal/jwt-cache.js', () => ({
  getJwt: vi.fn().mockResolvedValue('mock-jwt'),
}));
// useCredits only ref-counts the shared SSE connection (acquire → release). The
// actual SSE → cache handling lives in realtime.ts and is tested there; here we
// just stub the lifecycle.
vi.mock('../internal/realtime.js', () => ({
  acquire: vi.fn(),
}));

const mockFetchCredits = vi.mocked(fetchCredits);
const mockAcquire = vi.mocked(acquire);
const release = vi.fn();

const mockBalance: CreditBalance = {
  quota: 100,
  used: 10,
  remaining: 90,
  resetAt: '2026-04-01T00:00:00Z',
  interval: 'monthly',
};

const test = baseTest.extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
  queryClient.clear();
  mockFetchCredits.mockResolvedValue(mockBalance);
  mockAcquire.mockReturnValue(release); // re-apply impl after global mockReset
  onCleanup(cleanup);
});

describe('useCredits', () => {
  test('returns { credits: null, loading: true, exhausted: false, error: null } initially', () => {
    const { result } = renderHook(() => useCredits('my-action'));

    expect(result.current.credits).toBeNull();
    expect(result.current.loading).toBe(true);
    expect(result.current.exhausted).toBe(false);
    expect(result.current.error).toBeNull();
    expect(typeof result.current.refetch).toBe('function');
    expect(result.current).not.toHaveProperty('refresh');
  });

  // An app may list it in a useEffect's dependencies: a new function on every
  // render would run that effect, and load again, in a loop.
  test('refetch is the same function on every render', async () => {
    const { result, rerender } = renderHook(() => useCredits('my-action'));
    const first = result.current.refetch;
    await waitFor(() => {
      expect(result.current.credits).not.toBeNull();
    });
    rerender();
    expect(result.current.refetch).toBe(first);
  });

  test('fetches credits from server on mount and names their refresh date resetsAt', async () => {
    const { result } = renderHook(() => useCredits('my-action'));

    await waitFor(() => {
      expect(result.current.credits).toEqual({
        limit: 100,
        used: 10,
        remaining: 90,
        resetsAt: '2026-04-01T00:00:00Z',
        interval: 'monthly',
      });
    });

    expect(mockFetchCredits).toHaveBeenCalledWith('my-action');
    expect(result.current.loading).toBe(false);
  });

  test('exhausted is true when remaining <= 0 and limit !== null', async () => {
    const exhausted: CreditBalance = { ...mockBalance, remaining: 0, used: 100 };
    mockFetchCredits.mockResolvedValue(exhausted);

    const { result } = renderHook(() => useCredits('my-action'));

    await waitFor(() => {
      expect(result.current.credits).toBeTruthy();
    });

    expect(result.current.exhausted).toBe(true);
  });

  test('exhausted is false when limit is null (free/unlimited action)', async () => {
    const freeAction: CreditBalance = { ...mockBalance, quota: null, remaining: 0 };
    mockFetchCredits.mockResolvedValue(freeAction);

    const { result } = renderHook(() => useCredits('my-action'));

    await waitFor(() => {
      expect(result.current.credits).toBeTruthy();
    });

    expect(result.current.exhausted).toBe(false);
  });

  // A UI that shows "{remaining} left" or disables at 0 must not read an
  // unlimited action as one with nothing left: the server reports 0 for it.
  test('an action with no credit limit has no remaining count', async () => {
    mockFetchCredits.mockResolvedValue({
      ...mockBalance,
      quota: null,
      used: 0,
      remaining: 0,
      interval: null,
      resetAt: null,
    });

    const { result } = renderHook(() => useCredits('my-action'));

    await waitFor(() => {
      expect(result.current.credits).toEqual({
        used: 0,
        limit: null,
        remaining: null,
        interval: null,
        resetsAt: null,
      });
    });
    expect(result.current.exhausted).toBe(false);
  });

  // Two runs that pass the check together can spend one credit more than the
  // quota; the count a UI shows still stops at 0.
  test('a balance spent past the quota counts 0 left and is exhausted', async () => {
    const negative: CreditBalance = { ...mockBalance, remaining: -1, used: 101 };
    mockFetchCredits.mockResolvedValue(negative);

    const { result } = renderHook(() => useCredits('my-action'));

    await waitFor(() => {
      expect(result.current.credits).toBeTruthy();
    });

    expect(result.current.credits!.remaining).toBe(0);
    expect(result.current.exhausted).toBe(true);
  });

  test('refetch() loads the balance again', async () => {
    const { result } = renderHook(() => useCredits('my-action'));

    await waitFor(() => {
      expect(result.current.credits).toMatchObject({ remaining: 90 });
    });

    const callsBefore = mockFetchCredits.mock.calls.length;

    const refreshed: CreditBalance = { ...mockBalance, used: 20, remaining: 80 };
    mockFetchCredits.mockResolvedValue(refreshed);

    result.current.refetch();

    await waitFor(() => {
      expect(mockFetchCredits.mock.calls.length).toBeGreaterThan(callsBefore);
    });

    await waitFor(() => {
      expect(result.current.credits!.remaining).toBe(80);
    });
  });

  test('exposes error as CanupError when fetch fails after retries', async () => {
    mockFetchCredits.mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useCredits('my-action'));

    await waitFor(
      () => {
        expect(result.current.loading).toBe(false);
      },
      { timeout: 5000 },
    );

    expect(result.current.credits).toBeNull();
    expect(result.current.exhausted).toBe(false);
    expect(result.current.error).not.toBeNull();
    expect(result.current.error!.code).toBe('TRANSPORT_ERROR');
    expect(result.current.error!.message).toBe('Network error');
  });

  // A failed load must reach the developer: a mistyped action name otherwise
  // shows nothing but a disabled button. Once per action and cause, not on
  // every retry or every mounted counter.
  test('a failed load is logged once per action, naming the action and the cause', async () => {
    using warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFetchCredits.mockRejectedValue(
      new CanupError('ACTION_NOT_FOUND', "Action 'genrate' not found", 404),
    );

    const first = renderHook(() => useCredits('genrate'));
    renderHook(() => useCredits('genrate'));
    // The query retries once before it fails.
    await waitFor(
      () => {
        expect(first.result.current.error).not.toBeNull();
      },
      { timeout: 5000 },
    );
    first.result.current.refetch();
    await waitFor(() => {
      expect(mockFetchCredits.mock.calls.length).toBeGreaterThan(1);
    });

    expect(warn).toHaveBeenCalledExactlyOnceWith(
      `[canup] couldn't load the credits of action "genrate": ACTION_NOT_FOUND: Action 'genrate' not found`,
    );
  });

  test('live updates land via the credit cache (realtime.ts writes it, the hook reads it)', async () => {
    // SSE `credits` events are applied in realtime.ts by writing
    // creditKey(action); useCredits re-renders off that same cache. This is the
    // consumer side of the live flow — the dispatch itself is tested in
    // realtime.test.ts.
    const { result } = renderHook(() => useCredits('my-action'));

    await waitFor(() => {
      expect(result.current.credits).toMatchObject({ remaining: 90 });
    });
    expect(result.current.credits!.remaining).toBe(90);

    const updated: CreditBalance = { ...mockBalance, used: 50, remaining: 50 };
    queryClient.setQueryData(creditKey('my-action'), updated);

    await waitFor(() => {
      expect(result.current.credits!.remaining).toBe(50);
    });
  });

  test('acquires the shared SSE connection on mount', () => {
    renderHook(() => useCredits('my-action'));
    expect(mockAcquire).toHaveBeenCalledOnce();
  });

  test('releases the SSE connection on unmount', () => {
    const { unmount } = renderHook(() => useCredits('my-action'));
    expect(mockAcquire).toHaveBeenCalledOnce();

    unmount();
    expect(release).toHaveBeenCalledOnce();
  });
});
