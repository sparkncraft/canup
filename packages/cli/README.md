# @canup/cli

Command line tool for [CanUp](https://canup.link): credits, payments, backend code and analytics for [Canva apps](https://www.canva.dev/).

[![npm](https://img.shields.io/npm/v/@canup/cli)](https://www.npmjs.com/package/@canup/cli)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/sparkncraft/canup/blob/main/LICENSE)

It links your app to CanUp, connects Stripe, and creates, tests and deploys actions. The React components your app shows are in [`@canup/ui`](https://www.npmjs.com/package/@canup/ui).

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

4. Connect Stripe in test mode. The command prints two Stripe links: open **Test key**. It creates a secret key with limited access, holding exactly the permissions CanUp needs (older Stripe accounts call it a restricted key). Create the key there and paste it:

   ```sh
   npx @canup/cli stripe connect
   ```

5. In the dashboard's **Plans**, create a `Pro` plan, give `add-caption` 100 credits a month, then add a monthly price.

6. Preview the app in Canva. In Chrome, click **Allow** when it asks to let Canva reach your local network. Use the 3 free credits, then click `Get more <your app> credits` and pay with Stripe's test card `4242 4242 4242 4242`.

The [full quickstart](https://canup.link/docs/quickstart) has every screen and a check after each step. If your app has Jest tests, as Canva's starter kit does, give them CanUp's stand-in from **In tests** in [Components](https://canup.link/docs/reference/components). Before real users pay, follow [Go live](https://canup.link/docs/guides/go-live): your app's icon, Canva's uninstall endpoint, and real payments.

## Run code on CanUp

An action can also run Python or Node.js code on CanUp. Create it here, with `--language nodejs` or `--language python`:

```sh
npx @canup/cli actions new generate-text --language nodejs   # Creates canup/actions/generate-text.js
npx @canup/cli actions test generate-text                     # Runs it on your machine
npx @canup/cli deploy generate-text                           # Deploys it
```

## Commands

Run each one as `npx @canup/cli <command>`. Below, `canup` stands for that: the short name works on its own after `npm install -g @canup/cli`. Every command has `--help`.

### Project

| Command               | Description                                                                                                                                                          |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canup init`          | Initialize a project (sign-in, app linking, installing `@canup/ui`). Re-run it in a linked project to get a new API key on another machine or after a key is revoked |
| `canup icon <file>`   | Set your app's icon from a square PNG or JPG. Your users see it, and its color, when they choose a plan and pay                                                      |
| `canup login`         | Log in to CanUp in your browser                                                                                                                                      |
| `canup logout`        | Log out: revoke the keys stored on this machine and remove them                                                                                                      |
| `canup whoami`        | Show the current user                                                                                                                                                |
| `canup status`        | Show the project and each action: deployed, not deployed, local only, track only, or changed in the dashboard                                                        |
| `canup pull [slug]`   | Download deployed action scripts, all of them or one; `--force` replaces local files that differ                                                                     |
| `canup deploy [name]` | Deploy changed actions; the same command as `canup actions deploy`                                                                                                   |

### Actions

| Command                            | Description                                                                                                          |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `canup actions new <name>`         | Create an action on CanUp that your app runs; with `--language nodejs` or `--language python`, a code file to deploy |
| `canup actions test <name>`        | Run an action on your machine, or on CanUp with `--remote`                                                           |
| `canup actions deploy [name]`      | Deploy an action to CanUp; without a name, every changed one                                                         |
| `canup actions run <name>`         | Run a deployed action on CanUp; it uses no credits and is listed as a test run                                       |
| `canup actions list`               | List the app's actions                                                                                               |
| `canup actions invocations <name>` | View invocation history (`--search <term>` to filter, `--id <uuid>` for one run)                                     |
| `canup actions remove <name>`      | Remove an action from CanUp and delete its local file                                                                |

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

The `deps` commands act on the language your actions use. When the project has actions in both languages, or none yet, pass it: `--language python` or `--language nodejs`.

### Stripe

| Command                   | Description                                                        |
| ------------------------- | ------------------------------------------------------------------ |
| `canup stripe connect`    | Connect your Stripe account using a secret key with limited access |
| `canup stripe status`     | Show the Stripe connection and its mode, test or live              |
| `canup stripe disconnect` | Disconnect Stripe                                                  |

`connect` and `disconnect` act as you, with the login from `canup login`. A project's key can't change the Stripe connection.

Before it asks for the key, `connect` prints the Stripe link that creates it. A live key must be a secret key with limited access (`rk_live_…`); in test mode a key with full access (`sk_test_…`) also works.

After a disconnect, subscribers keep their plan until their current billing period ends, plus a few days' grace, then get the free plan; Stripe keeps billing them. Pass `--cancel-subscriptions` to `disconnect` to also set every renewing subscription to end at the end of its current period.

### The CLI and the dashboard

You can edit and delete actions in the dashboard too. `pull` and `deploy` record in `canup/sync.json` the code CanUp held when they last ran; commit it with the rest of `canup/`. When an action was changed, deleted or made track only in the dashboard since then, `deploy` leaves it alone, says so and exits 1, instead of overwriting the dashboard's version:

- Changed in the dashboard: `canup pull <name> --force` takes the dashboard's version into your file; `canup deploy <name> --force` replaces it with yours.
- Deleted in the dashboard: `canup actions remove <name>` deletes your local file too; `canup deploy <name> --force` creates the action again.
- Made track only in the dashboard: delete the local file to keep it that way; `canup deploy <name> --force` gives it your code again.

`canup status` shows both cases. `canup actions remove` deletes the local file too, so the next deploy doesn't bring the action back.

### In scripts and CI

- `canup status`, `canup actions list`, `canup actions invocations`, `canup secrets list`, `canup deps list` and `canup stripe status` print JSON with `--json`.
- `canup actions remove`, `canup secrets delete`, `canup deps clear` and `canup stripe disconnect` ask for confirmation first; pass `--yes` to skip the prompt, as you must where there is no terminal.
- Where there is no terminal, `canup init` needs `--app-id` unless `.env` has `CANVA_APP_ID`, and `--name` unless Canva's CLI is logged in and knows the app.
- Where there is no terminal, `canup init` adds the CanUp note for coding agents without asking. `--no-agents-md` leaves `AGENTS.md` and `CLAUDE.md` alone.
- `canup init` installs `@canup/ui` with the package manager your lockfile or the `packageManager` field names, or npm. `--no-install` leaves it to you.
- Exit codes: `0` success, `1` the command failed, `2` the command was called the wrong way.

The [CLI reference](https://canup.link/docs/reference/cli) has every option.

## License

MIT
