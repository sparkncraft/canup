import { Alert, Rows, Text, TextPlaceholder } from '@canva/app-ui-kit';
import { useCustomer } from '../hooks/use-customer.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { subscriptionMessages } from '../internal/i18n/messages.js';
import { formatDate } from '../internal/format.js';
import { ManageSubscriptionLink, SubscribeLink, manageRoute } from '../internal/billing.js';
import { LoadFailure } from '../internal/load-failure.js';
import { useIsOnScreen } from '../internal/on-screen.js';

/**
 * Customer-level billing surface — the account-area half of Canva's
 * Monetization Status pattern. Renders the state matching the live subscription:
 *
 *  - `active`    → "subscribed" (naming the plan when known) + a manage CTA
 *                   (+ a cancel-scheduled line)
 *  - `trialing`  → "on a trial" + trial-end date + a manage CTA
 *  - `past_due`  → a critical Alert, the date to update the card by + a
 *                   manage CTA
 *  - `paused`    → a warning Alert naming the plan the user is on meanwhile
 *                   + a manage CTA to resume
 *  - `unpaid`    → the same, for a subscription on hold over an overdue payment
 *  - `none`      → the plan the user is on (the free one) + a subscribe CTA,
 *                   only while billing is available
 *
 * Every plan/manage noun is app-name-attributed. Every CTA is gated on the
 * surface accepting payments; status text is not. The subscribe CTA needs
 * `billingAvailable` (a link would dead-end without a working Stripe
 * connection). The manage CTA stays while there's a subscription: it opens the
 * billing portal for the subscription's owner, and the portal's sign-in page
 * for a teammate or while billing is unavailable (see `manageRoute`). Every
 * state with a subscription names the account it is under, its billing email in
 * full for every member, which that sign-in page asks for. While an
 * out-of-credits alert on screen carries the link to the same page, every state
 * leaves its own out, so the end-user sees one link, where the alert puts it.
 * Waits for the customer resource before rendering, so attribution is never
 * missing; if it fails to load, shows why (the app is gone, or a failure line
 * with a retry) instead of the placeholder.
 */
export function SubscriptionStatus() {
  const {
    appName,
    subscriptionStatus,
    planName,
    cancelAt,
    trialEnd,
    graceEndsAt,
    billingOwner,
    billingEmail,
    billingAvailable,
    portalLoginUrl,
    loading,
    error,
  } = useCustomer();
  const intl = useIntl();
  const creditsAlertHasLink = useIsOnScreen('creditsResolution');

  // A failed background refresh keeps the last good state.
  if (appName == null && error) return <LoadFailure error={error} />;
  if (loading) return <TextPlaceholder size="small" />;

  // No app name to attribute to, or no resolved status — show nothing.
  if (appName == null || subscriptionStatus == null) return null;

  const m = subscriptionMessages;
  const route = manageRoute({ billingOwner, billingAvailable, portalLoginUrl });
  // One link on screen: an out-of-credits alert that carries it wins.
  const manageLink =
    route && !creditsAlertHasLink ? (
      <ManageSubscriptionLink appName={appName} route={route} />
    ) : null;
  const planLine =
    planName != null
      ? intl.formatMessage(m.onPlan, { appName, planName })
      : intl.formatMessage(m.freePlan, { appName });
  const emailLine =
    billingEmail != null ? (
      <Text size="xsmall" tone="tertiary">
        {intl.formatMessage(m.subscribedAs, { email: billingEmail })}
      </Text>
    ) : null;

  switch (subscriptionStatus) {
    case 'active': {
      const cancelDate = formatDate(cancelAt, intl.locale);
      return (
        <Rows spacing="1u" align="center">
          {/* Status lines + management CTA sit tight (0u); the account detail
              line sits 1u below, per Canva's pattern. A scheduled end is part
              of the status, so it reads before the link. */}
          <Rows spacing="0" align="center">
            <Text alignment="center" tone="secondary" size="small">
              {planName != null
                ? intl.formatMessage(m.subscribedToPlan, { appName, planName })
                : intl.formatMessage(m.subscribed, { appName })}
            </Text>
            {cancelDate ? (
              <Text alignment="center" tone="secondary" size="small">
                {intl.formatMessage(m.cancelScheduled, { cancelDate })}
              </Text>
            ) : null}
            {manageLink}
          </Rows>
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
            {trialEndDate ? (
              <Text alignment="center" tone="secondary" size="small">
                {intl.formatMessage(m.trialEnds, { trialEndDate })}
              </Text>
            ) : null}
            {manageLink}
          </Rows>
          {emailLine}
        </Rows>
      );
    }
    case 'past_due': {
      // The manage pathway lives inside the critical alert — Canva's
      // access-limitation guideline asks the alert to provide the resolution.
      // The title names the app, so the message after it doesn't again; the
      // account line follows the link, as a detail.
      const graceEndDate = formatDate(graceEndsAt, intl.locale);
      return (
        <Alert tone="critical" title={intl.formatMessage(m.pastDueTitle, { appName })}>
          <Rows spacing="1u">
            {graceEndDate ? (
              <Text size="small">{intl.formatMessage(m.graceEnds, { graceEndDate })}</Text>
            ) : null}
            {manageLink}
            {emailLine}
          </Rows>
        </Alert>
      );
    }
    case 'paused':
    case 'unpaid': {
      // The paid plan is suspended: the user is on the free plan until they
      // resume the subscription (or pay what is overdue) in the billing portal.
      const title = subscriptionStatus === 'paused' ? m.pausedTitle : m.unpaidTitle;
      return (
        <Alert tone="warn" title={intl.formatMessage(title, { appName })}>
          <Rows spacing="1u">
            <Text size="small">{planLine}</Text>
            {manageLink}
            {emailLine}
          </Rows>
        </Alert>
      );
    }
    case 'none':
      // No subscription that counts. Show the plan the user is on + an upgrade
      // pathway, but only while billing is available.
      if (!billingAvailable) return null;
      return (
        // Status line + subscribe CTA sit tight (0u), per Canva's pattern.
        <Rows spacing="0" align="center">
          <Text alignment="center" tone="secondary" size="small">
            {planLine}
          </Text>
          {creditsAlertHasLink ? null : <SubscribeLink appName={appName} />}
        </Rows>
      );
  }
}
