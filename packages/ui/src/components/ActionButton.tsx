import { type ComponentProps, useCallback, useRef, useState } from 'react';
import { Alert, Box, Button, Rows } from '@canva/app-ui-kit';
import { useAction } from '../hooks/use-action.js';
import { useCredits } from '../hooks/use-credits.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { actionMessages, appMessages } from '../internal/i18n/messages.js';
import { isAppUnavailable, isLasting } from '../internal/load-failure.js';
import { ActionCredits } from './ActionCredits.js';
import { toCanupError } from '@canup/contracts';
import type { CanupError } from '../errors.js';

type CanvaButtonProps = ComponentProps<typeof Button>;

/** Preserves discriminated union structure (unlike built-in Omit which collapses unions). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type ActionButtonProps<TResult = unknown> = DistributiveOmit<
  CanvaButtonProps,
  'onClick' | 'loading' | 'pressed'
> & {
  /** The action to run, by the name you deployed it with. */
  action: string;
  /** What the action's code gets as `params`. */
  params?: Record<string, unknown>;
  /** Called when the user clicks, before the action runs, such as to start a progress line of your own. */
  onStart?: () => void;
  /**
   * Called once a click has worked, with what the action's code returned (`null` for a track-only action), to run
   * your feature. It can be async: the button stays busy until it ends, and if it throws or rejects, shows the
   * failure alert and logs the cause. Type the result with `<ActionButton<MyResult> …>`; the SDK does not check it
   * at run time.
   */
  onSuccess?: (result: TResult) => unknown;
  /**
   * Called when a run fails, in place of the button's own error alert and console warning: show your
   * own message. Not called when `onSuccess` fails. Out of credits needs none: the credits line says why.
   */
  onError?: (error: CanupError) => void;
  /** Called after every run, whether it worked or failed, once `onSuccess` has finished. */
  onSettled?: () => void;
  /**
   * Shows the action's credits under the button, as `<ActionCredits>` does, with the link to get more when
   * they run out, as Canva's monetization guidelines ask. On by default. With `false`, the line still
   * appears once a run is refused for lack of credits.
   */
  showCredits?: boolean;
};

/** No HTTP answer came back: no connection, a server or CDN that is down, or the time limit. */
function isNoAnswer(error: CanupError): boolean {
  return error.code === 'TRANSPORT_ERROR' && error.httpStatus === undefined;
}

/**
 * What went wrong on the last click: the run, the run while the browser was
 * offline, or the app's own `onSuccess` after a run that worked.
 */
type Failure = CanupError | typeof OFFLINE | typeof ON_SUCCESS_FAILED;
const OFFLINE = 'offline';
const ON_SUCCESS_FAILED = 'onSuccess';

/**
 * The run's failure as the user will read it. A request that got no answer is
 * blamed on the user's connection only when the browser says it is offline:
 * a server or CDN that is down fails the same way in the browser, and then the
 * fault is not theirs. Decided once, when the run fails, so the sentence does
 * not change under the user when the connection comes back.
 */
function failureOf(error: CanupError): Failure {
  return isNoAnswer(error) && !navigator.onLine ? OFFLINE : error;
}

/** What the end-user reads for a failed click. */
function failureMessage(failure: Failure) {
  // The feature didn't happen, whoever's code failed: the user can only retry.
  if (failure === ON_SUCCESS_FAILED) return actionMessages.failed;
  if (failure === OFFLINE) return actionMessages.offline;
  if (isAppUnavailable(failure)) return appMessages.unavailable;
  if (failure.code === 'ACTION_NOT_FOUND') return actionMessages.unavailable;
  // The app has used its runs of code for the month: a retry gets the same answer.
  if (failure.code === 'APP_MONTHLY_CAP_EXCEEDED') return appMessages.temporarilyUnavailable;
  if (isNoAnswer(failure)) return actionMessages.unreachable;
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

/** Runs one of the app's callbacks; a failure goes to the console, so a bug in it never breaks the button. */
function callSafely(name: string, action: string, callback: () => void): boolean {
  try {
    callback();
    return true;
  } catch (err) {
    console.error(`[canup] ${name} for action "${action}" failed:`, err);
    return false;
  }
}

/**
 * A Canva button that runs an action and spends one of the user's credits.
 * It shows the run in progress, turns off when the credits run out, shows the
 * credits under it, and says what went wrong in the user's language.
 * https://canup.link/docs/reference/components
 */
export function ActionButton<TResult = unknown>({
  action,
  params,
  onStart,
  onSuccess,
  onError,
  onSettled,
  showCredits = true,
  disabled,
  children,
  variant,
  ...rest
}: ActionButtonProps<TResult>) {
  const { run, loading } = useAction<TResult>(action);
  const { exhausted, error: creditsError } = useCredits(action);
  // An action the app doesn't have, or an app CanUp no longer knows, can't run:
  // the credit line says so, shown for it even when `showCredits` is off, and
  // an earlier failure's alert gives way to it.
  const gone = isLasting(creditsError);
  const [failure, setFailure] = useState<Failure | null>(null);
  // An async `onSuccess` is part of the click: the button stays busy until the
  // feature is done, so the user sees it working and can't spend a second credit.
  const [resultPending, setResultPending] = useState(false);

  const latest = useRef({ params, onStart, onSuccess, onError, onSettled });
  latest.current = { params, onStart, onSuccess, onError, onSettled };

  /** The run, then the app's `onSuccess`: each failure is reported as its own. */
  const runAndHandle = useCallback(async () => {
    let result: TResult;
    try {
      result = await run(latest.current.params);
    } catch (err) {
      const error = toCanupError(err);
      const { onError } = latest.current;
      // When the app's onError fails, the user still learns the run failed.
      if (
        onError &&
        callSafely('onError', action, () => {
          onError(error);
        })
      ) {
        return;
      }
      warnActionFailed(action, error);
      setFailure(failureOf(error));
      return;
    }
    setResultPending(true);
    try {
      await latest.current.onSuccess?.(result);
    } catch (err) {
      // The run worked and its credit is spent, but the feature didn't happen.
      console.error(`[canup] onSuccess for action "${action}" failed:`, err);
      setFailure(ON_SUCCESS_FAILED);
    } finally {
      setResultPending(false);
    }
  }, [action, run]);

  // Sync handler (returns void) so it matches Canva's `Button.onClick` signature.
  // `onStart` fires synchronously; the run settles asynchronously after.
  // A click while one is in flight is dropped: two clicks can land before the
  // busy state renders, and each would spend a credit.
  const inFlight = useRef(false);
  const handleClick = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    setFailure(null);
    const { onStart } = latest.current;
    if (onStart) callSafely('onStart', action, onStart);
    void runAndHandle().finally(() => {
      inFlight.current = false;
      const { onSettled } = latest.current;
      if (onSettled) callSafely('onSettled', action, onSettled);
    });
  }, [action, runAndHandle]);

  // Canva's Button uses nested discriminated unions (pressed × size × variant)
  // that TypeScript cannot narrow through a variable (TS #41184). We reassemble
  // the props object and assert the type — inputs are fully checked via DistributiveOmit.
  const buttonProps = {
    ...rest,
    variant,
    onClick: handleClick,
    loading: loading || resultPending,
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- disabled=false should not override exhausted=true
    disabled: disabled || exhausted || gone,
    children,
  } as CanvaButtonProps;

  // Out of credits is not a failure to retry: the credit status says why and
  // offers the resolution, so it shows even when `showCredits` is off.
  const outOfCredits = typeof failure !== 'string' && failure?.code === 'CREDITS_EXHAUSTED';
  const failureAlert =
    failure && !outOfCredits && !gone ? (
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

  // Running out of credits and a missing action are said by the credit line,
  // which offers the way out; any other failure by its own alert.
  const below = outOfCredits || gone ? <ActionCredits action={action} /> : failureAlert;

  // The button stays the first child whether or not something shows below it,
  // so it is never remounted and keeps keyboard focus.
  return (
    <>
      <Button {...buttonProps} />
      {below ? <Box paddingTop="1u">{below}</Box> : null}
    </>
  );
}
