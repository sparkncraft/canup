import { Button, Rows, Text } from '@canva/app-ui-kit';
import type { CanupError } from '@canup/contracts';
import { useIntl } from './i18n/use-intl.js';
import { appMessages, loadMessages } from './i18n/messages.js';
import { retryFailedQueries } from './query.js';
import { useReportOnScreen } from './on-screen.js';

/** CanUp no longer knows the app (deleted, or a stale app ID): retrying can't help. */
export function isAppUnavailable(error: CanupError): boolean {
  return error.code === 'APP_NOT_FOUND';
}

/**
 * What a monetization component shows when the status it needs failed to load:
 * that the app is gone, or a short failure line with a control that loads every
 * failed status again. Placeholders return while the retry runs. When several
 * components fail at once, only the first shows its line: they share the cause,
 * and one retry covers them all.
 */
export function LoadFailure({ error }: { error: CanupError }) {
  const intl = useIntl();
  const isFirst = useReportOnScreen('loadFailure');

  if (!isFirst) return null;

  if (isAppUnavailable(error)) {
    return (
      <Text alignment="center" tone="secondary" size="small">
        {intl.formatMessage(appMessages.unavailable)}
      </Text>
    );
  }

  return (
    <Rows spacing="0" align="center">
      <Text alignment="center" tone="secondary" size="small">
        {intl.formatMessage(loadMessages.failed)}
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
