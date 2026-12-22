import { useCallback, useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { queryClient, creditKey } from '../internal/query.js';
import { fetchCredits, runAction } from '../internal/api-client.js';
import { type CanupError, isCanupError, toCanupError } from '@canup/contracts';

export interface UseActionResult<TResult = unknown> {
  /** Runs the action with these params and resolves with what it returned. Rejects with a `CanupError`. */
  run: (params?: Record<string, unknown>) => Promise<TResult>;
  /** What the latest run returned: `undefined` before the first, while one runs, and when it failed. */
  result: TResult | undefined;
  loading: boolean;
  error: CanupError | null;
}

/**
 * Run a deployed action and track its result, loading and error state.
 * `TResult` names what the action's handler returns; the SDK does not check it
 * at run time.
 */
export function useAction<TResult = unknown>(action: string): UseActionResult<TResult> {
  const {
    mutateAsync,
    data,
    isPending: loading,
    error: mutationError,
  } = useMutation(
    {
      mutationFn: (params?: Record<string, unknown>) => runAction(action, params),
      // The run response carries the caller's post-run balance — push it into
      // the cache so this action's credit balance reflects the spend
      // immediately, without waiting on the SSE echo. A balance load still in
      // flight started before the run, so it is cancelled rather than let
      // overwrite the newer balance when it lands.
      onSuccess: (run) => {
        void queryClient.cancelQueries({ queryKey: creditKey(action) });
        queryClient.setQueryData(creditKey(action), run.credits);
      },
      // A run refused for lack of credits means the cached balance is stale:
      // refetch it so the credit status shows the exhausted state and its
      // resolution without waiting on the SSE echo.
      onError: (err) => {
        if (isCanupError(err) && err.code === 'CREDITS_EXHAUSTED') {
          void queryClient.invalidateQueries({ queryKey: creditKey(action) });
        }
      },
    },
    queryClient,
  );

  // Load the action's credits, the query `useCredits` reads, as soon as the hook
  // renders: the first run then starts with the Canva token and the balance in
  // hand, and CanUp counts the opening of the app even when nothing else on the
  // screen reads from it. A fresh balance in the cache sends no request.
  useEffect(() => {
    void queryClient.prefetchQuery({
      queryKey: creditKey(action),
      queryFn: () => fetchCredits(action),
    });
  }, [action]);

  // Hand the consumer just the action's return value; credits reach the UI
  // through the cache (read them with `useCredits`), not this return.
  const run = useCallback(
    async (params?: Record<string, unknown>) => (await mutateAsync(params)).result as TResult,
    [mutateAsync],
  );

  const error = mutationError ? toCanupError(mutationError) : null;

  return { run, result: data?.result as TResult | undefined, loading, error };
}
