import { Alert, Rows, Text, TextPlaceholder } from '@canva/app-ui-kit';
import type { Customer } from '@canup/contracts';
import { useCustomer } from '../internal/customer.js';
import { useIntl } from '../internal/i18n/use-intl.js';
import { subscriptionMessages } from '../internal/i18n/messages.js';
import { formatDate } from '../internal/format.js';
import { ManageSubscriptionLink, SubscribeLink, billingRoute } from '../internal/billing.js';
import { LoadFailure, isLasting } from '../internal/load-failure.js';
import { useIsOnScreen } from '../internal/on-screen.js';
import { currentStatus, useGraceEnd } from '../internal/subscription-state.js';

/**
 * The user's plan, for your app's account area: subscribed, on a trial, a
 * failed payment, on hold or on the free plan, with a link to subscribe or to
 * manage the subscription. https://canup.link/docs/reference/components
 */
export function SubscriptionStatus() {
  // Customer-level billing surface — the account-area half of Canva's
  // Monetization Status pattern. Renders the state matching the live subscription:
  //
  //  - `active`    → "subscribed" (naming the plan when known) + a manage CTA
  //                   (+ a cancel-scheduled line)
  //  - `trialing`  → "on a trial" + trial-end date + a manage CTA
  //  - `past_due`  → while its grace runs, a critical Alert, the date to update
  //                   the card by + a manage CTA; once the grace has ended, the
  //                   same as `unpaid`, which it then is for the user
  //  - `paused`    → a warning Alert naming the plan the user is on meanwhile
  //                   + a manage CTA to resume
  //  - `unpaid`    → the same, for a subscription on hold over an overdue payment,
  //                   + that paying it brings the subscription back
  //  - `none`      → the plan the user is on (the free one) + a subscribe CTA,
  //                   only while the app's Stripe connection works
  //
  // Every plan/manage noun is app-name-attributed. Every CTA is gated on the
  // surface accepting payments; status text is not. The subscribe CTA needs the
  // app's Stripe connection to work (a link would dead-end without it). The
  // manage CTA stays while there's a subscription: it opens the billing portal
  // for the subscription's owner, and the portal's sign-in page for anyone else
  // or while the Stripe connection doesn't work. Every
  // state with a subscription names the account it is under, its billing email in
  // full for every member, which that sign-in page asks for. While an
  // out-of-credits alert on screen carries the link to the same page, every state
  // leaves its own out, so the end-user sees one link, where the alert puts it.
  // Waits for the customer resource before rendering, so attribution is never
  // missing; if it fails to load, shows why (the app is gone, or a failure line
  // with a retry) instead of the placeholder.
  const { customer, loading, error } = useCustomer();
  const intl = useIntl();
  const creditsAlertHasLink = useIsOnScreen('creditsResolution');
  useGraceEnd(customer);

  // A failed background refresh keeps the last good state.
  // A lasting failure (the app is gone) replaces the last status too.
  if (error && (customer == null || isLasting(error)))
    return <LoadFailure subject="billing" error={error} />;
  if (loading) return <TextPlaceholder size="small" />;

  // Nothing loaded to attribute to — show nothing.
  if (customer == null) return null;
  const { appName, planName, cancelAt, trialEnd, graceEndsAt, billingEmail } = customer;

  const m = subscriptionMessages;
  const status = currentStatus(customer);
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
      // A cancelled trial ends at its cancellation, which can come first.
      const trialEndDate = formatDate(earlier(trialEnd, cancelAt), intl.locale);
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
            {cancelAt != null ? (
              <Text alignment="center" tone="secondary" size="small">
                {intl.formatMessage(m.trialWontConvert)}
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
    case 'none': {
      // No subscription that counts. Show the plan the user is on + an upgrade
      // pathway, but only while billing is available; a subscription that a
      // failed payment ended is explained either way, as the user had one.
      const endedOverPayment = endedAfterFailedPayment(customer);
      if (!route && !endedOverPayment) return null;
      return (
        // Status lines + subscribe CTA sit tight (0u), per Canva's pattern.
        <Rows spacing="0" align="center">
          {endedOverPayment ? (
            <Text alignment="center" tone="secondary" size="small">
              {intl.formatMessage(m.endedAfterFailedPayment, { appName })}
            </Text>
          ) : null}
          <Text alignment="center" tone="secondary" size="small">
            {onPlanLine(appPlanName)}
          </Text>
          {route && !creditsAlertHasLink ? <SubscribeLink appName={appName} route={route} /> : null}
        </Rows>
      );
    }
  }
}

/**
 * True when Stripe ended the user's last subscription over a failed payment,
 * recently enough that CanUp still says so. A server that doesn't send the
 * field yet means false.
 */
function endedAfterFailedPayment(customer: Customer): boolean {
  return (
    (customer as Customer & { endedAfterFailedPayment?: boolean }).endedAfterFailedPayment === true
  );
}

/** The earlier of two optional ISO timestamps. */
function earlier(a: string | null, b: string | null): string | null {
  if (a == null || b == null) return a ?? b;
  return Date.parse(b) < Date.parse(a) ? b : a;
}

/** A letter, a combining mark or a digit: next to the app's name, it makes a longer word. */
const WORD_CHAR = /[\p{L}\p{M}\p{N}]/u;
/** Scripts written without spaces between words. */
const NO_SPACE_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;

/**
 * True when the plan's name already holds the app's name as a word, in any
 * case ("Pet Portrait Lab Pro" for "Pet Portrait Lab"), so it isn't said twice.
 * A word that only starts the same ("Label" for "Lab") doesn't count, but a
 * capital that starts the next word does ("LabPro"). Japanese, Chinese and Thai
 * write words without spaces, so there the name counts wherever it appears.
 */
function namesApp(planName: string, appName: string): boolean {
  const tidy = (name: string) => name.normalize('NFC').replace(/\s+/gu, ' ').trim();
  const app = tidy(appName);
  if (app === '') return true;
  const plan = tidy(planName);
  const escaped = app.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // By code point, not UTF-16 unit, so characters outside the BMP compare whole.
  const first = (text: string) => [...text].at(0) ?? '';
  const last = (text: string) => [...text].at(-1) ?? '';
  const opensWord = NO_SPACE_SCRIPT.test(first(app));
  const closesWord = NO_SPACE_SCRIPT.test(last(app));
  for (const match of plan.matchAll(new RegExp(escaped, 'giu'))) {
    const before = last(plan.slice(0, match.index));
    const after = first(plan.slice(match.index + match[0].length));
    const startsWord = opensWord || !WORD_CHAR.test(before);
    const endsWord =
      closesWord ||
      !WORD_CHAR.test(after) ||
      (/\p{Ll}/u.test(last(match[0])) && /\p{Lu}/u.test(after));
    if (startsWord && endsWord) return true;
  }
  return false;
}
