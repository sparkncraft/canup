import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryClient, creditKey } from '../internal/query.js';
import { fetchCredits } from '../internal/api-client.js';
import { acquire } from '../internal/realtime.js';
import { type CanupError, toCanupError } from '@canup/contracts';
import type { CreditBalance, CreditInterval } from '@canup/contracts';

/** One action's credits for the current user. */
export interface Credits {
  /** Credits used in the current period. */
  used: number;
  /** Credits the user's plan gives for the period; `null` when the action has no credit limit. */
  quota: number | null;
  /** Credits left in the period. */
  remaining: number;
  /** How often the credits refresh: `daily`, `weekly`, `monthly`, or `lifetime` for never. */
  interval: CreditInterval | null;
  /** When the credits next refresh; `null` when they don't. */
  resetsAt: string | null;
}

export interface UseCreditsResult {
  /** `null` until the balance loads. */
  credits: Credits | null;
  loading: boolean;
  /** True when the action has a credit limit and no credits are left. */
  exhausted: boolean;
  error: CanupError | null;
  refresh: () => void;
}

const toCredits = (balance: CreditBalance): Credits => ({
  used: balance.used,
  quota: balance.quota,
  remaining: balance.remaining,
  interval: balance.interval,
  resetsAt: balance.resetAt,
});

/**
 * Live credit balance for one action.
 *
 *  - Initial paint: one `GET /run/:slug/credits`.
 *  - Live updates: the shared SSE stream writes every `credits` balance into
 *    this same cache key (see `realtime.ts`), so the balance reflects spends and
 *    quota refreshes without a reload. (The subscription lives on
 *    `useSubscription`, not here.)
 *  - Safety nets (in `query.ts`): focus refetch + a 5-min visible-tab poll for
 *    the rare case where SSE dies silently.
 */
export function useCredits(action: string): UseCreditsResult {
  const {
    data,
    isLoading,
    error: queryError,
    refetch,
  } = useQuery({ queryKey: creditKey(action), queryFn: () => fetchCredits(action) }, queryClient);

  // Keep the shared SSE connection open while this counter is mounted; the
  // returned release closes it when the last counter unmounts.
  useEffect(acquire, []);

  // The cache keeps `data` stable until the balance changes, so `credits` keeps
  // its identity between renders too.
  const credits = useMemo(() => (data ? toCredits(data) : null), [data]);
  const error = queryError ? toCanupError(queryError) : null;

  return {
    credits,
    loading: isLoading,
    exhausted: credits != null && credits.quota !== null && credits.remaining <= 0,
    error,
    refresh: () => void refetch(),
  };
}
