# @canup/ui

## 0.2.4

Released with `@canup/cli` 0.2.4. No code changes.

## 0.2.3

Released with `@canup/cli` 0.2.3. No code changes.

## 0.2.2

Released with `@canup/cli` 0.2.2. No code changes.

## 0.2.1

Published from GitHub Actions with npm provenance, so each version can be traced to the commit it was built from. No code changes.

## 0.2.0

Initial public release.

- `<ActionButton>` runs a deployed action, disables itself when the user is out of credits, and renders the action's credit status below it (`showCredits={false}` for the bare button).
- `<ActionCredits>` shows how many of an action's credits remain and when they refresh, and a critical alert with a call to action when the balance is exhausted: "Buy credits" without a subscription, once Stripe is connected, and "Manage subscription" for a subscriber.
- `<SubscriptionStatus>` shows the customer's billing status (subscribed, on trial, payment past due with the date to update the card by, paused, on hold over an unpaid payment, or not yet subscribed) with the matching manage or subscribe link, and the account the subscription is under ("Subscribed as {email}."), shown to every member of the team.
- "Manage subscription" opens the Stripe billing portal for the member of the team who subscribed. For any other member, and for everyone while your app's Stripe key is missing or rejected, it opens the portal's sign-in page, where whoever holds the billing email signs in.
- `useAction`, `useCredits` and `useCustomer` hooks expose the same data for custom UI. `useAction<Result>()` types what the action returns.
- `useCustomer()` returns the subscription status (`active`, `trialing`, `past_due`, `paused`, `unpaid` or `none`, exported as the `CustomerSubscriptionStatus` type); `planName`, the plan the user is on, which is the free plan's name when they have no paid plan; `graceEndsAt`, the date a past-due payment must be fixed by to keep the plan; `billingOwner`, `you` or `teammate`; `billingEmail`, the team's billing email, the same in full for every member; and `portalLoginUrl`, the billing portal's sign-in page.
- Requests to CanUp carry an `X-CanUp-Build` header saying which build of your app sent them: `development` under `canva apps start`, `production` under `canva apps build`. The CanUp dashboard uses it to warn you when your production build takes payments in Stripe test mode.
- All components share one live store, updated over a single server-sent-events stream.
- Where Canva doesn't allow payments (e.g. its iOS app), a line asking the user to open the app in a web browser replaces the payment links; the status still shows.
- Component copy follows your app's language, in the Canva-supported languages, with English as the fallback.
