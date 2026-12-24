import { describe, expect, onTestFinished, test, vi } from 'vitest';
import { QueryClient, QueryObserver, focusManager, onlineManager } from '@tanstack/react-query';
import { creditKey, customerKey, queryClient, retryFailedQueries } from './query.js';

describe('query', () => {
  test('queryClient is a QueryClient with correct defaults', () => {
    expect(queryClient).toBeInstanceOf(QueryClient);

    const defaults = queryClient.getDefaultOptions();
    expect(defaults.queries?.refetchOnWindowFocus).toBe(true);
    expect(defaults.queries?.retry).toBe(1);
  });

  test('safety-net poll is visible-tab-only and at most every 5 minutes', () => {
    const defaults = queryClient.getDefaultOptions();
    expect(defaults.queries?.refetchIntervalInBackground).toBe(false);
    expect(defaults.queries?.refetchInterval).toBe(5 * 60_000);
  });

  /** Watches a query, as a mounted component does, until the test ends. */
  function watch(queryFn: () => Promise<number>) {
    const observer = new QueryObserver(queryClient, {
      queryKey: ['watched'],
      queryFn,
      staleTime: 0,
    });
    const stop = observer.subscribe(() => undefined);
    onTestFinished(() => {
      stop();
      queryClient.clear();
    });
  }

  // The SDK has no QueryClientProvider to mount its client, so it mounts it
  // itself: otherwise the focus refetch, the safety net for a stream that died
  // quietly, never runs.
  test('coming back to the panel refetches a stale query', async () => {
    const queryFn = vi.fn().mockResolvedValue(1);
    watch(queryFn);
    await vi.waitFor(() => {
      expect(queryFn).toHaveBeenCalledTimes(1);
    });

    focusManager.setFocused(false);
    focusManager.setFocused(true);
    onTestFinished(() => {
      focusManager.setFocused(undefined);
    });

    await vi.waitFor(() => {
      expect(queryFn).toHaveBeenCalledTimes(2);
    });
  });

  // An app that uses TanStack Query itself turns on its offline detection,
  // which the SDK shares. Requests still go out offline, so the components
  // show their connection failure instead of waiting forever.
  test('offline, a query still runs, and so does a mutation', async () => {
    onlineManager.setOnline(false);
    onTestFinished(() => {
      onlineManager.setOnline(true);
    });
    const queryFn = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    watch(queryFn);
    await vi.waitFor(() => {
      expect(queryFn).toHaveBeenCalled();
    });

    const mutationFn = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(
      queryClient.getMutationCache().build(queryClient, { mutationFn }).execute(undefined),
    ).rejects.toThrow('Failed to fetch');
  });

  test('creditKey returns ["credits", action] tuple', () => {
    expect(creditKey('my-action')).toEqual(['credits', 'my-action']);
  });

  test('retryFailedQueries resets only the queries that failed before loading any data', async () => {
    onTestFinished(() => {
      queryClient.clear();
    });
    const failedKey = creditKey('failed');
    const staleKey = creditKey('stale');
    const loaded = { appName: 'Acme' };
    queryClient.setQueryData(customerKey(), loaded);
    queryClient.setQueryData(staleKey, loaded);
    const failed = queryClient.getQueryCache().build(queryClient, { queryKey: failedKey });
    failed.setState({ status: 'error', error: new Error('boom') });
    queryClient
      .getQueryCache()
      .find({ queryKey: staleKey })
      ?.setState({ status: 'error', error: new Error('poll failed') });

    await retryFailedQueries();

    expect(queryClient.getQueryState(failedKey)?.status).toBe('pending');
    expect(queryClient.getQueryData(staleKey)).toBe(loaded);
    expect(queryClient.getQueryData(customerKey())).toBe(loaded);
  });
});
