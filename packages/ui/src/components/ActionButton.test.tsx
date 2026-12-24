import { describe, expect, test as baseTest, vi } from 'vitest';
import React from 'react';
import { screen, fireEvent, waitFor, within, cleanup } from '@testing-library/react';
import { Button } from '@canva/app-ui-kit';
import { renderWithCanva, withCanva } from '#test/setup/ui.js';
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
    credits: { limit: 100, used: 10, remaining: 90, resetsAt: null, interval: 'monthly' },
    loading: false,
    exhausted: false,
    error: null,
    refetch: vi.fn(),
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
      credits: { limit: 10, used: 10, remaining: 0, resetsAt: null, interval: 'monthly' },
      loading: false,
      exhausted: true,
      error: null,
      refetch: vi.fn(),
    });

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );

    expect(screen.getByRole('button').getAttribute('aria-disabled')).toBe('true');
  });

  test('an action the app does not have disables the button', () => {
    mockUseCredits.mockReturnValue({
      credits: null,
      loading: false,
      exhausted: false,
      error: new CanupError('ACTION_NOT_FOUND', "Action 'genrate' not found", 404),
      refetch: vi.fn(),
    });

    renderWithCanva(
      <ActionButton action="genrate" variant="primary">
        Go
      </ActionButton>,
    );

    expect(screen.getByRole('button').getAttribute('aria-disabled')).toBe('true');
  });

  test('an action the app does not have says so below the button even without the credit line', () => {
    mockUseCredits.mockReturnValue({
      credits: null,
      loading: false,
      exhausted: false,
      error: new CanupError('ACTION_NOT_FOUND', "Action 'genrate' not found", 404),
      refetch: vi.fn(),
    });

    renderWithCanva(
      <ActionButton action="genrate" variant="primary" showCredits={false}>
        Go
      </ActionButton>,
    );

    expect(screen.getByRole('button').getAttribute('aria-disabled')).toBe('true');
    expect(screen.getByTestId('action-credits').textContent).toBe('genrate');
  });

  test('calls onSuccess callback with { result, durationMs } on success', async () => {
    const mockResult = { result: { imageUrl: 'https://example.com/img.png' }, durationMs: 150 };
    const mockRun = vi.fn().mockResolvedValue(mockResult);
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });
    const onSuccess = vi.fn();

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onSuccess={onSuccess}>
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledWith(mockResult);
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

  // Two clicks can land before the busy state renders: the second must not
  // spend a second credit.
  test('a double click runs the action once', async () => {
    const pending = Promise.withResolvers<{ result: string; durationMs: number }>();
    const mockRun = vi.fn().mockReturnValue(pending.promise);
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    const button = screen.getByRole('button', { name: 'Go' });
    fireEvent.click(button);
    fireEvent.click(button);
    pending.resolve({ result: 'ok', durationMs: 1 });
    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledOnce();
    });

    fireEvent.click(button);
    await waitFor(() => {
      expect(mockRun).toHaveBeenCalledTimes(2);
    });
  });

  test('calls onStart synchronously on click, before run resolves', async () => {
    let resolveExecute: (value: { result: string; durationMs: number }) => void = () => {};
    const mockRun = vi.fn(
      () => new Promise<{ result: string; durationMs: number }>((r) => (resolveExecute = r)),
    );
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });
    const onStart = vi.fn();
    const onSuccess = vi.fn();

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onStart={onStart} onSuccess={onSuccess}>
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    // onStart fires synchronously with the click, before the run promise resolves
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onSuccess).not.toHaveBeenCalled();

    resolveExecute({ result: 'done', durationMs: 5 });
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });

  test('calls onSettled after onSuccess on success', async () => {
    const mockResult = { result: 'done', durationMs: 5 };
    const mockRun = vi.fn().mockResolvedValue(mockResult);
    mockUseAction.mockReturnValue({ run: mockRun, result: undefined, loading: false, error: null });
    const calls: string[] = [];
    const onSuccess = vi.fn(() => calls.push('onSuccess'));
    const onSettled = vi.fn(() => calls.push('onSettled'));

    renderWithCanva(
      <ActionButton
        action="my-action"
        variant="primary"
        onSuccess={onSuccess}
        onSettled={onSettled}
      >
        Go
      </ActionButton>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await waitFor(() => {
      expect(onSettled).toHaveBeenCalledTimes(1);
    });
    expect(calls).toEqual(['onSuccess', 'onSettled']);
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
  const UNREACHABLE = "Couldn't reach the server. Try again in a moment.";
  /** What the browser reports when a request gets no answer: a refused or cut connection, or the SDK's time limit. */
  const NO_ANSWER = ['Failed to fetch', 'No answer from CanUp within 15 seconds.'];

  /** The first run rejects with `error`; later runs succeed. */
  function failWith(error: CanupError) {
    const run = vi.fn().mockRejectedValueOnce(error).mockResolvedValue('ok');
    mockUseAction.mockReturnValue({ run, result: undefined, loading: false, error: null });
    return run;
  }

  test('without onError, a failed run shows the critical alert with the failure sentence', async () => {
    failWith(new CanupError('SCRIPT_ERROR', 'The action threw: boom', 500));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(FAILED);
    expect(screen.queryByText(/threw/)).toBeNull();
  });

  test('without onError, the cause goes to the console for the developer', async () => {
    using warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    failWith(new CanupError('SCRIPT_ERROR', 'The action threw: boom', 500));

    renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    await screen.findByRole('note');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[canup] action "my-action" failed: SCRIPT_ERROR: The action threw: boom',
    );
  });

  test.for(NO_ANSWER)(
    'no answer while the browser is offline ("%s") points to the internet connection',
    async (message) => {
      using _offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
      failWith(new CanupError('TRANSPORT_ERROR', message));

      renderWithCanva(
        <ActionButton action="my-action" variant="primary">
          Go
        </ActionButton>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Go' }));

      expect((await screen.findByRole('note')).textContent).toContain(OFFLINE);
    },
  );

  // A server or CDN that is down answers with no CORS headers, so the browser
  // reports a bare network failure: the user's connection is not to blame.
  test.for(NO_ANSWER)(
    'no answer while the browser is online ("%s") says the server could not be reached',
    async (message) => {
      using _online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
      failWith(new CanupError('TRANSPORT_ERROR', message));

      renderWithCanva(
        <ActionButton action="my-action" variant="primary">
          Go
        </ActionButton>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Go' }));

      const note = (await screen.findByRole('note')).textContent;
      expect(note).toContain(UNREACHABLE);
      expect(note).not.toContain('internet connection');
    },
  );

  test('the sentence keeps the connection state of the failure when the browser comes back online', async () => {
    using onLine = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    failWith(new CanupError('TRANSPORT_ERROR', 'Failed to fetch'));

    const { rerender } = renderWithCanva(
      <ActionButton action="my-action" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    await screen.findByRole('note');
    onLine.mockReturnValue(true);
    rerender(
      withCanva(
        <ActionButton action="my-action" variant="secondary">
          Go
        </ActionButton>,
      ),
    );

    expect(screen.getByRole('note').textContent).toContain(OFFLINE);
  });

  // Deleted or renamed while the panel is open: an earlier failure's "try
  // again" would mislead, so only the credit line, which says why, stays.
  test.for([
    ['the action', new CanupError('ACTION_NOT_FOUND', "Action 'my-action' not found", 404)],
    ['the app', new CanupError('APP_NOT_FOUND', "App 'app-123' not found", 404)],
  ] as const)(
    '%s gone at a refresh disables the button and drops an earlier failure',
    async ([, gone]) => {
      failWith(new CanupError('TRANSPORT_ERROR', 'Failed to fetch'));
      const { rerender } = renderWithCanva(
        <ActionButton action="my-action" variant="primary" showCredits={false}>
          Go
        </ActionButton>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Go' }));
      await screen.findByRole('note');

      mockUseCredits.mockReturnValue({
        credits: { used: 50, limit: 500, interval: 'month', resetsAt: null } as never,
        loading: false,
        exhausted: false,
        error: gone,
        refetch: vi.fn(),
      });
      rerender(
        withCanva(
          <ActionButton action="my-action" variant="primary" showCredits={false}>
            Go
          </ActionButton>,
        ),
      );

      expect(screen.getByRole('button', { name: 'Go' }).getAttribute('aria-disabled')).toBe('true');
      expect(screen.queryByRole('note')).toBeNull();
      expect(screen.getByTestId('action-credits').textContent).toBe('my-action');
    },
  );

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

  test('a run of an action the app does not have says the feature is unavailable', async () => {
    failWith(new CanupError('ACTION_NOT_FOUND', "Action 'genrate' not found", 404));

    renderWithCanva(
      <ActionButton action="genrate" variant="primary">
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(
      "This feature isn't available.",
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
    const error = new CanupError('SCRIPT_ERROR', 'The action threw: boom', 500);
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

  // A track-only action's feature runs in `onSuccess`, often async: when it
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
    'when onSuccess %s, the failure sentence shows and the cause goes to the console',
    async ([, onSuccess]) => {
      using error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const onSettled = vi.fn();

      renderWithCanva(
        <ActionButton
          action="my-action"
          variant="primary"
          onSuccess={onSuccess}
          onSettled={onSettled}
        >
          Go
        </ActionButton>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Go' }));

      expect((await screen.findByRole('note')).textContent).toContain(FAILED);
      expect(error).toHaveBeenCalledExactlyOnceWith(
        '[canup] onSuccess for action "my-action" failed:',
        new Error('canvas refused'),
      );
      expect(onSettled).toHaveBeenCalledTimes(1);
    },
  );

  // The app's own callbacks can have bugs: each failure goes to the console
  // under its name, and the button keeps working.
  test.for(['onStart', 'onError', 'onSettled'] as const)(
    'an %s that throws is logged, and the next click runs again',
    async (name) => {
      using error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const mockRun = vi
        .fn()
        .mockRejectedValue(new CanupError('SCRIPT_ERROR', 'The action threw', 500));
      mockUseAction.mockReturnValue({
        run: mockRun,
        result: undefined,
        loading: false,
        error: null,
      });
      const throwing = () => {
        throw new Error('app bug');
      };

      renderWithCanva(
        <ActionButton action="my-action" variant="primary" {...{ [name]: throwing }}>
          Go
        </ActionButton>,
      );
      fireEvent.click(screen.getByRole('button', { name: 'Go' }));
      await waitFor(() => {
        expect(error).toHaveBeenCalledWith(
          `[canup] ${name} for action "my-action" failed:`,
          new Error('app bug'),
        );
      });
      fireEvent.click(screen.getByRole('button', { name: 'Go' }));

      await waitFor(() => {
        expect(mockRun).toHaveBeenCalledTimes(2);
      });
    },
  );

  test('an onError that throws leaves the failure sentence for the user', async () => {
    using _error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failWith(new CanupError('SCRIPT_ERROR', 'The action threw', 500));

    renderWithCanva(
      <ActionButton
        action="my-action"
        variant="primary"
        onError={() => {
          throw new Error('app bug');
        }}
      >
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(FAILED);
  });

  test('an onSuccess failure shows the alert even with onError, which is for failed runs', async () => {
    using _error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onError = vi.fn();

    renderWithCanva(
      <ActionButton
        action="my-action"
        variant="primary"
        onSuccess={() => Promise.reject(new Error('canvas refused'))}
        onError={onError}
      >
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));

    expect((await screen.findByRole('note')).textContent).toContain(FAILED);
    expect(onError).not.toHaveBeenCalled();
  });

  test('onSettled waits for an async onSuccess', async () => {
    const calls: string[] = [];
    const { promise: feature, resolve: finishFeature } = Promise.withResolvers<void>();
    const onSettled = vi.fn(() => calls.push('onSettled'));

    renderWithCanva(
      <ActionButton
        action="my-action"
        variant="primary"
        onSuccess={async () => {
          await feature;
          calls.push('onSuccess done');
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
    expect(calls).toEqual(['onSuccess done', 'onSettled']);
  });

  test('the button stays busy while an async onSuccess runs', async () => {
    const { promise: feature, resolve: finishFeature } = Promise.withResolvers<void>();
    const onSuccess = vi.fn(() => feature);

    renderWithCanva(
      <ActionButton action="my-action" variant="primary" onSuccess={onSuccess}>
        Go
      </ActionButton>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Go' }));
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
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
    const run = failWith(new CanupError('SCRIPT_ERROR', 'The action threw', 500));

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
    failWith(new CanupError('SCRIPT_ERROR', 'The action threw', 500));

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
    failWith(new CanupError('SCRIPT_ERROR', 'The action threw', 500));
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
    const run = failWith(new CanupError('SCRIPT_ERROR', 'The action threw', 500));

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
