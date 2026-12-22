import { Alert, Rows, Text, TextPlaceholder } from '@canva/app-ui-kit';
import { useCredits } from '../hooks/use-credits.js';
import { useCustomer } from '../internal/customer.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { creditsMessages } from '../internal/i18n/messages.js';
import { formatDate } from '../internal/format.js';
import {
  BuyCreditsLink,
  ManageSubscriptionLink,
  billingRoute,
  holdsSubscription,
  type BillingRoute,
} from '../internal/billing.js';
import { LoadFailure } from '../internal/load-failure.js';
import { useReportOnScreen } from '../internal/on-screen.js';

export interface ActionCreditsProps {
  /** The action whose credit balance to display. */
  action: string;
}

interface ExhaustedCreditsAlertProps {
  appName: string;
  resetsAt: string | null;
  subscribed: boolean;
  route: BillingRoute | null;
}

function ExhaustedCreditsAlert({
  appName,
  resetsAt,
  subscribed,
  route,
}: ExhaustedCreditsAlertProps) {
  const intl = useIntl();
  const resetDate = formatDate(resetsAt, intl.locale);

  // The resolution pathway lives inside the critical alert — Canva's
  // access-limitation guideline asks the alert to provide it. A user holding a
  // subscription resolves it there (change or resume it, or wait for the
  // refresh), so they get the manage CTA whenever it has somewhere to go;
  // "Get more credits" is for an end-user with none, only while billing is
  // available: without it the link dead-ends (see `billingRoute`).
  const resolution = route ? (
    subscribed ? (
      <ManageSubscriptionLink appName={appName} route={route} />
    ) : (
      <BuyCreditsLink appName={appName} route={route} />
    )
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
  const { credits, exhausted, loading: creditsLoading, error: creditsError } = useCredits(action);
  const { customer, loading: customerLoading, error: customerError } = useCustomer();
  const intl = useIntl();

  // A failure replaces the surface only when there's nothing loaded to show; a
  // failed background refresh keeps the last good state. The customer only
  // matters for a credit-metered action.
  if (credits == null && creditsError) return <LoadFailure error={creditsError} />;
  if (credits != null && credits.quota == null) return null;
  if (customer == null && customerError) return <LoadFailure error={customerError} />;

  if (creditsLoading || customerLoading) return <TextPlaceholder size="small" />;

  // No per-action credits to show, or no app name to attribute them to.
  if (credits?.quota == null || customer == null) return null;
  const { appName } = customer;

  if (exhausted) {
    return (
      <ExhaustedCreditsAlert
        appName={appName}
        resetsAt={credits.resetsAt}
        subscribed={holdsSubscription(customer.subscriptionStatus)}
        route={billingRoute(customer)}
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
        used: bold('used', credits.used),
        quota: bold('quota', credits.quota),
        appName,
        interval: credits.interval ?? 'lifetime',
      })}
    </Text>
  );
}
