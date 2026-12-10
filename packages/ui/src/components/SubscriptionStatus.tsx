import { Alert, Rows, Text, TextPlaceholder } from '@canva/app-ui-kit';
import { useCustomer } from '../hooks/use-customer.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { subscriptionMessages } from '../internal/i18n/messages.js';
import { formatDate } from '../internal/format.js';
import { ManageSubscriptionLink, SubscribeLink } from '../internal/billing.js';

/**
 * Customer-level billing surface — the account-area half of Canva's
 * Monetization Status pattern. Renders the state matching the live subscription:
 *
 *  - `active`    → "subscribed" (naming the plan when known) + a manage CTA
 *                   (+ a cancel-scheduled line)
 *  - `trialing`  → "on a trial" + trial-end date + a manage CTA
 *  - `past_due`  → a critical Alert + a manage CTA
 *  - `none`      → "free plan" + a subscribe CTA when Stripe is connected, else nothing
 *
 * Every plan/manage noun is app-name-attributed; every CTA is payments-gated;
 * status text is never gated. Waits for the customer resource before rendering,
 * so attribution is never missing.
 */
export function SubscriptionStatus() {
  const {
    appName,
    subscriptionStatus,
    planName,
    cancelAt,
    trialEnd,
    email,
    billingAvailable,
    loading,
  } = useCustomer();
  const intl = useIntl();

  if (loading) return <TextPlaceholder size="small" />;

  // No app name to attribute to, or no resolved status — show nothing.
  if (appName == null || subscriptionStatus == null) return null;

  const m = subscriptionMessages;
  const emailLine =
    email != null ? (
      <Text size="xsmall" tone="tertiary">
        {intl.formatMessage(m.billingEmail, { email })}
      </Text>
    ) : null;

  switch (subscriptionStatus) {
    case 'active': {
      const cancelDate = formatDate(cancelAt, intl.locale);
      return (
        <Rows spacing="1u" align="center">
          {/* Status line + management CTA sit tight (0u); supplementary
              account/billing detail lines sit 1u below, per Canva's pattern. */}
          <Rows spacing="0" align="center">
            <Text alignment="center" tone="secondary" size="small">
              {planName != null
                ? intl.formatMessage(m.subscribedToPlan, { appName, planName })
                : intl.formatMessage(m.subscribed, { appName })}
            </Text>
            <ManageSubscriptionLink appName={appName} />
          </Rows>
          {cancelDate ? (
            <Text size="xsmall" tone="tertiary">
              {intl.formatMessage(m.cancelScheduled, { cancelDate })}
            </Text>
          ) : null}
          {emailLine}
        </Rows>
      );
    }
    case 'trialing': {
      const trialEndDate = formatDate(trialEnd, intl.locale);
      return (
        <Rows spacing="1u" align="center">
          <Rows spacing="0" align="center">
            <Text alignment="center" tone="secondary" size="small">
              {intl.formatMessage(m.trial, { appName })}
            </Text>
            <ManageSubscriptionLink appName={appName} />
          </Rows>
          {trialEndDate ? (
            <Text size="xsmall" tone="tertiary">
              {intl.formatMessage(m.trialEnds, { trialEndDate })}
            </Text>
          ) : null}
          {emailLine}
        </Rows>
      );
    }
    case 'past_due':
      // The manage pathway lives inside the critical alert — Canva's
      // access-limitation guideline asks the alert to provide the resolution.
      return (
        <Alert tone="critical" title={intl.formatMessage(m.pastDueTitle, { appName })}>
          <ManageSubscriptionLink appName={appName} />
        </Alert>
      );
    case 'none':
      // Never-subscribed (or terminal, which collapses to `none`). Show the free
      // status + an upgrade pathway, but only when the app has Stripe connected.
      if (!billingAvailable) return null;
      return (
        // Status line + subscribe CTA sit tight (0u), per Canva's pattern.
        <Rows spacing="0" align="center">
          <Text alignment="center" tone="secondary" size="small">
            {intl.formatMessage(m.freePlan, { appName })}
          </Text>
          <SubscribeLink appName={appName} />
        </Rows>
      );
  }
}
