import { useCallback, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryClient, creditKey } from '../internal/query.js';
import { fetchCredits } from '../internal/api-client.js';
import { acquire } from '../internal/realtime.js';
import { toCanupError } from '@canup/contracts';
import type { CanupError } from '../errors.js';
import type { CreditBalance } from '@canup/contracts';

/** One action's credits for the current user. */
export interface Credits {
  /** Credits used in the current period; always 0 when the action has no credit limit, as those runs aren't counted. */
  used: number;
  /** Credits the user's plan gives for the period; `null` when the action has no credit limit. */
  limit: number | null;
  /** Credits left in the period, never below 0; `null` when the action has no credit limit. */
  remaining: number | null;
  /** How often the credits refresh: `daily`, `weekly`, `monthly`, or `lifetime` for never; `null` when the action has no credit limit. */
  interval: 'daily' | 'weekly' | 'monthly' | 'lifetime' | null;
  /** When the credits next refresh; `null` when they don't. */
  resetsAt: string | null;
}

export interface UseCreditsResult {
  /** `null` until the balance loads. */
  credits: Credits | null;
  /** True until the balance first loads. */
  loading: boolean;
  /** True when the action has a credit limit and no credits are left. */
  exhausted: boolean;
  /** Why the balance couldn't load; `null` once it has. */
  error: CanupError | null;
  /** Loads the balance again. It also updates by itself after every run and when the credits refresh. */
  refetch: () => void;
}

/** Load failures already logged, by action and cause, so each is logged once. */
const reported = new Set<string>();

/** Tells the app's developer why an action's credits didn't load, once per action and cause. */
function reportLoadFailure(action: string, error: CanupError): void {
  const key = `${action}\0${error.code}`;
  if (reported.has(key)) return;
  reported.add(key);
  console.warn(
    `[canup] couldn't load the credits of action "${action}": ${error.code}: ${error.message}`,
  );
}

const toCredits = (balance: CreditBalance): Credits => ({
  used: balance.used,
  limit: balance.quota,
  remaining: balance.quota === null ? null : Math.max(0, balance.remaining),
  interval: balance.interval,
  resetsAt: balance.resetAt,
});

/**
 * One action's credits for the user, live: they update after every run, when
 * they refresh and when the user subscribes. https://canup.link/docs/reference/hooks
 */
export function useCredits(action: string): UseCreditsResult {
  // Live credit balance for one action.
  //
  //  - Initial paint: one `GET /run/:slug/credits`.
  //  - Live updates: the shared SSE stream writes every `credits` balance into
  //    this same cache key (see `realtime.ts`), so the balance reflects spends and
  //    quota refreshes without a reload. (The subscription lives on
  //    `useSubscription`, not here.)
  //  - Safety nets (in `query.ts`): focus refetch + a 5-min visible-tab poll for
  //    the rare case where SSE dies silently.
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
  const error = useMemo(() => (queryError ? toCanupError(queryError) : null), [queryError]);
  useEffect(() => {
    if (error) reportLoadFailure(action, error);
  }, [action, error]);

  // The same function on every render, so an app can list it in an effect's dependencies.
  const refetchBalance = useCallback(() => void refetch(), [refetch]);

  return {
    credits,
    loading: isLoading,
    exhausted: credits?.remaining === 0,
    error,
    refetch: refetchBalance,
  };
}
