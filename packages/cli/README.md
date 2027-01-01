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

An action can also run TypeScript, JavaScript or Python code on CanUp. Create it here, with `--language typescript`, `javascript` or `python`:

```sh
npx @canup/cli actions new generate-text --language typescript   # Creates canup/actions/generate-text.ts
npx @canup/cli actions test generate-text                         # Runs it on your machine
npx @canup/cli deploy generate-text                               # Deploys it
```

The TypeScript file comes with the types of what its handler gets: `params`, and `context` with `userId`, `brandId`, `appId` and `runId`.

## Commands

Run each one as `npx @canup/cli <command>`. Below, `canup` stands for that: the short name works on its own after `npm install -g @canup/cli`. Every command has `--help`.

### Your app

| Command               | Description                                                                                                                                                            |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `canup init`          | Link the Canva app in this folder to CanUp (sign-in, app linking, installing `@canup/ui`). Re-run it to get a new API key on another machine or after a key is revoked |
| `canup next`          | Add CanUp to this app step by step, as a coding agent does it: it does what it can, then says the next step and who does it. Run it again at any time                  |
| `canup icon <file>`   | Set your app's icon from a square PNG or JPG. Your users see it, and its color, when they choose a plan and pay                                                        |
| `canup login`         | Log in to CanUp in your browser                                                                                                                                        |
| `canup logout`        | Log out: revoke the keys stored on this machine and remove them                                                                                                        |
| `canup whoami`        | Show the current user                                                                                                                                                  |
| `canup status`        | Show the app, whether payments are test or real, and each action: deployed, not deployed, local only, track only, or changed in the dashboard                          |
| `canup pull [name]`   | Download your actions' deployed code, all of it or one action's; `--force` replaces local files that differ                                                            |
| `canup deploy [name]` | Deploy changed actions; the same command as `canup actions deploy`                                                                                                     |

### Actions

| Command                       | Description                                                                                                                 |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `canup actions new <name>`    | Create an action on CanUp that your app runs; with `--language typescript`, `javascript` or `python`, a code file to deploy |
| `canup actions test <name>`   | Run an action on your machine, or on CanUp with `--remote`                                                                  |
| `canup actions deploy [name]` | Deploy an action to CanUp; without a name, every changed one                                                                |
| `canup actions run <name>`    | Run a deployed action on CanUp; it uses no credits and is listed as a test run                                              |
| `canup actions list`          | List the app's actions (also `ls`)                                                                                          |
| `canup actions logs [name]`   | View past runs and what they printed (`--search <term>` to filter, `--id <uuid>` for one run, `--cursor` for the next page) |
| `canup actions remove <name>` | Remove an action from CanUp and delete its local file (also `rm`)                                                           |

### Secrets and dependencies

| Command                      | Description                                                      |
| ---------------------------- | ---------------------------------------------------------------- |
| `canup secrets set <key>`    | Set a secret, which your actions read as an environment variable |
| `canup secrets list`         | List the secrets' names                                          |
| `canup secrets remove <key>` | Remove a secret                                                  |
| `canup deps add <pkg>`       | Add a pip or npm package to your actions                         |
| `canup deps list`            | List the packages                                                |
| `canup deps remove <pkg>`    | Remove a package                                                 |
| `canup deps clear`           | Remove every package of one language                             |

The `deps` commands act on the language your actions use. When the app has actions in both Python and TypeScript or JavaScript, or none yet, pass it: `--language python`, `--language typescript` or `--language javascript`; TypeScript and JavaScript share the same npm packages. `list` also answers to `ls`, `remove` to `rm`.

### Stripe

| Command                   | Description                                                        |
| ------------------------- | ------------------------------------------------------------------ |
| `canup stripe connect`    | Connect your Stripe account using a secret key with limited access |
| `canup stripe status`     | Show the Stripe connection and whether payments are test or real   |
| `canup stripe disconnect` | Disconnect Stripe                                                  |

`connect` and `disconnect` act as you, with the login from `canup login`. An app's API key can't change the Stripe connection. Pass the key with `--key`, or pipe it through stdin to keep it out of your shell history.

On a test key nobody can pay for real: `connect`, `status` and `stripe status` say so, with the dashboard page that turns on real payments. The status commands also say when a move to real payments is running, and when Stripe rejects the key. `status --json` and `stripe status --json` have `payments`: `test`, `real`, or `null` without a key.

Before it asks for the key, `connect` prints the Stripe link that creates it. A live key must be a secret key with limited access (`rk_live_…`); in test mode a key with full access (`sk_test_…`) also works.

After a disconnect, subscribers keep their plan until their current billing period ends, plus 3 days' grace, then get the free plan; Stripe keeps billing them. Pass `--cancel-subscriptions` to `disconnect` to also set every renewing subscription to end at the end of its current period.

### The CLI and the dashboard

You can edit and delete actions in the dashboard too. `pull` and `deploy` record in `canup/sync.json` the code CanUp held when they last ran; commit it with the rest of `canup/`. When an action was changed, deleted or made track only in the dashboard since then, `deploy` leaves it alone, says so and exits 1, instead of overwriting the dashboard's version:

- Changed in the dashboard: `canup pull <name> --force` takes the dashboard's version into your file; `canup deploy <name> --force` replaces it with yours.
- Deleted in the dashboard: `canup actions remove <name>` deletes your local file too; `canup deploy <name> --force` creates the action again.
- Made track only in the dashboard: delete the local file to keep it that way; `canup deploy <name> --force` gives it your code again.

`canup status` shows both cases. `canup actions remove` deletes the local file too, so the next deploy doesn't bring the action back.

### In scripts and CI

- In CI, set `CANUP_API_KEY` to an API key from your app's **Config**, **API keys** in the dashboard, and commit the `canup/` folder: `canup deploy` and the other commands that use your app need nothing else. The variable wins over a key `canup init` stored. `canup login` and `canup init` need a browser, so in CI they stop at once and say so. A key in the variable that CanUp rejects, or that belongs to another app, is reported as such, with where to create one. `canup stripe connect` and `disconnect` need you, logged in, and don't run in CI.
- `canup status`, `canup actions list`, `canup actions logs`, `canup secrets list`, `canup deps list` and `canup stripe status` print JSON with `--json`. An action is `name`, with its `runtime`: `nodejs` for JavaScript and TypeScript, `python`, or `null` for a track-only action; a run names its `action`, `userId` and `brandId`, as an action's `context` does. `actions logs --json` ends with `nextCursor`: pass it to `--cursor` for the next page.
- `canup actions remove`, `canup secrets remove`, `canup deps clear` and `canup stripe disconnect` ask for confirmation first; pass `--yes` (or `-y`) to skip the prompt, as you must where there is no terminal.
- Where there is no terminal, `canup init` needs `--app-id` unless `.env` has `CANVA_APP_ID`, and `--name` unless Canva's CLI is logged in and knows the app.
- Where there is no terminal, `canup init` and `canup login` don't wait for the sign-in: they print its link, which works for an hour, and exit 1. Once you have signed in, run `canup init` again.
- Where there is no terminal, `canup init` adds the CanUp note for coding agents without asking. `--no-agents-md` leaves `AGENTS.md` and `CLAUDE.md` alone.
- `canup init` installs `@canup/ui` with the package manager your lockfile or the `packageManager` field names, or npm. `--no-install` leaves it to you.
- Exit codes: `0` success, `1` the command failed, `2` the command was called the wrong way.

The [CLI reference](https://canup.link/docs/reference/cli) has every option.

## License

MIT
