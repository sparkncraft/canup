# CanUp

CanUp runs what your [Canva app](https://www.canva.dev/) can't run inside Canva: credits, payments, backend code and analytics. Each feature of your app is an action: your app runs it with CanUp's button or a hook, and CanUp counts it. You choose, for each action, whether it uses credits and whether its code runs on CanUp.

This repository holds its two npm packages: [`@canup/ui`](./packages/ui), the React components and hooks for your app, and [`@canup/cli`](./packages/cli), the command line tool.

## Quick start

From a Canva app to a first test subscription.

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

## Run code on CanUp

An action can also run TypeScript, JavaScript or Python code on CanUp, so the app needs no server of its own. Create it with the CLI, with `--language typescript`, `javascript` or `python`:

```sh
npx @canup/cli actions new generate-text --language typescript   # Creates canup/actions/generate-text.ts
npx @canup/cli actions test generate-text                         # Runs it on your machine
npx @canup/cli deploy generate-text                               # Deploys it
```

`<ActionButton action="generate-text" params={{ prompt }} onSuccess={…}>` then runs it and hands you what it returned. [Run backend code](https://canup.link/docs/guides/run-backend-code) covers secrets and packages.

## Components and hooks

| Export                 | What it does                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `<ActionButton>`       | Runs an action on click, shows the credits used under it, and disables itself when they run out                  |
| `<ActionCredits>`      | The credits used of one action's limit, when they refresh, and a link to get more once they run out              |
| `<SubscriptionStatus>` | The user's plan: free, on trial, subscribed, past due, paused or unpaid, with the link to subscribe or manage it |
| `useAction`            | Runs an action from your own UI, with its result, loading and error state                                        |
| `useCredits`           | The live credits of one action                                                                                   |
| `useSubscription`      | The user's live plan and its dates, and `openBilling()` to subscribe or manage it from your own button           |

The components name your app next to every credit and plan, as Canva's [monetization guidelines](https://www.canva.dev/docs/apps/design-guidelines/monetization-status/) ask, and follow the language your user has in Canva. Where Canva doesn't allow payments, as in its iOS app, they ask the user to open the app in a web browser instead of linking to a payment page.

Props and return values are in the [`@canup/ui` README](./packages/ui/README.md) and the reference for [components](https://canup.link/docs/reference/components) and [hooks](https://canup.link/docs/reference/hooks). [`examples/canva-app`](./examples/canva-app) is a complete app.

## CLI

Run the CLI with `npx @canup/cli <command>`. The [`@canup/cli` README](./packages/cli/README.md) lists every command, and `--help` works on each one.

## License

MIT
