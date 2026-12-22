import { describe, expect, test as baseTest, vi } from 'vitest';
import { renderHook, act, waitFor, cleanup } from '@testing-library/react';
import { useAction } from './use-action.js';
import { runAction } from '../internal/api-client.js';
import { queryClient, creditKey } from '../internal/query.js';
import { CanupError } from '@canup/contracts';
import type { CreditBalance } from '@canup/contracts';

vi.mock('../internal/api-client.js', () => ({
  runAction: vi.fn(),
}));
vi.mock('../internal/jwt-cache.js', () => ({
  getJwt: vi.fn().mockResolvedValue('mock-jwt'),
}));
const mockRunAction = vi.mocked(runAction);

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

  test("a CREDITS_EXHAUSTED failure invalidates the action's credits", async () => {
    using invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    mockRunAction.mockRejectedValue(new CanupError('CREDITS_EXHAUSTED', 'No credits'));

    const { result } = renderHook(() => useAction('my-action'));

    await act(async () => {
      await expect(result.current.run()).rejects.toThrow('No credits');
    });

    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: creditKey('my-action') });
  });

  test('any other failure leaves the credit cache alone', async () => {
    using invalidateSpy = vi.spyOn(queryClient, 'invalidateQueries');
    mockRunAction.mockRejectedValue(new CanupError('ACTION_NOT_FOUND', 'Action not found'));

    const { result } = renderHook(() => useAction('my-action'));

    await act(async () => {
      await expect(result.current.run()).rejects.toThrow('Action not found');
    });

    expect(invalidateSpy).not.toHaveBeenCalled();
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
