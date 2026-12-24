# @canup/ui

React components and hooks for [CanUp](https://canup.link): credits, payments, backend code and analytics for [Canva apps](https://www.canva.dev/).

[![npm](https://img.shields.io/npm/v/@canup/ui)](https://www.npmjs.com/package/@canup/ui)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/sparkncraft/canup/blob/main/LICENSE)

Drop-in components that run your app's actions, show how many credits each user has used and sell plans through your own Stripe account. [`@canup/cli`](https://www.npmjs.com/package/@canup/cli) links your app to CanUp.

## Install

```sh
npm install @canup/ui
```

It uses the React, App UI Kit and `react-intl` that apps made from Canva's starter kit already have, so there is nothing else to install. `npx @canup/cli init` installs it for you.

## Quick start

You need a Canva app made from [Canva's starter kit](https://github.com/canva-sdks/canva-apps-sdk-starter-kit), with its `CANVA_APP_ID` in `.env`, and Node.js 22.13 or later (not 23).

1. Link the app, in its folder. `init` opens your browser to sign in, then takes your app's name from Canva when [Canva's CLI](https://www.canva.dev/docs/apps/canva-cli/) is logged in, or asks for it. Users see that name in credit and subscription messages. It then installs `@canup/ui` with your package manager, and offers to add a short CanUp note to `AGENTS.md` (or `CLAUDE.md`), so coding agents read CanUp's current docs.

   ```sh
   npx @canup/cli init
   ```

2. Create an action. It is track only: your app runs the feature and CanUp counts each use. It starts with 3 free credits for each team, in total.

   ```sh
   npx @canup/cli actions new add-caption
   ```

   You can also create it in the [CanUp dashboard](https://canup.link/apps): your app's **Actions**, **New action**, type **Track only**.

3. Put the components in your app. Each click uses one credit, then `onSuccess` runs your feature.

   ```tsx
   import { ActionButton, SubscriptionStatus } from '@canup/ui';

   function CaptionPanel() {
     return (
       <>
         <ActionButton action="add-caption" onSuccess={() => addCaption()} variant="primary">
           Add caption
         </ActionButton>
         <SubscriptionStatus />
       </>
     );
   }
   ```

4. Connect Stripe in test mode. The command prints two Stripe links: open **Test key**. It creates a secret key with limited access, holding exactly the permissions CanUp needs (older Stripe accounts call it a restricted key). Create the key there and paste it:

   ```sh
   npx @canup/cli stripe connect
   ```

5. In the dashboard's **Plans**, create a `Pro` plan, give `add-caption` 100 credits a month, then add a monthly price.

6. Preview the app in Canva. In Chrome, click **Allow** when it asks to let Canva reach your local network. Use the 3 free credits, then click `Get more <your app> credits` and pay with Stripe's test card `4242 4242 4242 4242`.

The [full quickstart](https://canup.link/docs/quickstart) has every screen and a check after each step. If your app has Jest tests, as Canva's starter kit does, give them CanUp's stand-in from **In tests** in [Components](https://canup.link/docs/reference/components). Before real users pay, follow [Go live](https://canup.link/docs/guides/go-live): your app's icon, Canva's uninstall endpoint, and real payments.

All components share one live store: when a user spends a credit or subscribes, every component on the page updates, with no provider to set up.

## Components

### `<ActionButton>`

Runs an action on click and shows its credits under the button. It disables itself when the user is out of credits.

| Prop                   | Type                      | What it does                                                                                                                                                                                      |
| ---------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `action`               | `string`                  | The action's slug                                                                                                                                                                                 |
| `params`               | `Record<string, unknown>` | What the action's code receives                                                                                                                                                                   |
| `onSuccess`            | `(result) => void`        | Called after a successful run, with what the action's code returned (`null` for a track-only action). It can be async: the button stays busy until it ends, and shows the error alert if it fails |
| `onError`              | `(error) => void`         | Called when a run fails, in place of the short error alert, cleared on the next click, and the console warning. Not called when `onSuccess` fails                                                 |
| `onStart`, `onSettled` | `() => void`              | Called when the user clicks, and when the click is done, once `onSuccess` has finished, whether it worked or not                                                                                  |
| `showCredits`          | `boolean`                 | `false` hides the credits under the button. Default `true`                                                                                                                                        |

It also takes the App UI Kit's `Button` props, such as `variant`, `stretch` and `disabled`, but not `onClick`, `loading` or `pressed`: the button sets those itself.

### `<ActionCredits action>`

How many of one action's credits the user has used, such as "Used 2 of 10 Caption Studio monthly credits", and when they refresh. When they run out, an alert links to "Get more credits", or to "Manage subscription" for a user whose team has a subscription, a paused or unpaid one included. It renders nothing for an action without a credit limit. "Get more credits" appears only while your app's Stripe key works; "Manage subscription" works as in `<SubscriptionStatus>`.

### `<SubscriptionStatus>`

The user's plan: free, on trial, subscribed, paused, or behind on a payment. It names your app with the plan, as Canva's guidelines show ("You're subscribed to Caption Studio Pro."), unless the plan's name already holds the app's; inside an alert whose title names the app, the plan stands alone ("You're on Free."). After a failed payment it shows the date to update the card by; once that date has passed, or when the subscription is unpaid, it says the subscription is on hold, names the plan the user is on meanwhile and says that paying what's overdue brings it back. It shows the link to subscribe or manage, and the account the subscription is under ("Subscribed as {email}."). The subscribe link appears only while your app's Stripe key works; before your app has Stripe connected, a user with no subscription sees nothing.

"Manage subscription" stays while the user's team has a subscription. The member who subscribed goes straight to the Stripe billing portal. Any other member of the team, and everyone while your app's Stripe key is missing or rejected, goes to the portal's sign-in page, where whoever holds the billing email signs in. Every member of the team sees that email in full.

If the credits or the plan can't load, `<ActionCredits>` and `<SubscriptionStatus>` say so with a "Try again" button. If CanUp no longer has your app (for example, it was deleted), they and `<ActionButton>` say "This app is no longer available."

## Hooks

The same live data, for your own UI:

- `useAction(action)` runs an action: `run(params)` resolves with what the action returned, `loading` is true while a run is in flight, and `result` and `error` follow the last run. It loads the action's credits as soon as it renders, so the first run starts faster.
- `useCredits(action)` is one action's credits: `credits` (`used`, `limit`, `remaining`, `interval` and `resetsAt`) and `exhausted`, true when none are left. For an action with no credit limit, `limit` and `remaining` are `null`.
- `useSubscription()` is the user's subscription: `hasPaidPlan`, true while their team has the paid plan, which is what to unlock a feature by; `status`, which turns `unpaid` when a failed payment's grace ends; the plan they are on (`planName`, the free plan's name when they have no paid plan), `endsAt`, `trialEndsAt`, `graceEndsAt` (when a past-due payment's grace ends), `billingEmail` and your app's name (`appName`). `openBilling()` opens the page to subscribe or manage the subscription, for a button of your own; `canOpenBilling` says whether there is one to open.

```tsx
import { useAction, useCredits, useSubscription } from '@canup/ui';

const { run, loading } = useAction<{ text: string }>('generate-text');
const { credits, exhausted } = useCredits('generate-text');
const { canOpenBilling, openBilling } = useSubscription();

const { text } = await run({ prompt: 'Hello' });
```

Each call to `run` runs the action and spends a credit. On a button of your own, set `disabled={loading}`: `loading` turns true as soon as `run` is called, so a double click runs the action once.

The type you give `useAction` names what your action returns. It isn't checked when the action runs.

Both hooks update by themselves; `refetch()` loads them again on demand.

When something fails, you get a `CanupError`, whose `code` says what happened, such as `CREDITS_EXHAUSTED`: the `CanupErrorCode` type lists the codes an app can get. `isCanupError(error)` tells it apart from other errors.

## Canva's monetization review

Canva's [monetization guidelines](https://www.canva.dev/docs/apps/design-guidelines/monetization-status/) ask apps to show the user's credits or plan, give a way to manage it, and name the app next to every credit and plan. Put `<ActionButton>` where the action is and `<SubscriptionStatus>` in your account area, and the components do the rest:

- The app's name comes from CanUp, with nothing to configure.
- Where Canva doesn't allow payments, as in its iOS app, the links to pay are replaced by a line asking the user to open the app in a web browser.
- The text follows the language your user has in Canva, with English as the fallback.
- When a user uninstalls your app, CanUp deletes their personal and payment data, through the app uninstall endpoint you set in [Go live](https://canup.link/docs/guides/go-live).

The [example app](https://github.com/sparkncraft/canup/tree/main/examples/canva-app) is a complete app.

## License

MIT
