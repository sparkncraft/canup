import { describe, expect, test as baseTest, vi } from 'vitest';
import React from 'react';
import { screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { Button } from '@canva/app-ui-kit';
import { renderWithCanva } from '#test/setup/ui.js';
import { ActionButton } from './ActionButton.js';
import { useAction } from '../hooks/use-action.js';
import { useCredits } from '../hooks/use-credits.js';
import { CanupError } from '@canup/contracts';

vi.mock('../hooks/use-action.js', () => ({
  useAction: vi.fn(),
}));
vi.mock('../hooks/use-credits.js', () => ({
  useCredits: vi.fn(),
}));
vi.mock('../internal/jwt-cache.js', () => ({
  getJwt: vi.fn().mockResolvedValue('mock-jwt'),
}));
// ActionCredits is unit-tested on its own; here we only assert ActionButton
// renders it when asked, so stub it to a recognizable sentinel.
vi.mock('./ActionCredits.js', () => ({
  ActionCredits: ({ action }: { action: string }) => (
    <div data-testid="action-credits">{action}</div>
  ),
}));
const mockUseAction = vi.mocked(useAction);
const mockUseCredits = vi.mocked(useCredits);

const test = baseTest.extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
  mockUseAction.mockReturnValue({
    run: vi.fn().mockResolvedValue({ result: 'ok', durationMs: 10 }),
    result: undefined,
    loading: false,
    error: null,
  });
  mockUseCredits.mockReturnValue({
    credits: { quota: 100, used: 10, remaining: 90, resetsAt: null, interval: 'monthly' },
    loading: false,
    exhausted: false,
    error: null,
    refresh: vi.fn(),
  });
  onCleanup(cleanup);
});

describe('ActionButton', () => {
  test('renders Canva Button with children text', () => {
    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Generate
      </ActionButton>,
    );

    expect(screen.getByRole('button', { name: 'Generate' })).toBeTruthy();
  });

  test('calls run(params) on click', async () => {
    const mockRun = vi.fn().mockResolvedValue({ result: 'done', durationMs: 42 });
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" params={{ prompt: 'hello' }}>
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledWith({ prompt: 'hello' });
    });
  });

  test('marks button as aria-disabled during loading', () => {
    mockUseAction.mockReturnValue({
      run: vi.fn().mockResolvedValue({ result: 'ok', durationMs: 10 }),
      result: undefined,
      loading: true,
      error: null,
    });

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );

    expect(screen.getByRole('button').getAttribute('aria-disabled')).toBe('true');
  });

  test('marks button as aria-disabled when credits exhausted', () => {
    mockUseCredits.mockReturnValue({
      credits: { quota: 10, used: 10, remaining: 0, resetsAt: null, interval: 'monthly' },
      loading: false,
      exhausted: true,
      error: null,
      refresh: vi.fn(),
    });

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );

    expect(screen.getByRole('button').getAttribute('aria-disabled')).toBe('true');
  });

  test('calls onResult callback with { result, durationMs } on success', async () => {
    const mockResult = { result: { imageUrl: 'https://example.com/img.png' }, durationMs: 150 };
    const mockRun = vi.fn().mockResolvedValue(mockResult);
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });
    const onResult = vi.fn();

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onResult={onResult}>
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(onResult).toHaveBeenCalledWith(mockResult);
    });
  });

  test('calls onError callback with CanupError on failure', async () => {
    const error = new CanupError('CREDITS_EXHAUSTED', 'Credits exhausted');
    const mockRun = vi.fn().mockRejectedValue(error);
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });
    const onError = vi.fn();

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onError={onError}>
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(error);
    });
  });

  test('calls onStart synchronously on click, before run resolves', async () => {
    let resolveExecute: (value: { result: string; durationMs: number }) => void = () => {};
    const mockRun = vi.fn(
      () => new Promise<{ result: string; durationMs: number }>((r) => (resolveExecute = r)),
    );
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });
    const onStart = vi.fn();
    const onResult = vi.fn();

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onStart={onStart} onResult={onResult}>
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    // onStart fires synchronously with the click, before the run promise resolves
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onResult).not.toHaveBeenCalled();

    resolveExecute({ result: 'done', durationMs: 5 });
    await waitFor(() => {
      expect(onResult).toHaveBeenCalledTimes(1);
    });
  });

  test('calls onSettled after onResult on success', async () => {
    const mockResult = { result: 'done', durationMs: 5 };
    const mockRun = vi.fn().mockResolvedValue(mockResult);
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });
    const calls: string[] = [];
    const onResult = vi.fn(() => calls.push('onResult'));
    const onSettled = vi.fn(() => calls.push('onSettled'));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onResult={onResult} onSettled={onSettled}>
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(onSettled).toHaveBeenCalledTimes(1);
    });
    expect(calls).toEqual(['onResult', 'onSettled']);
  });

  test('calls onSettled after onError on failure', async () => {
    const error = new CanupError('CREDITS_EXHAUSTED', 'Credits exhausted');
    const mockRun = vi.fn().mockRejectedValue(error);
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });
    const calls: string[] = [];
    const onError = vi.fn(() => calls.push('onError'));
    const onSettled = vi.fn(() => calls.push('onSettled'));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onError={onError} onSettled={onSettled}>
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(onSettled).toHaveBeenCalledTimes(1);
    });
    expect(calls).toEqual(['onError', 'onSettled']);
  });

  test('renders with variant and stretch props', () => {
    renderWithCanva(
      <ActionButton action="my-action" variant="secondary" stretch>
        Go
      </ActionButton>,
    );

    expect(screen.getByRole('button', { name: 'Go' })).toBeTruthy();
  });

  test('renders ActionCredits below the button when showCredits is set', () => {
    renderWithCanva(
      <ActionButton action="my-action" variant="primary" showCredits>
        Go
      </ActionButton>,
    );

    expect(screen.getByRole('button', { name: 'Go' })).toBeTruthy();
    const credits = screen.getByTestId('action-credits');
    expect(credits.textContent).toBe('my-action');
  });

  test('renders ActionCredits below the button by default (zero-config credit visibility)', () => {
    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );

    expect(screen.getByTestId('action-credits').textContent).toBe('my-action');
  });

  test('does not render ActionCredits when showCredits is false', () => {
    renderWithCanva(
      <ActionButton action="my-action" variant="primary" showCredits={false}>
        Go
      </ActionButton>,
    );

    expect(screen.queryByTestId('action-credits')).toBeNull();
  });
});

describe('ActionButton default failure alert', () => {
  const FAILED = "Couldn't complete that. Please try again.";
  const OFFLINE = "Couldn't connect. Check your internet connection and try again.";

  /** The first run rejects with `error`; later runs succeed. */
  function failWith(error: CanupError) {
    const run = vi.fn().mockRejectedValueOnce(error).mockResolvedValue('ok');
    mockUseAction.mockReturnValue({ run, result: undefined, loading: false, error: null });
    return run;
  }

  test('without onError, a failed run shows the critical alert with the failure sentence', async () => {
    failWith(new CanupError('ACTION_NOT_FOUND', 'Action not found: my-action', 404));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(FAILED);
    expect(screen.queryByText(/Action not found/)).toBeNull();
  });

  test('without onError, the cause goes to the console for the developer', async () => {
    using warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    failWith(new CanupError('ACTION_NOT_FOUND', 'Action not found: my-action', 404));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await screen.findByRole('note');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[canup] action "my-action" failed: ACTION_NOT_FOUND: Action not found: my-action',
    );
  });

  test('a network failure shows the connection sentence', async () => {
    failWith(new CanupError('TRANSPORT_ERROR', 'Failed to fetch'));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(OFFLINE);
  });

  test('an app CanUp no longer knows shows that it is no longer available', async () => {
    failWith(new CanupError('APP_NOT_FOUND', "App 'app-123' not found", 404));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(
      'This app is no longer available.',
    );
  });

  test('an app past its monthly runs of code says it is temporarily unavailable, with no retry hint', async () => {
    failWith(
      new CanupError('APP_MONTHLY_CAP_EXCEEDED', 'This app has reached its monthly run limit', 429),
    );

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    const note = (await screen.findByRole('note')).textContent;
    expect(note).toContain('This app is temporarily unavailable.');
    expect(note).not.toContain('try again');
  });

  test('an unreadable server response shows the failure sentence, not the connection one', async () => {
    failWith(
      new CanupError(
        'TRANSPORT_ERROR',
        'The server returned an unreadable response (HTTP 502).',
        502,
      ),
    );

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(FAILED);
  });

  test('with onError, no alert renders and onError gets the error', async () => {
    const error = new CanupError('ACTION_NOT_FOUND', 'Action not found: my-action', 404);
    failWith(error);
    const onError = vi.fn();

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onError={onError}>
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(onError).toHaveBeenCalledWith(error);
    });
    expect(screen.queryByRole('note')).toBeNull();
  });

  // A track-only action's feature runs in `onResult`, often async: when it
  // fails, the credit is already spent, so the user must see that it didn't work.
  test.for([
    [
      'throws',
      () => {
        throw new Error('canvas refused');
      },
    ],
    ['rejects', () => Promise.reject(new Error('canvas refused'))],
  ] as const)(
    'when onResult %s, the failure sentence shows and the cause goes to the console',
    async ([, onResult]) => {
      using error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const onSettled = vi.fn();

      renderWithCanva(
        <ActionButton
          action="my-action"
          variant="primary"
          onResult={onResult}
          onSettled={onSettled}
        >
          Go
        </ActionButton>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Go' }));

      expect((await screen.findByRole('note')).textContent).toContain(FAILED);
      expect(error).toHaveBeenCalledExactlyOnceWith(
        '[canup] onResult for action "my-action" failed:',
        new Error('canvas refused'),
      );
      expect(onSettled).toHaveBeenCalledTimes(1);
    },
  );

  test('an onResult failure shows the alert even with onError, which is for failed runs', async () => {
    using _error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onError = vi.fn();

    renderWithCanva(
      <ActionButton
        action="my-action"
        variant="primary"
        onResult={() => Promise.reject(new Error('canvas refused'))}
        onError={onError}
      >
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(FAILED);
    expect(onError).not.toHaveBeenCalled();
  });

  test('onSettled waits for an async onResult', async () => {
    const calls: string[] = [];
    const { promise: feature, resolve: finishFeature } = Promise.withResolvers<void>();
    const onSettled = vi.fn(() => calls.push('onSettled'));

    renderWithCanva(
      <ActionButton
        action="my-action"
        variant="primary"
        onResult={async () => {
          await feature;
          calls.push('onResult done');
        }}
        onSettled={onSettled}
      >
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    await new Promise((r) => setTimeout(r, 0));
    expect(onSettled).not.toHaveBeenCalled();

    finishFeature();
    await waitFor(() => {
      expect(onSettled).toHaveBeenCalledTimes(1);
    });
    expect(calls).toEqual(['onResult done', 'onSettled']);
  });

  test('the button stays busy while an async onResult runs', async () => {
    const { promise: feature, resolve: finishFeature } = Promise.withResolvers<void>();
    const onResult = vi.fn(() => feature);

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onResult={onResult}>
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    await waitFor(() => {
      expect(onResult).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByRole('button').getAttribute('aria-disabled')).toBe('true');
    // A second click while the feature runs must not spend a second credit.
    fireEvent.click(screen.getByRole('button'));
    expect(mockUseAction.mock.results[0]?.value.run).toHaveBeenCalledTimes(1);

    finishFeature();
    await waitFor(() => {
      expect(screen.getByRole('button').getAttribute('aria-disabled')).not.toBe('true');
    });
  });

  test('the next click clears the alert', async () => {
    const run = failWith(new CanupError('ACTION_NOT_FOUND', 'Action not found', 404));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    await screen.findByRole('note');

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect(screen.queryByRole('note')).toBeNull();
    await waitFor(() => {
      expect(run).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('note')).toBeNull();
  });

  test('dismiss removes the alert', async () => {
    failWith(new CanupError('ACTION_NOT_FOUND', 'Action not found', 404));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    const alert = await screen.findByRole('note');

    fireEvent.click(within(alert).getByRole('button'));

    expect(screen.queryByRole('note')).toBeNull();
  });

  test('with showCredits off, no alert wrapper renders until a failure', async () => {
    failWith(new CanupError('ACTION_NOT_FOUND', 'Action not found', 404));
    const bare = renderWithCanva(
      <Button variant="primary" onClick={() => {}}>
        Go
      </Button>,
    ).container.innerHTML;
    cleanup();

    const { container } = renderWithCanva(
      <ActionButton action="my-action" variant="primary" showCredits={false}>
        Go
      </ActionButton>,
    );

    expect(container.innerHTML).toBe(bare);

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(FAILED);
  });

  test('with showCredits off, the button keeps its element and focus across a failure and a retry', async () => {
    const run = failWith(new CanupError('ACTION_NOT_FOUND', 'Action not found', 404));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" showCredits={false}>
        Go
      </ActionButton>,
    );
    const button = screen.getByRole('button', { name: 'Go' });
    button.focus();

    fireEvent.click(button);
    await screen.findByRole('note');

    expect(screen.getByRole('button', { name: 'Go' })).toBe(button);
    expect(document.activeElement).toBe(button);

    fireEvent.click(button);
    await waitFor(() => {
      expect(run).toHaveBeenCalledTimes(2);
    });

    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByRole('button', { name: 'Go' })).toBe(button);
    expect(document.activeElement).toBe(button);
  });

  test('CREDITS_EXHAUSTED shows no failure alert and the credit status still renders', async () => {
    failWith(new CanupError('CREDITS_EXHAUSTED', 'Credits exhausted', 402));
    const onSettled = vi.fn();

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onSettled={onSettled}>
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(onSettled).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('note')).toBeNull();
    expect(screen.getByTestId('action-credits').textContent).toBe('my-action');
  });

  test('with showCredits off, CREDITS_EXHAUSTED renders the exhausted-credits alert', async () => {
    failWith(new CanupError('CREDITS_EXHAUSTED', 'Credits exhausted', 402));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" showCredits={false}>
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByTestId('action-credits')).textContent).toBe('my-action');
    expect(screen.queryByRole('note')).toBeNull();
  });
});
