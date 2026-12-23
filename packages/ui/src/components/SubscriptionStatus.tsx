import { Alert, Rows, Text, TextPlaceholder } from '@canva/app-ui-kit';
import { useCustomer } from '../internal/customer.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { subscriptionMessages } from '../internal/i18n/messages.js';
import { formatDate } from '../internal/format.js';
import { ManageSubscriptionLink, SubscribeLink, billingRoute } from '../internal/billing.js';
import { LoadFailure } from '../internal/load-failure.js';
import { useIsOnScreen } from '../internal/on-screen.js';

/**
 * Customer-level billing surface — the account-area half of Canva's
 * Monetization Status pattern. Renders the state matching the live subscription:
 *
 *  - `active`    → "subscribed" (naming the plan when known) + a manage CTA
 *                   (+ a cancel-scheduled line)
 *  - `trialing`  → "on a trial" + trial-end date + a manage CTA
 *  - `past_due`  → while its grace runs, a critical Alert, the date to update
 *                   the card by + a manage CTA; once the grace has ended, the
 *                   same as `unpaid`, which it then is for the user
 *  - `paused`    → a warning Alert naming the plan the user is on meanwhile
 *                   + a manage CTA to resume
 *  - `unpaid`    → the same, for a subscription on hold over an overdue payment,
 *                   + that paying it brings the subscription back
 *  - `none`      → the plan the user is on (the free one) + a subscribe CTA,
 *                   only while the app's Stripe connection works
 *
 * Every plan/manage noun is app-name-attributed. Every CTA is gated on the
 * surface accepting payments; status text is not. The subscribe CTA needs the
 * app's Stripe connection to work (a link would dead-end without it). The
 * manage CTA stays while there's a subscription: it opens the billing portal
 * for the subscription's owner, and the portal's sign-in page for a teammate
 * or while the Stripe connection doesn't work. Every
 * state with a subscription names the account it is under, its billing email in
 * full for every member, which that sign-in page asks for. While an
 * out-of-credits alert on screen carries the link to the same page, every state
 * leaves its own out, so the end-user sees one link, where the alert puts it.
 * Waits for the customer resource before rendering, so attribution is never
 * missing; if it fails to load, shows why (the app is gone, or a failure line
 * with a retry) instead of the placeholder.
 */
export function SubscriptionStatus() {
  const { customer, loading, error } = useCustomer();
  const intl = useIntl();
  const creditsAlertHasLink = useIsOnScreen('creditsResolution');

  // A failed background refresh keeps the last good state.
  if (customer == null && error) return <LoadFailure error={error} />;
  if (loading) return <TextPlaceholder size="small" />;

  // Nothing loaded to attribute to — show nothing.
  if (customer == null) return null;
  const { appName, subscriptionStatus, planName, cancelAt, trialEnd, graceEndsAt, billingEmail } =
    customer;

  const m = subscriptionMessages;
  // Once a past-due subscription's grace has ended the user is on the free
  // plan until the payment succeeds: on hold, as an unpaid one.
  const status =
    subscriptionStatus === 'past_due' && !graceRuns(graceEndsAt) ? 'unpaid' : subscriptionStatus;
  const route = billingRoute(customer);
  // One link on screen: an out-of-credits alert that carries it wins.
  const manageLink =
    route && !creditsAlertHasLink ? (
      <ManageSubscriptionLink appName={appName} route={route} />
    ) : null;
  // A status line names the app with the plan, as Canva's guidelines show,
  // unless the plan's name already does. Inside an alert whose title names the
  // app, the plan stands alone.
  const appPlanName =
    planName == null || namesApp(planName, appName) ? planName : `${appName} ${planName}`;
  const onPlanLine = (name: string | null) =>
    name != null
      ? intl.formatMessage(m.onPlan, { appName, planName: name })
      : intl.formatMessage(m.freePlan, { appName });
  const emailLine =
    billingEmail != null ? (
      <Text size="xsmall" tone="tertiary">
        {intl.formatMessage(m.subscribedAs, { email: billingEmail })}
      </Text>
    ) : null;

  switch (status) {
    case 'active': {
      const cancelDate = formatDate(cancelAt, intl.locale);
      return (
        <Rows spacing="1u" align="center">
          {/* Status lines + management CTA sit tight (0u); the account detail
              line sits 1u below, per Canva's pattern. A scheduled end is part
              of the status, so it reads before the link. */}
          <Rows spacing="0" align="center">
            <Text alignment="center" tone="secondary" size="small">
              {appPlanName != null
                ? intl.formatMessage(m.subscribedToPlan, { appName, planName: appPlanName })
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
      // Paying what is overdue always brings the plan back, as Stripe makes the
      // subscription active again; whether paying resumes a paused one depends
      // on the app's Stripe settings, so only an unpaid one says how.
      const unpaid = status === 'unpaid';
      return (
        <Alert
          tone="warn"
          title={intl.formatMessage(unpaid ? m.unpaidTitle : m.pausedTitle, { appName })}
        >
          <Rows spacing="1u">
            {/* The plan meanwhile and the way back read as one status. */}
            <Rows spacing="0">
              <Text size="small">{onPlanLine(planName)}</Text>
              {unpaid ? <Text size="small">{intl.formatMessage(m.restore)}</Text> : null}
            </Rows>
            {manageLink}
            {emailLine}
          </Rows>
        </Alert>
      );
    }
    case 'none':
      // No subscription that counts. Show the plan the user is on + an upgrade
      // pathway, but only while billing is available.
      if (!route) return null;
      return (
        // Status line + subscribe CTA sit tight (0u), per Canva's pattern.
        <Rows spacing="0" align="center">
          <Text alignment="center" tone="secondary" size="small">
            {onPlanLine(appPlanName)}
          </Text>
          {creditsAlertHasLink ? null : <SubscribeLink appName={appName} route={route} />}
        </Rows>
      );
  }
}

/**
 * True while a past-due subscription's grace runs, so the user keeps the paid
 * plan. Without a grace end there is none: the plan is already gone.
 */
function graceRuns(graceEndsAt: string | null): boolean {
  return graceEndsAt != null && Date.now() < Date.parse(graceEndsAt);
}

/**
 * True when the plan's name already contains the app's as whole words, ignoring
 * case ("Pet Portrait Lab Pro" for "Pet Portrait Lab"), so it isn't said twice.
 * A word that only starts the same ("Label" for "Lab") doesn't count.
 */
function namesApp(planName: string, appName: string): boolean {
  const app = appName.normalize('NFC').trim();
  if (app === '') return true;
  const escaped = app.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // A letter, a combining mark or a digit next to it would make it part of a longer word.
  const edge = '[^\\p{L}\\p{M}\\p{N}]';
  return new RegExp(`(^|${edge})${escaped}($|${edge})`, 'iu').test(planName.normalize('NFC'));
}
