import { Alert, Rows, Text, TextPlaceholder } from '@canva/app-ui-kit';
import { useCredits } from '../hooks/use-credits.js';
import { useCustomer } from '../hooks/use-customer.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { creditsMessages } from '../internal/i18n/messages.js';
import { formatDate } from '../internal/format.js';
import {
  BuyCreditsLink,
  ManageSubscriptionLink,
  manageRoute,
  type ManageRoute,
} from '../internal/billing.js';
import { LoadFailure } from '../internal/load-failure.js';
import { useReportOnScreen } from '../internal/on-screen.js';
import type { CustomerSubscriptionStatus } from '@canup/contracts';

export interface ActionCreditsProps {
  /** The action whose credit balance to display. */
  action: string;
}

/**
 * Statuses of a subscription the end-user still holds, and manages in the
 * billing portal rather than buying another: a paid one, or one paused or
 * unpaid that they resume there.
 */
const HELD_STATUSES: ReadonlySet<CustomerSubscriptionStatus> = new Set([
  'active',
  'trialing',
  'past_due',
  'paused',
  'unpaid',
]);

interface ExhaustedCreditsAlertProps {
  appName: string;
  resetAt: string | null;
  holdsSubscription: boolean;
  billingAvailable: boolean;
  manage: ManageRoute | null;
}

function ExhaustedCreditsAlert({
  appName,
  resetAt,
  holdsSubscription,
  billingAvailable,
  manage,
}: ExhaustedCreditsAlertProps) {
  const intl = useIntl();
  const resetDate = formatDate(resetAt, intl.locale);

  // The resolution pathway lives inside the critical alert — Canva's
  // access-limitation guideline asks the alert to provide it. A user holding a
  // subscription resolves it there (change or resume it, or wait for the
  // refresh), so they get the manage CTA whenever it has somewhere to go (see
  // `manageRoute`); "Get more credits" is for an end-user with none, only while
  // billing is available: without it the link dead-ends.
  const resolution = holdsSubscription ? (
    manage ? (
      <ManageSubscriptionLink appName={appName} route={manage} />
    ) : null
  ) : billingAvailable ? (
    <BuyCreditsLink appName={appName} />
  ) : null;
  // While this alert carries the link, `SubscriptionStatus` leaves out its own.
  useReportOnScreen('creditsResolution', resolution != null);

  return (
    <Alert tone="critical" title={intl.formatMessage(creditsMessages.exhaustedTitle, { appName })}>
      <Rows spacing="1u">
        {resetDate ? (
          <Text size="small">
            {intl.formatMessage(creditsMessages.exhaustedRefresh, { resetDate })}
          </Text>
        ) : null}
        {resolution}
      </Rows>
    </Alert>
  );
}

/**
 * Per-action credit status. Shows the live balance for `action`, attributed with
 * the app name. Renders only when the action is credit-metered (`quota != null`).
 * When the balance is exhausted, renders a critical Alert with a payments-gated
 * CTA, per Canva's Monetization Status pattern: "Get more credits" for an end-user
 * without a subscription while the app's billing is available, "Manage
 * subscription" for one who holds one.
 *
 * Waits for the customer resource (which carries `appName`) before rendering, so
 * attribution is never missing. If the balance or the customer fails to load, it
 * shows why (the app is gone, or a failure line with a retry) instead of the
 * placeholder; an action without a credit limit still renders nothing.
 */
export function ActionCredits({ action }: ActionCreditsProps) {
  const { data, exhausted, loading: creditsLoading, error: creditsError } = useCredits(action);
  const {
    appName,
    subscriptionStatus,
    billingOwner,
    billingAvailable,
    portalLoginUrl,
    loading: customerLoading,
    error: customerError,
  } = useCustomer();
  const intl = useIntl();

  // A failure replaces the surface only when there's nothing loaded to show; a
  // failed background refresh keeps the last good state. The customer only
  // matters for a credit-metered action.
  if (data == null && creditsError) return <LoadFailure error={creditsError} />;
  if (data != null && data.quota == null) return null;
  if (appName == null && customerError) return <LoadFailure error={customerError} />;

  if (creditsLoading || customerLoading) return <TextPlaceholder size="small" />;

  // No per-action credits to show, or no app name to attribute them to.
  if (data?.quota == null || appName == null) return null;

  if (exhausted) {
    const holdsSubscription = subscriptionStatus != null && HELD_STATUSES.has(subscriptionStatus);
    return (
      <ExhaustedCreditsAlert
        appName={appName}
        resetAt={data.resetAt}
        holdsSubscription={holdsSubscription}
        billingAvailable={billingAvailable}
        manage={manageRoute({ billingOwner, billingAvailable, portalLoginUrl })}
      />
    );
  }

  // A null interval and `lifetime` both mean "no refresh cadence" — they fall to
  // the message's `other` arm, which omits the cadence word so the absence reads
  // as one-time credits. The count is emphasized in a bold span (Canva's pattern);
  // passing it as a node keeps every locale's count bold without per-locale markup.
  // formatMessage returns the parts as an array, so each node needs its own key.
  const bold = (key: string, value: number) => (
    <Text key={key} variant="bold" tagName="span" size="small">
      {value}
    </Text>
  );
  return (
    <Text alignment="center" tone="secondary" size="small">
      {intl.formatMessage(creditsMessages.used, {
        used: bold('used', data.used),
        quota: bold('quota', data.quota),
        appName,
        interval: data.interval ?? 'lifetime',
      })}
    </Text>
  );
}
