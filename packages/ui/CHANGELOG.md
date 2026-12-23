# @canup/ui

## 0.3.0

Released with `@canup/cli` 0.3.0. The hooks now say what they return in plain names, and a button of your own can open billing.

- `useSubscription()` replaces `useCustomer()`. It returns `status` (was `subscriptionStatus`), `endsAt` (was `cancelAt`), `trialEndsAt` (was `trialEnd`), `planName`, `graceEndsAt`, `billingEmail` and `appName`.
- `openBilling()`, from `useSubscription()`, opens the page that fits the user, as the components' links do: the plans page or checkout without a subscription, the Stripe billing portal for the member of the team who subscribed, and the portal's sign-in page for everyone else. `canOpenBilling` says whether there is a page to open, once the subscription has loaded; when there isn't, `openBilling()` rejects with a `CanupError` with code `BILLING_UNAVAILABLE`.
- `billingOwner`, `billingAvailable` and `portalLoginUrl` are gone: `openBilling()` and `canOpenBilling` do what they were for.
- `useAction()` returns `run` (was `execute`) and `result`, what the latest run returned.
- `useCredits()` returns `credits` (was `data`), whose refresh date is `resetsAt` (was `resetAt`). Its type is `Credits`.
- `isCanupError()` is exported, to tell a CanUp error from other errors.
- The `Customer`, `CreditBalance` and `CustomerSubscriptionStatus` types are no longer exported. Use `UseSubscriptionResult`, `Credits` and `UseSubscriptionResult['status']`.
- When your app has used its runs of code for the month, `<ActionButton>` tells users "This app is temporarily unavailable." instead of asking them to try again. The console warning for you is unchanged.
- `useAction()` loads the action's credits as soon as it renders, as `useCredits()` does. The first run starts faster, and Analytics counts the people who open your app even when its first screen has no other CanUp button or hook.
- `<SubscriptionStatus>` names the app with the plan, as Canva's monetization guidelines show for "You're subscribed to App Name Pro": "You're subscribed to Caption Studio Pro." and "You're on Caption Studio Free." instead of "You're subscribed to Pro." and "You're on Free." A plan whose name already holds the app's name as whole words is shown as it is. Inside an alert whose title names the app, the plan line stays "You're on Free."
- Once a failed payment's grace has ended, `<SubscriptionStatus>` says the subscription is on hold, names the plan the user is on meanwhile and says that paying what's overdue brings it back, instead of showing the date that has passed. An unpaid subscription says the same.
- When `onResult` throws or its promise rejects, `<ActionButton>` shows its error alert and logs the cause with `console.error`. Before, an async failure showed nothing, although the run's credit was spent, and a thrown error read as a lost connection and reached `onError`, which is now only for failed runs. The button stays busy until an async `onResult` has finished, so a second click can't spend a second credit meanwhile, and `onSettled` waits for it too.
- A CommonJS build ships next to the ES module one, so test runners that load packages with `require()`, such as Jest in Canva's starter kit, can load `@canup/ui`. The docs show how to give your tests a stand-in for the components.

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
