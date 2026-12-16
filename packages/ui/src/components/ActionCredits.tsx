import { Alert, Rows, Text, TextPlaceholder } from '@canva/app-ui-kit';
import { useCredits } from '../hooks/use-credits.js';
import { useCustomer } from '../hooks/use-customer.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { creditsMessages } from '../internal/i18n/messages.js';
import { formatDate } from '../internal/format.js';
import { BuyCreditsLink, ManageSubscriptionLink } from '../internal/billing.js';
import type { SubscriptionStatus } from '@canup/contracts';

export interface ActionCreditsProps {
  /** The action whose credit balance to display. */
  action: string;
}

/** Statuses that hold a subscription the end-user can manage in the billing portal. */
const SUBSCRIBED_STATUSES: ReadonlySet<SubscriptionStatus> = new Set([
  'active',
  'trialing',
  'past_due',
]);

interface ExhaustedCreditsAlertProps {
  appName: string;
  resetAt: string | null;
  subscribed: boolean;
  billingAvailable: boolean;
}

function ExhaustedCreditsAlert({
  appName,
  resetAt,
  subscribed,
  billingAvailable,
}: ExhaustedCreditsAlertProps) {
  const intl = useIntl();
  const resetDate = formatDate(resetAt, intl.locale);

  // The resolution pathway lives inside the critical alert — Canva's
  // access-limitation guideline asks the alert to provide it. A subscriber's
  // resolution is their existing plan (change it, or wait for the refresh), so
  // they get the manage CTA; "Buy credits" is for an end-user with no plan yet,
  // and only once the app has Stripe connected: before that its link dead-ends.
  return (
    <Alert tone="critical" title={intl.formatMessage(creditsMessages.exhaustedTitle, { appName })}>
      <Rows spacing="1u">
        {resetDate ? (
          <Text size="small">
            {intl.formatMessage(creditsMessages.exhaustedRefresh, { resetDate })}
          </Text>
        ) : null}
        {subscribed ? (
          <ManageSubscriptionLink appName={appName} />
        ) : billingAvailable ? (
          <BuyCreditsLink appName={appName} />
        ) : null}
      </Rows>
    </Alert>
  );
}

/**
 * Per-action credit status. Shows the live balance for `action`, attributed with
 * the app name. Renders only when the action is credit-metered (`quota != null`).
 * When the balance is exhausted, renders a critical Alert with a payments-gated
 * CTA, per Canva's Monetization Status pattern: "Buy credits" for an
 * unsubscribed end-user once the app has Stripe connected, "Manage
 * subscription" for a subscribed one.
 *
 * Waits for the customer resource (which carries `appName`) before rendering, so
 * attribution is never missing; if it can't resolve, the surface is omitted
 * rather than shown unattributed.
 */
export function ActionCredits({ action }: ActionCreditsProps) {
  const { data, exhausted, loading: creditsLoading } = useCredits(action);
  const { appName, subscriptionStatus, billingAvailable, loading: customerLoading } = useCustomer();
  const intl = useIntl();

  if (creditsLoading || customerLoading) return <TextPlaceholder size="small" />;

  // No per-action credits to show, or no app name to attribute them to.
  if (data?.quota == null || appName == null) return null;

  if (exhausted) {
    const subscribed = subscriptionStatus != null && SUBSCRIBED_STATUSES.has(subscriptionStatus);
    return (
      <ExhaustedCreditsAlert
        appName={appName}
        resetAt={data.resetAt}
        subscribed={subscribed}
        billingAvailable={billingAvailable}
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
      {intl.formatMessage(creditsMessages.remaining, {
        remaining: bold('remaining', data.remaining),
        quota: bold('quota', data.quota),
        appName,
        interval: data.interval ?? 'lifetime',
      })}
    </Text>
  );
}
