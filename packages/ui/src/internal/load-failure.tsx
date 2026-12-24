import { Button, Rows, Text } from '@canva/app-ui-kit';
import type { CanupError } from '../errors.js';
import { useIntl } from './i18n/use-intl.js';
import { actionMessages, appMessages, loadMessages } from './i18n/messages.js';
import { retryFailedQueries } from './query.js';
import { useReportOnScreen } from './on-screen.js';

/** CanUp no longer knows the app (deleted, or a stale app ID): retrying can't help. */
export function isAppUnavailable(error: CanupError): boolean {
  return error.code === 'APP_NOT_FOUND';
}

/**
 * The app has no action by this name: CanUp doesn't know it, or it isn't a
 * valid name at all. Usually a typo in the app's code, so retrying can't help.
 */
export function isActionMissing(error: CanupError): boolean {
  return error.code === 'ACTION_NOT_FOUND' || error.code === 'VALIDATION_ERROR';
}

/**
 * A failure no retry can mend: the app or the action is gone, such as one
 * deleted or renamed while the panel is open. It replaces what was loaded
 * before, which would mislead, while any other failure keeps it.
 */
export function isLasting(error: CanupError | null | undefined): error is CanupError {
  return error != null && (isAppUnavailable(error) || isActionMissing(error));
}

/**
 * What a monetization component shows when the status it needs failed to load:
 * that the app or the action is gone, or a short failure line with a control that loads every
 * failed status again. Placeholders return while the retry runs. When several
 * components fail at once, only the first shows its line: they share the cause,
 * and one retry covers them all.
 */
export function LoadFailure({
  subject,
  error,
}: {
  /** What failed to load, named in the failure line. */
  subject: 'credits' | 'billing';
  error: CanupError;
}) {
  const intl = useIntl();
  const isFirst = useReportOnScreen('loadFailure');

  if (!isFirst) return null;

  if (isAppUnavailable(error) || isActionMissing(error)) {
    return (
      <Text alignment="center" tone="secondary" size="small">
        {intl.formatMessage(
          isAppUnavailable(error) ? appMessages.unavailable : actionMessages.unavailable,
        )}
      </Text>
    );
  }

  return (
    <Rows spacing="0" align="center">
      <Text alignment="center" tone="secondary" size="small">
        {intl.formatMessage(
          subject === 'credits' ? loadMessages.creditsFailed : loadMessages.failed,
        )}
      </Text>
      <Button
        variant="tertiary"
        onClick={() => {
          void retryFailedQueries();
        }}
      >
        {intl.formatMessage(loadMessages.retry)}
      </Button>
    </Rows>
  );
}
