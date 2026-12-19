# @canup/cli

Command line tool for [CanUp](https://canup.link): credits, plans and Stripe subscriptions for [Canva apps](https://www.canva.dev/), and a place to run their backend code.

[![npm](https://img.shields.io/npm/v/@canup/cli)](https://www.npmjs.com/package/@canup/cli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/sparkncraft/canup/blob/main/LICENSE)

It links your app to CanUp, connects Stripe, and creates, tests and deploys actions. The React components your app shows are in [`@canup/ui`](https://www.npmjs.com/package/@canup/ui).

## Quick start

You need a Canva app made from [Canva's starter kit](https://github.com/canva-sdks/canva-apps-sdk-starter-kit), with its `CANVA_APP_ID` in `.env`, and Node.js 22.13 or later (not 23).

1. Link the app, in its folder. `init` opens your browser to sign in, and `--name` is your Canva app's name, which users see in credit and subscription messages.

   ```sh
   npx @canup/cli init --name "Caption Studio"
   npm install
   ```

2. Create an action. In the [CanUp dashboard](https://canup.link/apps), open your app's **Actions**, click **New action**, enter the slug `add-caption` and keep the type **Track only**. It starts with 3 free credits in total.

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

An action can also run Python or Node.js code on CanUp. Create it here instead of in the dashboard:

```sh
npx @canup/cli actions new generate-text      # Creates canup/actions/generate-text.js
npx @canup/cli actions test generate-text     # Runs it on your machine
npx @canup/cli actions deploy generate-text   # Deploys it
```

## Commands

Run each one as `npx @canup/cli <command>`. The tables use the short name, `canup`, which works on its own after `npm install -g @canup/cli`. Every command has `--help`.

### Project

| Command             | Description                                                                                                                                                       |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canup init`        | Initialize a project (auto-login, app linking, dependency setup). Re-run it in a linked project to get a new API key on another machine or after a key is revoked |
| `canup login`       | Log in to CanUp in your browser                                                                                                                                   |
| `canup logout`      | Log out: revoke this machine's key and remove the project keys stored on it                                                                                       |
| `canup whoami`      | Show the current user                                                                                                                                             |
| `canup status`      | Show the project and each action: deployed, not deployed, local only or track only                                                                                |
| `canup pull [slug]` | Download deployed action scripts, all of them or one                                                                                                              |

### Actions

| Command                            | Description                                                                      |
| ---------------------------------- | -------------------------------------------------------------------------------- |
| `canup actions new <name>`         | Scaffold a new action, in JavaScript or with `--language python`                 |
| `canup actions test <name>`        | Run an action on your machine, or on AWS Lambda with `--remote`                  |
| `canup actions deploy [name]`      | Deploy an action to AWS Lambda; without a name, every changed one                |
| `canup actions run <name>`         | Invoke a deployed action                                                         |
| `canup actions list`               | List the app's actions                                                           |
| `canup actions invocations <name>` | View invocation history (`--search <term>` to filter, `--id <uuid>` for one run) |
| `canup actions remove <name>`      | Remove a deployed action                                                         |

### Secrets and dependencies

| Command                      | Description                                                      |
| ---------------------------- | ---------------------------------------------------------------- |
| `canup secrets set <key>`    | Set a secret, which your actions read as an environment variable |
| `canup secrets list`         | List the secrets' names                                          |
| `canup secrets delete <key>` | Remove a secret                                                  |
| `canup deps add <pkg>`       | Add a pip or npm package to your actions                         |
| `canup deps list`            | List the packages                                                |
| `canup deps remove <pkg>`    | Remove a package                                                 |
| `canup deps clear`           | Remove every package of one language                             |

The `deps` commands need the language the packages are for: `--language python` or `--language nodejs`.

### Stripe

| Command                   | Description                                                        |
| ------------------------- | ------------------------------------------------------------------ |
| `canup stripe connect`    | Connect your Stripe account using a secret key with limited access |
| `canup stripe status`     | Show the Stripe connection                                         |
| `canup stripe disconnect` | Disconnect Stripe                                                  |

`connect` and `disconnect` act as you, with the login from `canup login`. A project's key can't change the Stripe connection.

Before it asks for the key, `connect` prints the Stripe link that creates it. A live key must be a secret key with limited access (`rk_live_…`); in test mode a key with full access (`sk_test_…`) also works.

After a disconnect, subscribers keep their plan until their current billing period ends, plus a few days' grace, then get the free plan; Stripe keeps billing them. Pass `--cancel-subscriptions` to `disconnect` to also set every renewing subscription to end at the end of its current period.

### In scripts and CI

- `canup status`, `canup actions list`, `canup actions invocations`, `canup secrets list`, `canup deps list` and `canup stripe status` print JSON with `--json`.
- `canup actions remove`, `canup secrets delete`, `canup deps clear` and `canup stripe disconnect` ask for confirmation first; pass `--yes` to skip the prompt, as you must where there is no terminal.
- `canup init` needs `--name` where there is no terminal, plus `--app-id` unless `.env` has `CANVA_APP_ID`.
- Exit codes: `0` success, `1` the command failed, `2` the command was called the wrong way.

The [CLI reference](https://canup.link/docs/reference/cli) has every option.

## License

MIT
