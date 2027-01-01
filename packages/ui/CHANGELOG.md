# @canup/ui

## 0.3.3

Released with `@canup/cli` 0.3.3. No change to the API.

- The docs in `docs/` have a new prompt to paste into a coding agent: it runs `npx @canup/cli next`, which gives the agent one step at a time.

## 0.3.2

Released with `@canup/cli` 0.3.2. No change to the API.

- The docs in `docs/` answer more of what developers ask: when a fix reaches your users, how to keep a feature for paying teams and let Canva's reviewer try it, how to deploy from GitHub Actions, and how to stop using CanUp. The prompt to paste into a coding agent asks it for its plan first.

## 0.3.1

Released with `@canup/cli` 0.3.1. No change to the API.

- The docs of canup.link come in the package, as Markdown, in `docs/`: start from `docs/llms.txt`. They describe the version installed, so a coding agent reads the right ones without going online. They are not part of the code: nothing from `docs/` reaches your app's bundle.

## 0.3.0

Released with `@canup/cli` 0.3.0. The hooks now say what they return in plain names, and a button of your own can open billing.

- `useSubscription()` replaces `useCustomer()`. It returns `status` (was `subscriptionStatus`), `endsAt` (was `cancelAt`), `trialEndsAt` (was `trialEnd`), `planName`, `graceEndsAt`, `billingEmail` and `appName`.
- `useSubscription()` returns `hasPaidPlan`, true while the user's team has the paid plan: active, on a trial, or past due before `graceEndsAt`. Read it to decide what the user gets. When a failed payment's grace ends, `status` turns `unpaid`, as `<SubscriptionStatus>` already showed, even while the app is open; before, it stayed `past_due`, so a feature unlocked by `status` stayed free. The subscription and the credits load again 10 seconds later, a margin for a device clock ahead of CanUp's, so `<ActionButton>`, `<ActionCredits>` and `useCredits()` show the free plan's.
- `<ActionButton>`'s `onResult` is now `onSuccess`: it runs once a click has worked, whether the action returns something or, track only, nothing, as `onSuccess` does in TanStack Query.
- `refresh()` is now `refetch()`, on `useCredits()` and `useSubscription()`: it loads the data again, while "refresh" is what credits do each period. It is the same function on every render, as `run` and `openBilling` are, so it can go in an effect's dependencies; `refresh` was a new function each time.
- `credits.quota` is now `credits.limit`, as the docs say "credit limit".
- `CanupErrorCode` lists the 16 codes an app can get, and `CanupError['code']` offers only those in your editor, with any other string still allowed. Before, it offered 54, most of them for CanUp's dashboard. `BILLING_UNAVAILABLE` is among them.
- When an action's code fails, the error your app gets no longer carries the text of what your code threw, which can hold a secret, such as a URL with an API key in it. Its message is "Your action's code failed. See why: npx @canup/cli actions logs --id <runId>", and for a failure on CanUp's side "CanUp could not finish your action." with the same command. The codes, `SCRIPT_ERROR` and `PLATFORM_ERROR`, are unchanged. The full error, its stack trace and what the code printed stay in the run's logs, and `canup actions test --remote` and `canup actions run` still show them.
- The types' comments are written for you: what each component, hook and field does, with a link to its docs page.
- `openBilling()`, from `useSubscription()`, opens the page that fits the user, as the components' links do: the plans page or checkout without a subscription, the Stripe billing portal for the member of the team who subscribed, and the portal's sign-in page for everyone else. `canOpenBilling` says whether there is a page to open, once the subscription has loaded; when there isn't, `openBilling()` rejects with a `CanupError` with code `BILLING_UNAVAILABLE`.
- `billingOwner`, `billingAvailable` and `portalLoginUrl` are gone: `openBilling()` and `canOpenBilling` do what they were for.
- `useAction()` returns `run` (was `execute`) and `result`, what the latest run returned.
- `useCredits()` returns `credits` (was `data`), whose refresh date is `resetsAt` (was `resetAt`). Its type is `Credits`.
- For an action with no credit limit, `credits.remaining` is `null`, as `limit` is, instead of 0, so a count of credits left or a button turned off at 0 doesn't treat unlimited users as out of credits. It never goes below 0.
- `isCanupError()` is exported, to tell a CanUp error from other errors.
- The `Customer`, `CreditBalance` and `CustomerSubscriptionStatus` types are no longer exported. Use `UseSubscriptionResult`, `Credits` and `UseSubscriptionResult['status']`.
- When your app has used its runs of code for the month, `<ActionButton>` tells users "This app is temporarily unavailable." instead of asking them to try again. The console warning for you is unchanged.
- `useAction()` loads the action's credits as soon as it renders, as `useCredits()` does. The first run starts faster, and Analytics counts the people who open your app even when its first screen has no other CanUp button or hook.
- `<SubscriptionStatus>` names the app with the plan, as Canva's monetization guidelines show for "You're subscribed to App Name Pro": "You're subscribed to Caption Studio Pro." and "You're on Caption Studio Free." instead of "You're subscribed to Pro." and "You're on Free." A plan whose name already holds the app's name as whole words is shown as it is. Inside an alert whose title names the app, the plan line stays "You're on Free."
- Once a failed payment's grace has ended, `<SubscriptionStatus>` says the subscription is on hold, names the plan the user is on meanwhile and says that paying what's overdue brings it back, instead of showing the date that has passed. An unpaid subscription says the same.
- When `onSuccess` throws or its promise rejects, `<ActionButton>` shows its error alert and logs the cause with `console.error`. Before, an async failure showed nothing, although the run's credit was spent, and a thrown error read as a lost connection and reached `onError`, which is now only for failed runs. The button stays busy until an async `onSuccess` has finished, so a second click can't spend a second credit meanwhile, and `onSettled` waits for it too.
- Requests to CanUp have a time limit, an answer that stops halfway included: 15 seconds, and 45 for a run, whose code CanUp ends at 35. Past it they fail with `TRANSPORT_ERROR`. A run that times out this way may still have used its credit.
- A request that CanUp refuses because Canva's user token expired is sent once more with a fresh token. The live updates reopen with a fresh token too, after a minute, instead of stopping until the app reloads.
- An answer that isn't CanUp's, such as a proxy's error page, fails with `TRANSPORT_ERROR` and its `httpStatus`.
- Requests go out, and reload when the app's tab gets focus again or the connection comes back, even in an app that uses TanStack Query with its own offline detection.
- `<ActionButton>` says "Couldn't connect. Check your internet connection and try again." only when the browser is offline. When CanUp can't be reached otherwise, as when its server is down, it says "Couldn't reach the server. Try again in a moment."
- `<ActionButton>` runs once on a double click. A callback of yours that throws (`onStart`, `onError`, `onSettled`) is logged and leaves the button working.
- `useAction()`'s `loading` turns true as soon as `run` is called and stays true until every run has finished, so `disabled={loading}` on a button of your own stops a double click from spending two credits.
- An action your app doesn't have, usually a mistyped name, reads "This feature isn't available." instead of asking to try again. The same holds when the action, or the app, is deleted or renamed while the panel is open: at the next refresh the button turns off and the line under it says why, in place of the last balance, even with `showCredits={false}`. When an action's credits can't load, the console says why, once.
- Credits never go back to an older count when answers arrive out of order, and reload after a failed run.
- "Used 1 of 1 credit" is singular where the language makes it so, and numbers follow the user's language, such as "1,000".
- When the credits can't load, the line says "Couldn't load your credits." instead of "Couldn't load billing details."
- A trial that won't turn into a subscription says so, with the date it ends, which is the cancellation date when that comes first. When a failed payment's grace period ends while the app is open, `<SubscriptionStatus>` updates without a reload.
- When a failed payment ended a team's subscription, `<SubscriptionStatus>` says so above the subscribe link.
- A region-tagged language from Canva, such as `ja-JP`, gets its translations; before, only the bare language code did.
- Wording fixes in Arabic, Dutch, French, Italian, Japanese, Polish, Romanian, Spanish, Swedish, Thai and Turkish. In Turkish, the credit line no longer reads the number of credits as a number of days, weeks or months. In Italian and French it reads "3 crediti su 10" and "3 crédits sur 10", and Italian dates read "il giorno 1 gen 2027".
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
