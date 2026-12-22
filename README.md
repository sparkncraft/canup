# CanUp

Credits, plans and Stripe subscriptions for [Canva apps](https://www.canva.dev/). CanUp counts what each user spends, sells plans through your own Stripe account, and can run your backend code too.

This repository holds its two npm packages: [`@canup/ui`](./packages/ui), the React components and hooks for your app, and [`@canup/cli`](./packages/cli), the command line tool.

## Quick start

From a Canva app to a first test subscription.

You need a Canva app made from [Canva's starter kit](https://github.com/canva-sdks/canva-apps-sdk-starter-kit), with its `CANVA_APP_ID` in `.env`, and Node.js 22.13 or later (not 23).

1. Link the app, in its folder. `init` opens your browser to sign in and asks you to confirm your app's name, which users see in credit and subscription messages. With [Canva's CLI](https://www.canva.dev/docs/apps/canva-cli/) logged in, it reads the name from Canva. It also offers to add a short CanUp note to `AGENTS.md` (or `CLAUDE.md`), so coding agents read CanUp's current docs.

   ```sh
   npx @canup/cli init
   npm install
   ```

2. Create an action. A track-only action has no code on CanUp: your app runs the feature and CanUp counts each use. It starts with 3 free credits in total.

   ```sh
   npx @canup/cli actions new add-caption --track-only
   ```

   You can also create it in the [CanUp dashboard](https://canup.link/apps): your app's **Actions**, **New action**, type **Track only**.

3. Put the components in your app. Each click uses one credit, then `onResult` runs your feature.

   ```tsx
   import { ActionButton, SubscriptionStatus } from '@canup/ui';

   function CaptionPanel() {
     return (
       <>
         <ActionButton action="add-caption" onResult={() => addCaption()} variant="primary">
           Add caption
         </ActionButton>
         <SubscriptionStatus />
       </>
     );
   }
   ```

4. Connect Stripe in test mode. The command prints a Stripe link that creates a secret key with limited access, holding exactly the permissions CanUp needs (older Stripe accounts call it a restricted key); create the key there and paste it:

   ```sh
   npx @canup/cli stripe connect
   ```

5. In Canva's Developer Portal, open **Your apps**, then your app, then **Webhooks**, and set **App uninstall endpoint** to `https://canup.link/canva/uninstall`. When a user uninstalls your app, CanUp then deletes their data and, if they pay, ends their subscription at the end of the period they paid for. If they install the app again, they don't get its free credits again.

6. In the dashboard's **Plans**, create a `Pro` plan, add a monthly price, and give `add-caption` a quota of 100 a month.

7. Preview the app in Canva, click `Subscribe to <your app>` and pay with Stripe's test card `4242 4242 4242 4242`.

The [full quickstart](https://canup.link/docs/quickstart) has every screen and a check after each step.

## Run code on CanUp

An action can also run Python or Node.js code on CanUp, so the app needs no server of its own. Create it with the CLI instead of the dashboard:

```sh
npx @canup/cli actions new generate-text      # Creates canup/actions/generate-text.js
npx @canup/cli actions test generate-text     # Runs it on your machine
npx @canup/cli deploy generate-text           # Deploys it
```

`<ActionButton action="generate-text" params={{ prompt }} onResult={…}>` then runs it and hands you what it returned. [Run code on CanUp](https://canup.link/docs/guides/run-code-on-canup) covers secrets and packages.

## Components and hooks

| Export                 | What it does                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `<ActionButton>`       | Runs an action on click, shows the credits used under it, and disables itself when they run out                  |
| `<ActionCredits>`      | The credits used of one action's quota, when they refresh, and a link to get more once they run out              |
| `<SubscriptionStatus>` | The user's plan: free, on trial, subscribed, past due, paused or unpaid, with the link to subscribe or manage it |
| `useAction`            | Runs an action from your own UI, with its result, loading and error state                                        |
| `useCredits`           | The live credits of one action                                                                                   |
| `useSubscription`      | The user's live plan and its dates, and `openBilling()` to subscribe or manage it from your own button           |

The components name your app next to every credit and plan, as Canva's [monetization guidelines](https://www.canva.dev/docs/apps/design-guidelines/monetization-status/) ask, and follow the language your user has in Canva. Where Canva doesn't allow payments, as in its iOS app, they ask the user to open the app in a web browser instead of linking to a payment page.

Props and return values are in the [`@canup/ui` README](./packages/ui/README.md) and the [reference](https://canup.link/docs/reference/components-and-hooks). [`examples/canva-app`](./examples/canva-app) is a complete app.

## CLI

Run the CLI with `npx @canup/cli <command>`. The [`@canup/cli` README](./packages/cli/README.md) lists every command, and `--help` works on each one.

## License

MIT
