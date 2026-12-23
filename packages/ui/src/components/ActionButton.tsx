import { type ComponentProps, useCallback, useRef, useState } from 'react';
import { Alert, Box, Button, Rows } from '@canva/app-ui-kit';
import { useAction } from '../hooks/use-action.js';
import { useCredits } from '../hooks/use-credits.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { actionMessages, appMessages } from '../internal/i18n/messages.js';
import { isAppUnavailable } from '../internal/load-failure.js';
import { ActionCredits } from './ActionCredits.js';
import { type CanupError, toCanupError } from '@canup/contracts';

type CanvaButtonProps = ComponentProps<typeof Button>;

/** Preserves discriminated union structure (unlike built-in Omit which collapses unions). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type ActionButtonProps<TResult = unknown> = DistributiveOmit<
  CanvaButtonProps,
  'onClick' | 'loading' | 'pressed'
> & {
  action: string;
  params?: Record<string, unknown>;
  /** Fires synchronously when the user clicks, before the action runs. Useful for starting an external timer or progress UI. */
  onStart?: () => void;
  /**
   * Receives what the action's handler returned, and runs your feature. It can be async: the button stays busy until it
   * ends, and if it throws or rejects, shows the failure alert and logs the cause. Type the result with `<ActionButton<MyResult> …>`; the SDK
   * does not check it at run time.
   */
  onResult?: (result: TResult) => unknown;
  /** Replaces the default inline error alert and its console warning for a failed run. Not called when `onResult` fails. */
  onError?: (error: CanupError) => void;
  /** Fires after the action settles (success or error), once `onResult` has finished. Pair with `onStart` to bracket consumer-side loading state. */
  onSettled?: () => void;
  /** Renders `<ActionCredits action={action}>` directly below the button — the common action-panel layout as one drop-in, and the path that keeps the blocked-credits state compliant (status + a resolution CTA). On by default; pass `showCredits={false}` to render the button alone (the credit status still appears after a run is refused for lack of credits). */
  showCredits?: boolean;
};

/** The request never reached the server: no HTTP status came back. */
function isConnectionFailure(error: CanupError): boolean {
  return error.code === 'TRANSPORT_ERROR' && error.httpStatus === undefined;
}

/**
 * What went wrong on the last click: the run, or the app's own `onResult` after
 * a run that worked.
 */
type Failure = CanupError | typeof ON_RESULT_FAILED;
const ON_RESULT_FAILED = 'onResult';

/** What the end-user reads for a failed click. */
function failureMessage(failure: Failure) {
  // The feature didn't happen, whoever's code failed: the user can only retry.
  if (failure === ON_RESULT_FAILED) return actionMessages.failed;
  if (isAppUnavailable(failure)) return appMessages.unavailable;
  // The app has used its runs of code for the month: a retry gets the same answer.
  if (failure.code === 'APP_MONTHLY_CAP_EXCEEDED') return appMessages.temporarilyUnavailable;
  if (isConnectionFailure(failure)) return actionMessages.offline;
  return actionMessages.failed;
}

function ActionFailedAlert({ failure, onDismiss }: { failure: Failure; onDismiss: () => void }) {
  const intl = useIntl();
  return (
    <Alert tone="critical" onDismiss={onDismiss}>
      {intl.formatMessage(failureMessage(failure))}
    </Alert>
  );
}

/**
 * The default alert tells the end-user to retry and nothing more, so the cause
 * goes to the console for the app's developer. Out of credits is an expected
 * state with its own UI, not a fault.
 */
function warnActionFailed(action: string, error: CanupError): void {
  if (error.code === 'CREDITS_EXHAUSTED') return;
  console.warn(`[canup] action "${action}" failed: ${error.code}: ${error.message}`);
}

export function ActionButton<TResult = unknown>({
  action,
  params,
  onStart,
  onResult,
  onError,
  onSettled,
  showCredits = true,
  disabled,
  children,
  variant,
  ...rest
}: ActionButtonProps<TResult>) {
  const { run, loading } = useAction<TResult>(action);
  const { exhausted } = useCredits(action);
  const [failure, setFailure] = useState<Failure | null>(null);
  // An async `onResult` is part of the click: the button stays busy until the
  // feature is done, so the user sees it working and can't spend a second credit.
  const [resultPending, setResultPending] = useState(false);

  const latest = useRef({ params, onStart, onResult, onError, onSettled });
  latest.current = { params, onStart, onResult, onError, onSettled };

  /** The run, then the app's `onResult`: each failure is reported as its own. */
  const runAndHandle = useCallback(async () => {
    let result: TResult;
    try {
      result = await run(latest.current.params);
    } catch (err) {
      const error = toCanupError(err);
      if (latest.current.onError) {
        latest.current.onError(error);
        return;
      }
      warnActionFailed(action, error);
      setFailure(error);
      return;
    }
    setResultPending(true);
    try {
      await latest.current.onResult?.(result);
    } catch (err) {
      // The run worked and its credit is spent, but the feature didn't happen.
      console.error(`[canup] onResult for action "${action}" failed:`, err);
      setFailure(ON_RESULT_FAILED);
    } finally {
      setResultPending(false);
    }
  }, [action, run]);

  // Sync handler (returns void) so it matches Canva's `Button.onClick` signature.
  // `onStart` fires synchronously; the run settles asynchronously after.
  const handleClick = useCallback(() => {
    setFailure(null);
    latest.current.onStart?.();
    void runAndHandle().finally(() => {
      latest.current.onSettled?.();
    });
  }, [runAndHandle]);

  // Canva's Button uses nested discriminated unions (pressed × size × variant)
  // that TypeScript cannot narrow through a variable (TS #41184). We reassemble
  // the props object and assert the type — inputs are fully checked via DistributiveOmit.
  const buttonProps = {
    ...rest,
    variant,
    onClick: handleClick,
    loading: loading || resultPending,
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- disabled=false should not override exhausted=true
    disabled: disabled || exhausted,
    children,
  } as CanvaButtonProps;

  // Out of credits is not a failure to retry: the credit status says why and
  // offers the resolution, so it shows even when `showCredits` is off.
  const outOfCredits = failure !== ON_RESULT_FAILED && failure?.code === 'CREDITS_EXHAUSTED';
  const failureAlert =
    failure && !outOfCredits ? (
      <ActionFailedAlert
        failure={failure}
        onDismiss={() => {
          setFailure(null);
        }}
      />
    ) : null;

  if (showCredits) {
    return (
      <Rows spacing="1u">
        <Button {...buttonProps} />
        {failureAlert}
        <ActionCredits action={action} />
      </Rows>
    );
  }

  // The button stays the first child whether or not a failure shows below it,
  // so it is never remounted and keeps keyboard focus.
  return (
    <>
      <Button {...buttonProps} />
      {failure ? (
        <Box paddingTop="1u">{outOfCredits ? <ActionCredits action={action} /> : failureAlert}</Box>
      ) : null}
    </>
  );
}
