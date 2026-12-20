import { describe, expect, onTestFinished, test } from 'vitest';
import { QueryClient } from '@tanstack/react-query';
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
