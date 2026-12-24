import { useCallback, useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryClient, customerKey } from './query.js';
import { fetchCustomer } from './api-client.js';
import { acquire } from './realtime.js';
import { toCanupError } from '@canup/contracts';
import type { CanupError } from '../errors.js';
import type { Customer } from '@canup/contracts';

export interface CustomerState {
  customer: Customer | null;
  loading: boolean;
  error: CanupError | null;
  refetch: () => void;
}

/**
 * The user's billing state as CanUp sends it, live: `useSubscription` and the
 * components read it from here.
 *
 *  - Initial paint: one `GET /customer`, shared by every consumer.
 *  - Live updates: the shared SSE stream writes every `customer` event into
 *    the same cache key (see `realtime.ts`), so a subscription, a cancellation
 *    or a Stripe (dis)connection shows without a reload.
 *  - Safety nets (in `query.ts`): focus refetch + a 5-min visible-tab poll.
 */
export function useCustomer(): CustomerState {
  const {
    data,
    isLoading,
    error: queryError,
    refetch,
  } = useQuery({ queryKey: customerKey(), queryFn: fetchCustomer }, queryClient);

  // Keep the shared SSE connection open while this hook is mounted; the returned
  // release closes it when the last consumer unmounts.
  useEffect(acquire, []);

  const error = queryError ? toCanupError(queryError) : null;

  // The monetization components show the end-user only that the status failed
  // to load, so surface the cause once for the developer to diagnose.
  const errorMessage = error?.message ?? null;
  useEffect(() => {
    if (errorMessage) {
      console.warn(`[canup] couldn't load the subscription: ${errorMessage}`);
    }
  }, [errorMessage]);

  // The same function on every render, so an app can list it in an effect's dependencies.
  const refetchCustomer = useCallback(() => void refetch(), [refetch]);

  return {
    customer: data ?? null,
    loading: isLoading,
    error,
    refetch: refetchCustomer,
  };
}
