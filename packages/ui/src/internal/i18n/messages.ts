import { defineMessages } from 'react-intl';

/**
 * Per-action credit status strings (`<ActionCredits>`). Every credit noun is
 * attributed with the app name — Canva requires this to distinguish an app's
 * credits from Canva's own. Components only render these once the customer
 * resource (which carries `appName`) has resolved, so `{appName}` is always set.
 *
 * `used` counts the credits spent so far against the quota ("Used 2 of 10"), and
 * folds the refresh cadence into the noun phrase as an adjective ("monthly
 * credits"). A missing cadence is meaningful: the `other` arm — which covers
 * `lifetime` and any unset interval — drops the word entirely, since credits
 * with no refresh schedule simply read as "credits".
 */
export const creditsMessages = defineMessages({
  used: {
    id: 'canup.credits.used',
    defaultMessage:
      '{count, plural, one {{interval, select, daily {Used {used} of {quota} {appName} daily credit} weekly {Used {used} of {quota} {appName} weekly credit} monthly {Used {used} of {quota} {appName} monthly credit} other {Used {used} of {quota} {appName} credit}}} other {{interval, select, daily {Used {used} of {quota} {appName} daily credits} weekly {Used {used} of {quota} {appName} weekly credits} monthly {Used {used} of {quota} {appName} monthly credits} other {Used {used} of {quota} {appName} credits}}}}',
  },
  exhaustedTitle: {
    id: 'canup.credits.exhaustedTitle',
    defaultMessage: "You're out of {appName} credits.",
  },
  exhaustedRefresh: {
    id: 'canup.credits.exhaustedRefresh',
    defaultMessage: 'Credits refresh {resetDate}.',
  },
  buy: {
    id: 'canup.credits.buy',
    defaultMessage: 'Get more {appName} credits',
  },
});

/** Strings for the payments-gated billing CTAs (`BillingLink`). */
export const billingMessages = defineMessages({
  openFailed: {
    id: 'canup.billing.openFailed',
    defaultMessage: "Couldn't open billing. Please try again.",
  },
  openInBrowser: {
    id: 'canup.billing.openInBrowser',
    defaultMessage: 'Open this app in a web browser to manage your plan.',
  },
});

/**
 * `<ActionButton>`'s default alert for a failed run or a failed `onSuccess`. The end-user sees what
 * failed and what to do next, never the server's message, which is written
 * for the app's developer.
 */
export const actionMessages = defineMessages({
  failed: {
    id: 'canup.action.failed',
    defaultMessage: "Couldn't complete that. Please try again.",
  },
  /** No answer, and the browser says it is offline. */
  offline: {
    id: 'canup.action.offline',
    defaultMessage: "Couldn't connect. Check your internet connection and try again.",
  },
  /** No answer while the browser is online: the server or the network between is down. */
  unreachable: {
    id: 'canup.action.unreachable',
    defaultMessage: "Couldn't reach the server. Try again in a moment.",
  },
  /** The app has no action by this name, usually a mistyped one: retrying can't help. */
  unavailable: {
    id: 'canup.action.unavailable',
    defaultMessage: "This feature isn't available.",
  },
});

/**
 * Shown in place of a component, and by `<ActionButton>` for a failed run,
 * when CanUp no longer knows the app: retrying can't help, so there's no CTA.
 * `temporarilyUnavailable` is `<ActionButton>`'s for an app that has used its
 * runs of code for the month: retrying can't help there either, until the
 * month turns or the developer gets more.
 */
export const appMessages = defineMessages({
  unavailable: {
    id: 'canup.app.unavailable',
    defaultMessage: 'This app is no longer available.',
  },
  temporarilyUnavailable: {
    id: 'canup.app.temporarilyUnavailable',
    defaultMessage: 'This app is temporarily unavailable.',
  },
});

/**
 * The line `<ActionCredits>` and `<SubscriptionStatus>` show when the billing
 * status they need failed to load, with a control to load it again.
 */
export const loadMessages = defineMessages({
  failed: {
    id: 'canup.load.failed',
    defaultMessage: "Couldn't load billing details.",
  },
  creditsFailed: {
    id: 'canup.load.creditsFailed',
    defaultMessage: "Couldn't load your credits.",
  },
  retry: {
    id: 'canup.load.retry',
    defaultMessage: 'Try again',
  },
});

/**
 * Customer-level subscription status strings (`<SubscriptionStatus>`). Same
 * app-name attribution; `{appName}` is always set (the component renders only
 * once the customer has resolved). `subscribedToPlan` and `onPlan` take the
 * plan's name as the component gives it: with the app's name before it on a
 * status line, as Canva's guidelines show ("You're subscribed to App Name
 * Pro"), and alone after an alert title that names the app. `subscribed` and
 * `freePlan` are their fallbacks when the plan name is unknown. `graceEnds`
 * and `restore` name neither: they follow a title that already names the
 * app. `restore` is for a subscription on hold over a payment: paying brings
 * it back.
 */
export const subscriptionMessages = defineMessages({
  subscribed: {
    id: 'canup.subscription.subscribed',
    defaultMessage: "You're subscribed to {appName}.",
  },
  subscribedToPlan: {
    id: 'canup.subscription.subscribedToPlan',
    defaultMessage: "You're subscribed to {planName}.",
  },
  manage: {
    id: 'canup.subscription.manage',
    defaultMessage: 'Manage {appName} subscription',
  },
  cancelScheduled: {
    id: 'canup.subscription.cancelScheduled',
    defaultMessage: 'Subscription ends {cancelDate}.',
  },
  trial: {
    id: 'canup.subscription.trial',
    defaultMessage: "You're on a trial of {appName}.",
  },
  trialEnds: {
    id: 'canup.subscription.trialEnds',
    defaultMessage: 'Trial ends {trialEndDate}.',
  },
  /** Below the trial's end, for a trial cancelled before it converts. */
  trialWontConvert: {
    id: 'canup.subscription.trialWontConvert',
    defaultMessage: "Your subscription won't start after the trial.",
  },
  pastDueTitle: {
    id: 'canup.subscription.pastDueTitle',
    defaultMessage: "There's a problem with your {appName} payment.",
  },
  graceEnds: {
    id: 'canup.subscription.graceEnds',
    defaultMessage: 'Update your card by {graceEndDate} to keep your subscription.',
  },
  freePlan: {
    id: 'canup.subscription.freePlan',
    defaultMessage: "You're on the {appName} free plan.",
  },
  onPlan: {
    id: 'canup.subscription.onPlan',
    defaultMessage: "You're on {planName}.",
  },
  pausedTitle: {
    id: 'canup.subscription.pausedTitle',
    defaultMessage: 'Your {appName} subscription is paused.',
  },
  unpaidTitle: {
    id: 'canup.subscription.unpaidTitle',
    defaultMessage: 'Your {appName} subscription is on hold because a payment is overdue.',
  },
  restore: {
    id: 'canup.subscription.restore',
    defaultMessage: "Pay what's overdue to get your subscription back.",
  },
  /** Above the plan the user is on, after Stripe ended the subscription over a failed payment. */
  endedAfterFailedPayment: {
    id: 'canup.subscription.endedAfterFailedPayment',
    defaultMessage: "Your {appName} subscription ended because a payment didn't go through.",
  },
  subscribe: {
    id: 'canup.subscription.subscribe',
    defaultMessage: 'Subscribe to {appName}',
  },
  subscribedAs: {
    id: 'canup.subscription.subscribedAs',
    defaultMessage: 'Subscribed as {email}.',
  },
});
