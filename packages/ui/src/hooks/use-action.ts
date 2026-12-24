import { useCallback, useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { queryClient, creditKey } from '../internal/query.js';
import { fetchCredits, runAction } from '../internal/api-client.js';
import { toCanupError } from '@canup/contracts';
import type { CanupError } from '../errors.js';
import type { RunResult } from '@canup/contracts';

export interface UseActionResult<TResult = unknown> {
  /**
   * Runs the action with these params and resolves with what it returned.
   * Rejects with a `CanupError`. Each call is a run of its own and spends a
   * credit: disable the button that calls it while `loading` is true.
   */
  run: (params?: Record<string, unknown>) => Promise<TResult>;
  /** What the latest run returned: `undefined` before the first, while one runs, and when it failed. */
  result: TResult | undefined;
  /**
   * True while any run started here is in flight. It turns true within the
   * call to `run`, so a button with `disabled={loading}` is disabled before a
   * second click of a double click reaches it.
   */
  loading: boolean;
  /** Why the latest run failed; `null` before the first, while one runs, and when it worked. */
  error: CanupError | null;
}

/**
 * Per action, the latest run started and the latest whose balance reached the
 * cache: a run's balance is written only when no later run's already was, so
 * two runs that finish out of order leave the newer balance.
 */
const runsStarted = new Map<string, number>();
const runsWritten = new Map<string, number>();

/**
 * Runs an action from a button or flow of your own, and follows the latest
 * run. `TResult` names what the action's code returns; it isn't checked when
 * the action runs. https://canup.link/docs/reference/hooks
 */
export function useAction<TResult = unknown>(action: string): UseActionResult<TResult> {
  const {
    mutateAsync,
    data,
    error: mutationError,
  } = useMutation(
    {
      mutationFn: async (
        params?: Record<string, unknown>,
      ): Promise<RunResult & { seq: number }> => {
        const seq = (runsStarted.get(action) ?? 0) + 1;
        runsStarted.set(action, seq);
        return { ...(await runAction(action, params)), seq };
      },
      // The run response carries the caller's post-run balance — push it into
      // the cache so this action's credit balance reflects the spend
      // immediately, without waiting on the SSE echo. A balance load still in
      // flight started before the run, so it is cancelled rather than let
      // overwrite the newer balance when it lands.
      onSuccess: (run) => {
        if (run.seq < (runsWritten.get(action) ?? 0)) return;
        runsWritten.set(action, run.seq);
        void queryClient.cancelQueries({ queryKey: creditKey(action) });
        queryClient.setQueryData(creditKey(action), run.credits);
      },
      // After a failed run the cached balance can be stale: a run refused for
      // lack of credits, one that timed out (it still used its credit), or one
      // whose connection dropped while it finished on the server. Load it again.
      onError: () => {
        void queryClient.invalidateQueries({ queryKey: creditKey(action) });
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

  // Runs in flight, counted here rather than read from the mutation: the
  // count changes inside the click handler that calls `run`, so React commits
  // `loading` before the browser handles another click, and it stays true
  // until every run has settled, not only the latest.
  const [running, setRunning] = useState(0);

  // Hand the consumer just the action's return value; credits reach the UI
  // through the cache (read them with `useCredits`), not this return.
  const run = useCallback(
    async (params?: Record<string, unknown>) => {
      setRunning((count) => count + 1);
      try {
        return (await mutateAsync(params)).result as TResult;
      } finally {
        setRunning((count) => count - 1);
      }
    },
    [mutateAsync],
  );

  const error = mutationError ? toCanupError(mutationError) : null;

  return { run, result: data?.result as TResult | undefined, loading: running > 0, error };
}
