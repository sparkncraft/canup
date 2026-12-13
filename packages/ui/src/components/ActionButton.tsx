import { type ComponentProps, useCallback, useRef, useState } from 'react';
import { Alert, Box, Button, Rows } from '@canva/app-ui-kit';
import { useAction } from '../hooks/use-action.js';
import { useCredits } from '../hooks/use-credits.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { actionMessages } from '../internal/i18n/messages.js';
import { ActionCredits } from './ActionCredits.js';
import { type CanupError, toCanupError } from '@canup/contracts';

type CanvaButtonProps = ComponentProps<typeof Button>;

/** Preserves discriminated union structure (unlike built-in Omit which collapses unions). */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type ActionButtonProps = DistributiveOmit<
  CanvaButtonProps,
  'onClick' | 'loading' | 'pressed'
> & {
  action: string;
  params?: Record<string, unknown>;
  /** Fires synchronously when the user clicks, before the action runs. Useful for starting an external timer or progress UI. */
  onStart?: () => void;
  onResult?: (result: unknown) => void;
  /** Replaces the default inline error alert. */
  onError?: (error: CanupError) => void;
  /** Fires after the action settles (success or error). Pair with `onStart` to bracket consumer-side loading state. */
  onSettled?: () => void;
  /** Renders `<ActionCredits action={action}>` directly below the button — the common action-panel layout as one drop-in, and the path that keeps the blocked-credits state compliant (status + a resolution CTA). On by default; pass `showCredits={false}` to render the button alone (the credit status still appears after a run is refused for lack of credits). */
  showCredits?: boolean;
};

/** The request never reached the server: no HTTP status came back. */
function isConnectionFailure(error: CanupError): boolean {
  return error.code === 'TRANSPORT_ERROR' && error.httpStatus === undefined;
}

function ActionFailedAlert({ error, onDismiss }: { error: CanupError; onDismiss: () => void }) {
  const intl = useIntl();
  const message = isConnectionFailure(error) ? actionMessages.offline : actionMessages.failed;
  return (
    <Alert tone="critical" onDismiss={onDismiss}>
      {intl.formatMessage(message)}
    </Alert>
  );
}

export function ActionButton({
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
}: ActionButtonProps) {
  const { execute, loading } = useAction(action);
  const { exhausted } = useCredits(action);
  const [failure, setFailure] = useState<CanupError | null>(null);

  const latest = useRef({ params, onStart, onResult, onError, onSettled });
  latest.current = { params, onStart, onResult, onError, onSettled };

  // Sync handler (returns void) so it matches Canva's `Button.onClick` signature.
  // `onStart` fires synchronously; the run settles asynchronously after.
  const handleClick = useCallback(() => {
    setFailure(null);
    latest.current.onStart?.();
    execute(latest.current.params)
      .then((result) => {
        latest.current.onResult?.(result);
      })
      .catch((err: unknown) => {
        const error = toCanupError(err);
        if (latest.current.onError) latest.current.onError(error);
        else setFailure(error);
      })
      .finally(() => {
        latest.current.onSettled?.();
      });
  }, [execute]);

  // Canva's Button uses nested discriminated unions (pressed × size × variant)
  // that TypeScript cannot narrow through a variable (TS #41184). We reassemble
  // the props object and assert the type — inputs are fully checked via DistributiveOmit.
  const buttonProps = {
    ...rest,
    variant,
    onClick: handleClick,
    loading,
    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing -- disabled=false should not override exhausted=true
    disabled: disabled || exhausted,
    children,
  } as CanvaButtonProps;

  // Out of credits is not a failure to retry: the credit status says why and
  // offers the resolution, so it shows even when `showCredits` is off.
  const outOfCredits = failure?.code === 'CREDITS_EXHAUSTED';
  const failureAlert =
    failure && !outOfCredits ? (
      <ActionFailedAlert
        error={failure}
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
