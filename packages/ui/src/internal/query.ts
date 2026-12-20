import { QueryClient } from '@tanstack/react-query';

/**
 * SSE delivers live credit-balance updates via `acquire()` in
 * `./realtime.ts`. Two safety nets cover the rare case where SSE dies
 * silently (e.g., a corporate proxy that buffers the stream forever
 * without emitting an error event):
 *
 *   - `refetchOnWindowFocus` — when the user comes back to the Canva tab.
 *   - `refetchInterval` (every 5 min, visible-tab-only) — covers active
 *     sessions where the user never leaves the iframe, since focus
 *     events would otherwise never fire.
 */
const STALE_TIME_MS = 30_000;
const SAFETY_POLL_INTERVAL_MS = 5 * 60_000;

/** The prefix of every action's credit key, to refetch all balances at once. */
export const allCreditsKey = () => ['credits'] as const;

export const creditKey = (action: string) => [...allCreditsKey(), action] as const;

/**
 * The per-brand customer resource is action-independent, so its cache key is a
 * single constant — one entry shared by every `useCustomer()` consumer.
 */
export const customerKey = () => ['customer'] as const;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: STALE_TIME_MS,
      refetchInterval: SAFETY_POLL_INTERVAL_MS,
      refetchIntervalInBackground: false,
      refetchOnWindowFocus: true,
      retry: 1,
    },
  },
});

/**
 * Loads again every query that failed before it had any data. Resetting (not
 * refetching) puts them back in their loading state, so the components show
 * their placeholder while the retry runs instead of a failure line that looks
 * unchanged.
 */
export const retryFailedQueries = () =>
  queryClient.resetQueries({
    predicate: (query) => query.state.status === 'error' && query.state.data === undefined,
  });
