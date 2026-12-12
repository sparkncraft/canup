# @canup/ui

## 0.2.0

Initial public release.

- `<ActionButton>` runs a deployed action, disables itself when the user is out of credits, and renders the action's credit status below it (`showCredits={false}` for the bare button).
- `<ActionCredits>` shows how many of an action's credits remain and when they refresh, and a critical alert with a call to action when the balance is exhausted: "Buy credits" without a subscription, "Manage subscription" for a subscriber.
- `<SubscriptionStatus>` shows the customer's billing status (subscribed, on trial, payment past due, or not yet subscribed) with the matching manage or subscribe link.
- `useAction`, `useCredits` and `useCustomer` hooks expose the same data for custom UI.
- All components share one live store, updated over a single server-sent-events stream.
- Payment calls to action are hidden on platforms that don't permit external payment flows (e.g. iOS); the status still shows.
- Component copy follows your app's language, in the Canva-supported languages, with English as the fallback.
