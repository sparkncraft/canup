# @canup/ui

## 0.2.0

Initial public release.

- `<ActionButton>` runs a deployed action, disables itself when the user is out of credits, and renders the action's credit status below it (`showCredits={false}` for the bare button).
- `<ActionCredits>` shows how many of an action's credits remain and when they refresh, and a critical alert with a call to action when the balance is exhausted: "Buy credits" without a subscription, once Stripe is connected, and "Manage subscription" for a subscriber.
- `<SubscriptionStatus>` shows the customer's billing status (subscribed, on trial, payment past due, or not yet subscribed) with the matching manage or subscribe link.
- `useAction`, `useCredits` and `useCustomer` hooks expose the same data for custom UI. `useAction<Result>()` types what the action returns.
- All components share one live store, updated over a single server-sent-events stream.
- Where Canva doesn't allow payments (e.g. its iOS app), a line asking the user to open the app in a web browser replaces the payment links; the status still shows.
- Component copy follows your app's language, in the Canva-supported languages, with English as the fallback.
