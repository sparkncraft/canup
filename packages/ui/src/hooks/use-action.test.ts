import { describe, expect, test as baseTest, vi } from 'vitest';
import { renderHook, act, waitFor, cleanup, render, fireEvent } from '@testing-library/react';
import { createElement } from 'react';
import { useAction } from './use-action.js';
import { fetchCredits, runAction } from '../internal/api-client.js';
import { queryClient, creditKey } from '../internal/query.js';
import { CanupError } from '@canup/contracts';
import type { CreditBalance } from '@canup/contracts';

vi.mock('../internal/api-client.js', () => ({
  runAction: vi.fn(),
  fetchCredits: vi.fn(),
}));
vi.mock('../internal/jwt-cache.js', () => ({
  getJwt: vi.fn().mockResolvedValue('mock-jwt'),
}));
const mockRunAction = vi.mocked(runAction);
const mockFetchCredits = vi.mocked(fetchCredits);

const setQueryDataSpy = vi.spyOn(queryClient, 'setQueryData');

const BALANCE: CreditBalance = {
  quota: 10,
  used: 1,
  remaining: 9,
  resetAt: null,
  interval: 'monthly',
};

const test = baseTest.extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
  queryClient.clear();
  mockFetchCredits.mockResolvedValue(BALANCE);
  onCleanup(cleanup);
});

describe('useAction', () => {
  test('returns { run, result: undefined, loading: false, error: null } initially', () => {
    const { result } = renderHook(() => useAction('my-action'));

    expect(result.current.result).toBeUndefined();
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
    expect(typeof result.current.run).toBe('function');
  });

  test("loads the action's credits on first render, once for two hooks of the same action", async () => {
    renderHook(() => {
      useAction('my-action');
      useAction('my-action');
    });

    await waitFor(() => {
      expect(queryClient.getQueryData(creditKey('my-action'))).toEqual(BALANCE);
    });
    expect(mockFetchCredits).toHaveBeenCalledExactlyOnceWith('my-action');
    expect(mockRunAction).not.toHaveBeenCalled();
  });

  // An app may list it in a useEffect's dependencies: a new function on every
  // render would run that effect, and load again, in a loop.
  test('run is the same function on every render, before and after a run', async () => {
    mockRunAction.mockResolvedValue({ result: 'ok', credits: BALANCE });
    const { result, rerender } = renderHook(() => useAction('my-action'));
    const first = result.current.run;
    await act(() => result.current.run());
    rerender();
    expect(result.current.run).toBe(first);
  });

  test('sends no request on first render when the balance in the cache is fresh', async () => {
    queryClient.setQueryData(creditKey('my-action'), BALANCE);

    renderHook(() => useAction('my-action'));
    await act(async () => {});

    expect(mockFetchCredits).not.toHaveBeenCalled();
  });

  // A browser handles a second click before timers, so the click handler that
  // starts a run must already disable the button: a developer's own button
  // with disabled={loading} then runs the action, and spends its credit, once.
  test('a button disabled while loading runs once on a double click', async () => {
    mockRunAction.mockReturnValue(new Promise(() => {}));
    function RunButton() {
      const { run, loading } = useAction('my-action');
      return createElement(
        'button',
        { disabled: loading, onClick: () => void run().catch(() => {}) },
        'Run',
      );
    }
    const { getByRole } = render(createElement(RunButton));
    const button = getByRole('button');

    fireEvent.click(button);
    fireEvent.click(button);
    await act(async () => {});

    expect(mockRunAction).toHaveBeenCalledTimes(1);
    expect((button as HTMLButtonElement).disabled).toBe(true);
  });

  test('two runs at once keep loading until both have finished', async () => {
    const finish: ((value: { credits: CreditBalance; result: unknown }) => void)[] = [];
    mockRunAction.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish.push(resolve);
        }),
    );
    const { result } = renderHook(() => useAction('my-action'));

    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => {
      first = result.current.run();
      second = result.current.run();
    });
    await waitFor(() => {
      expect(finish).toHaveLength(2);
    });
    await act(async () => {
      finish[1]!({ credits: BALANCE, result: 'b' });
      await second;
    });
    expect(result.current.loading).toBe(true);

    await act(async () => {
      finish[0]!({ credits: BALANCE, result: 'a' });
      await first;
    });
    expect(result.current.loading).toBe(false);
  });

  test('loading becomes true during execution, false after', async () => {
    let resolveAction!: (value: { credits: CreditBalance; result: unknown }) => void;
    mockRunAction.mockReturnValue(
      new Promise((resolve) => {
        resolveAction = resolve;
      }),
    );

    const { result } = renderHook(() => useAction('my-action'));

    let runPromise: Promise<unknown>;
    act(() => {
      runPromise = result.current.run();
    });

    await waitFor(() => {
      expect(result.current.loading).toBe(true);
    });

    await act(async () => {
      resolveAction({ credits: BALANCE, result: 'done' });
      await runPromise;
    });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
  });

  test('run(params) calls runAction(action, params) and returns the action result', async () => {
    mockRunAction.mockResolvedValue({
      credits: BALANCE,
      result: { imageUrl: 'https://example.com/img.png' },
    });

    const { result } = renderHook(() => useAction('my-action'));

    let actionResult: unknown;
    await act(async () => {
      actionResult = await result.current.run({ prompt: 'hello' });
    });

    expect(mockRunAction).toHaveBeenCalledWith('my-action', { prompt: 'hello' });
    expect(actionResult).toEqual({ imageUrl: 'https://example.com/img.png' });
  });

  test('result is undefined once a later run fails', async () => {
    mockRunAction.mockResolvedValueOnce({ credits: BALANCE, result: { text: 'Hi' } });
    mockRunAction.mockRejectedValueOnce(new CanupError('SCRIPT_ERROR', 'Script error: boom'));

    const { result } = renderHook(() => useAction<{ text: string }>('my-action'));

    await act(async () => {
      await result.current.run();
    });
    await act(async () => {
      await expect(result.current.run()).rejects.toThrow('Script error: boom');
    });

    await waitFor(() => {
      expect(result.current.error?.code).toBe('SCRIPT_ERROR');
    });
    expect(result.current.result).toBeUndefined();
  });

  test('result holds what the latest run returned', async () => {
    mockRunAction.mockResolvedValue({ credits: BALANCE, result: { text: 'Hi' } });

    const { result } = renderHook(() => useAction<{ text: string }>('my-action'));

    await act(async () => {
      await result.current.run();
    });

    await waitFor(() => {
      expect(result.current.result).toEqual({ text: 'Hi' });
    });
  });

  test('on success, the post-run balance is written to the credit cache', async () => {
    mockRunAction.mockResolvedValue({ credits: BALANCE, result: 'ok' });

    const { result } = renderHook(() => useAction('my-action'));

    await act(async () => {
      await result.current.run();
    });

    expect(setQueryDataSpy).toHaveBeenCalledWith(creditKey('my-action'), BALANCE);
  });

  test('a balance load still in flight when a run ends does not overwrite the post-run balance', async () => {
    const AFTER_RUN: CreditBalance = { ...BALANCE, used: 2, remaining: 8 };
    let resolveLoad!: (balance: CreditBalance) => void;
    mockFetchCredits.mockReturnValue(
      new Promise((resolve) => {
        resolveLoad = resolve;
      }),
    );
    mockRunAction.mockResolvedValue({ credits: AFTER_RUN, result: 'ok' });

    const { result } = renderHook(() => useAction('my-action'));
    await act(async () => {
      await result.current.run();
    });
    await act(async () => {
      resolveLoad(BALANCE);
    });

    expect(queryClient.getQueryData(creditKey('my-action'))).toEqual(AFTER_RUN);
  });

  test('on CanupError, error is set to the CanupError instance', async () => {
    const error = new CanupError('ACTION_NOT_FOUND', 'Action not found');
    mockRunAction.mockRejectedValue(error);

    const { result } = renderHook(() => useAction('my-action'));

    await act(async () => {
      try {
        await result.current.run();
      } catch {
        // expected -- mutateAsync re-throws
      }
    });

    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(CanupError);
    });
    expect(result.current.error!.code).toBe('ACTION_NOT_FOUND');
  });

  test('on non-CanupError, error is wrapped in CanupError("TRANSPORT_ERROR")', async () => {
    mockRunAction.mockRejectedValue(new Error('Network timeout'));

    const { result } = renderHook(() => useAction('my-action'));

    await act(async () => {
      try {
        await result.current.run();
      } catch {
        // expected
      }
    });

    await waitFor(() => {
      expect(result.current.error).toBeInstanceOf(CanupError);
    });
    expect(result.current.error!.code).toBe('TRANSPORT_ERROR');
    expect(result.current.error!.message).toBe('Network timeout');
  });

  // A run that timed out still used its credit; a dropped connection may have
  // hidden a run that finished: after any failure the balance is loaded again.
  test.for([
    new CanupError('CREDITS_EXHAUSTED', 'No credits', 402),
    new CanupError('TIMEOUT_ERROR', 'Took too long', 504),
    new CanupError('SCRIPT_ERROR', 'It threw', 500),
    new CanupError('TRANSPORT_ERROR', 'Failed to fetch'),
  ])("a $code failure reloads the action's credits", async (error) => {
    using invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    mockRunAction.mockRejectedValue(error);

    const { result } = renderHook(() => useAction('my-action'));

    await act(async () => {
      await expect(result.current.run()).rejects.toThrow(error.message);
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: creditKey('my-action') });
  });

  test('two runs that finish out of order leave the later balance', async () => {
    const first = Promise.withResolvers<{ credits: CreditBalance; result: unknown }>();
    const second = Promise.withResolvers<{ credits: CreditBalance; result: unknown }>();
    mockRunAction.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const afterFirst = { ...BALANCE, used: 1, remaining: 9 };
    const afterSecond = { ...BALANCE, used: 2, remaining: 8 };

    const { result } = renderHook(() => useAction('my-action'));
    await act(async () => {
      const runs = [result.current.run(), result.current.run()];
      second.resolve({ credits: afterSecond, result: 2 });
      await runs[1];
      first.resolve({ credits: afterFirst, result: 1 });
      await runs[0];
    });

    expect(queryClient.getQueryData(creditKey('my-action'))).toEqual(afterSecond);
  });

  test('run() re-throws the error (mutateAsync behavior)', async () => {
    const error = new CanupError('CREDITS_EXHAUSTED', 'No credits');
    mockRunAction.mockRejectedValue(error);

    const { result } = renderHook(() => useAction('my-action'));

    await act(async () => {
      await expect(result.current.run()).rejects.toThrow('No credits');
    });
  });
});
