# CLI

Every command of `@canup/cli`, with its options and where to do the same in the dashboard.

Run them in your app's folder with `npx @canup/cli <command>`, on Node.js 22.13 or later, but not 23. The CLI is tested on macOS and Linux, not yet on Windows. Every command except `next`, `login`, `logout` and `whoami` needs the folder linked to your app first, with `init` or `next --name`. `--help` after any command shows its help. Every request to CanUp has a time limit: 60 seconds, 3 minutes for `deploy`.

## Account

### `login`

Signs you in to CanUp in your browser, and keeps a key on this computer.

**In the dashboard:** Sign in at [canup.link](https://canup.link/apps).

### `logout`

Signs you out: revokes the keys kept on this computer, then deletes them.

**In the dashboard:** In the menu at the bottom of the sidebar, **Account**, then **API keys**, to revoke a key.

### `whoami`

Shows who is signed in.

**In the dashboard:** Your name and email, in the menu at the bottom of the sidebar.

## Your app

### `init`

Links this folder to your Canva app. Run it in your Canva app's folder, the one with `package.json`. It signs you in if needed, creates `canup/canup.json` and installs `@canup/ui` with your package manager: the one your lockfile or the `packageManager` field in `package.json` names, or npm. A version `package.json` already lists stays as it is. It also adds a short CanUp note to `AGENTS.md` or `CLAUDE.md` for coding agents: in a terminal it asks first, and without one it adds it and says so. See [The CanUp note in AGENTS.md](../build-with-ai.md#note). Run it again in a folder that's already linked, such as a fresh clone, to get a key for this computer. In a folder inside a CanUp project, `--app-id` links that folder to its own app, and the parent project stays linked to its own.

- `--app-id <id>`: Your Canva app's ID, or the address of the app's page in Canva's Developer Portal. Without it, `init` reads `CANVA_APP_ID` from `.env`, or lets you choose.
- `--name <name>`: Your app's name, which users see next to their credits. By default, its name in Canva when Canva's CLI is signed in; otherwise `init` asks.
- `--no-install`: Doesn't install `@canup/ui`. `init` says how to install it.
- `--no-agents-md`: Leaves `AGENTS.md` and `CLAUDE.md` alone: no CanUp note for coding agents.

**In the dashboard:** **Apps**, **Register Canva app**.

### `next`

Adds CanUp to this app one step at a time. Run it in your Canva app's folder, with `CANVA_APP_ID` in `.env`. Once you've agreed on the plan, it links the app, installs `@canup/ui` and adds the CanUp note to `AGENTS.md` or `CLAUDE.md`. Each time, it prints the next step, who does it and what to run after. It never asks and never waits, so a coding agent can run it at any time, also in a new session: see [Build with an AI agent](../build-with-ai.md).

- `--name <name>`: Your app's name, which users see next to their credits. Pass it once you've agreed on the plan: `next` then links the app, or first gives you the sign-in link.

### `icon <file>`

Sets your app's icon, which users see when they choose a plan and pay. The buttons there take the icon's main color, which you can change in the dashboard.

- `<file>`: A square PNG or JPG: the one you uploaded to Canva.

**In the dashboard:** **Config**, **General**, **Upload icon**.

### `status`

Shows the linked app and each action: deployed, not deployed, local only, track only, or changed, deleted or made track only in the dashboard. It also says whether payments are real: `Payments: test. Nobody can pay for real yet.` until you [turn on real payments](../guides/go-live.md#real-payments), then `Payments: real.` While the move to real payments runs, or when Stripe rejects your key, it says that instead.

- `--json`: Prints the result as JSON, for a script or an agent: `app` with its `id` and `name`; `actions`, each with `name`, `runtime`, `state` and `updatedAt`; `secrets`, their names; `packages`, with the `python` and `nodejs` lists; `stripe`, the connection's state, or `null` without Stripe; and `payments`: `test`, `real`, or `null` without Stripe. `runtime` is `nodejs` for TypeScript and JavaScript, `python`, or `null` for a track only action. `state` is `deployed`, `not_deployed`, `local_only`, `track_only`, `changed_remotely`, `deleted_remotely` or `track_only_remotely`.

**In the dashboard:** **Actions**.

## Actions

### `actions new <name>`

Creates an action on CanUp, track only: your app runs the feature, and CanUp counts each use. With `--language`, it creates a file in `canup/actions/` instead, for code that runs on CanUp once you deploy it. Names have 2 to 64 lowercase letters, digits and hyphens, and start and end with a letter or digit.

- `-l, --language <language>`: `typescript`, `javascript` or `python`: creates a code file in that language. The TypeScript file comes with `params` and `context` typed.

**In the dashboard:** **Actions**, **New action**.

### `actions test <name>`

Runs the action's code on your computer, with your own environment: Node.js actions with the Node.js that runs the CLI, Python ones with Python 3, found as `python3`, or on Windows as `py -3`, `python` or `python3`. Like `deploy`, it refuses an action that imports another file of your project. With `--remote`, it runs on CanUp with your secrets, and what's deployed doesn't change. It uses no credits. A track only action has no code to test, nor to deploy or run: the command says so, with how to give it code.

- `--params <json>`: The params, as a JSON object such as `'{"prompt":"Hello"}'`, or the path of a file that holds one.
- `--context <json>`: Values to put in `context` on your computer, such as `{"userId":"…"}`.
- `--remote`: Runs it on CanUp.

**In the dashboard:** The action, **Code**, **Test**.

### `deploy [name]`

Deploys every action that changed, or only `name`. `actions deploy` does the same. If two files have the action's name, such as `resize.ts` and `resize.py`, it stops and names both. It also stops when an action imports another file of your project: see [The file](./action-code.md#file).

- `--force`: Deploys even when the action was changed, deleted or made track only in the dashboard since your last `pull` or `deploy`.

**In the dashboard:** The action, **Code**, **Deploy**.

### `actions run <name>`

Runs the deployed action on CanUp. It uses no credits, and is listed as a test run.

- `--params <json>`: The params, as a JSON object such as `'{"prompt":"Hello"}'`, or the path of a file that holds one.

**In the dashboard:** The action, **Code**, **Test**, which runs the code in the editor.

### `actions list`

Lists your app's actions. `actions ls` does the same.

- `--json`: Prints the result as JSON, for a script or an agent: each action with `name`, `runtime`, `deployed`, `createdAt` and `updatedAt`. `runtime` is `nodejs` for TypeScript and JavaScript, `python`, or `null` for a track only action.

**In the dashboard:** **Actions**.

### `actions logs [name]`

Lists the latest runs of your actions, or of one. A name the app has no action for says `Action not found` and exits with 1.

- `--id <id>`: Shows one run in full: its error, stack trace and what it printed. It takes no action name. When your app gets `SCRIPT_ERROR`, the message names this command with the run's ID.
- `--limit <n>`: How many runs to list. Default 25.
- `--search <term>`: Lists only the runs that contain this text.
- `--cursor <cursor>`: Shows the next page: a list that has more ends with the command that shows it.
- `--json`: Prints the result as JSON, for a script or an agent: `{ runs, nextCursor }`, each run with `id`, `action`, `status`, `durationMs`, `errorType`, `createdAt`, `source`, `userId` and `brandId`. With `--id`, one run, with `errorMessage`, `stackTrace` and `output` too.

**In the dashboard:** The action, **Runs**.

### `actions remove <name>`

Removes the action from CanUp, and deletes its file here. `actions rm` does the same.

- `-y, --yes`: Skips the confirmation.

**In the dashboard:** The action, **Action options**, **Delete action**.

### `pull [name]`

Brings the deployed code of every action, or of one, into `canup/actions/`. Use it after a change made in the dashboard. A TypeScript action is pulled as a `.ts` file. A file you haven't changed since your last `pull` or `deploy` takes the deployed code; one you changed is kept.

- `--diff`: Shows how the deployed code differs from your files, and writes nothing.
- `--force`: Also replaces the files you changed.

**In the dashboard:** Nothing to do: the dashboard always shows what's deployed.

## Secrets

### `secrets set <name>`

Sets a secret. In a terminal, it asks for the value without showing it.

- `--value <value>`: The value. Piping it in instead keeps it out of your shell history.

**In the dashboard:** **Config**, **Secrets**, **Add secret**.

### `secrets list`

Lists your secrets, with their values masked. `secrets ls` does the same.

- `--json`: Prints the result as JSON, for a script or an agent.

**In the dashboard:** **Config**, **Secrets**.

### `secrets remove <name>`

Removes a secret. `secrets rm` does the same.

- `-y, --yes`: Skips the confirmation.

**In the dashboard:** **Config**, **Secrets**.

## Packages

### `deps add <packages...>`

Adds packages, from npm or PyPI, for every action in that language. A Node.js package takes a version or range after `@` (`sharp@0.34.2`, `sharp@^0.34`); a Python package takes an exact version after `==` (`requests==2.32.3`). Leave the version out for the newest: CanUp then keeps the version it installed, and `deps list` shows it, so adding another package later never moves it to a new release. To update it, add it again without a version.

- `-l, --language <language>`: `typescript`, `javascript` or `python`. Needed only when your actions use more than one language. TypeScript and JavaScript actions share one set of packages.

**In the dashboard:** **Config**, **Packages**, **Add packages**.

### `deps list`

Lists the packages. `deps ls` does the same.

- `-l, --language <language>`: `typescript`, `javascript` or `python`. Needed only when your actions use more than one language. TypeScript and JavaScript actions share one set of packages.
- `--json`: Prints the result as JSON, for a script or an agent.

**In the dashboard:** **Config**, **Packages**.

### `deps remove <packages...>`

Removes packages. Give their names alone, without a version. `deps rm` does the same.

- `-l, --language <language>`: `typescript`, `javascript` or `python`. Needed only when your actions use more than one language. TypeScript and JavaScript actions share one set of packages.

**In the dashboard:** **Config**, **Packages**.

### `deps clear`

Removes every package of a language.

- `-l, --language <language>`: `typescript`, `javascript` or `python`. Needed only when your actions use more than one language. TypeScript and JavaScript actions share one set of packages.
- `-y, --yes`: Skips the confirmation.

**In the dashboard:** **Config**, **Packages**.

## Stripe

### `stripe connect`

Connects your Stripe account with a key. It prints the Stripe links that create a key with only the permissions CanUp needs, then asks for the key. A test key means nobody is charged. For real payments, see [Turn on real payments](../guides/go-live.md#real-payments).

To move to another Stripe account, run `stripe disconnect` first. While teams still have live subscriptions, CanUp refuses a test key and any key from another account. If they only have test ones, CanUp refuses a live key: connect the test key again, then use [Turn on real payments](../guides/go-live.md#real-payments). It asks before it connects a test key from another account: those teams lose their plan in your app, and you create your paid plans again. No real money is involved.

- `--key <key>`: The key. Piping it in instead keeps it out of your shell history.
- `-y, --yes`: Connects a test key from another Stripe account without asking. Without a terminal, the command stops and says to pass it.

**In the dashboard:** **Config**, **Stripe**.

### `stripe status`

Shows whether Stripe is connected, in which mode, and whether the key works, with the same `Payments:` line as `status`.

- `--json`: Prints the result as JSON, for a script or an agent, with `payments`: `test`, `real`, or `null` without Stripe.

**In the dashboard:** **Config**, **Stripe**.

### `stripe disconnect`

Disconnects Stripe. Subscribers keep their plan until their billing period ends, plus up to 3 days, then go to the free plan until you connect the same Stripe account again. Stripe keeps charging them unless you add `--cancel-subscriptions`.

- `--cancel-subscriptions`: Also sets every renewing subscription to end with its current billing period. A paused one is canceled at once.
- `-y, --yes`: Skips the confirmation.

**In the dashboard:** **Config**, **Stripe**.

## Scripts and agents

- `--json` prints the result as JSON on `status`, `actions list`, `actions logs`, `secrets list`, `deps list` and `stripe status`.
- `-y`, `--yes` skips the confirmation on the commands that delete or disconnect, and on `stripe connect`.
- `--cwd <path>` runs any command as if from that folder.
- Exit codes: `0` it worked, `1` the command failed, `2` the command was written wrong.
- Without a terminal, `login` and `init` don't wait for you to sign in: they print a link that works for an hour, and exit 1. Once you've signed in, run `init` again.
- Without a terminal, `init` needs `--app-id` or `CANVA_APP_ID` in `.env`, and `--name` when it can't find the name in Canva. It adds the CanUp note to `AGENTS.md` without asking, unless you pass `--no-agents-md`, and installs `@canup/ui` unless you pass `--no-install`. `secrets set` and `stripe connect` read the value from what's piped in.

## In CI

Set `CANUP_API_KEY` to an API key from your app's **Config**, **API keys**, and commit the `canup/` folder. `deploy` and the other commands that use your project need nothing else; the variable wins over a key `init` stored. `login`, `init` and the sign-in step of `next` need a browser, so in CI they stop at once and say so. `stripe connect` and `stripe disconnect` need you logged in, not an app's key, so they don't run in CI: run them on your computer, or use **Config**, **Stripe** in the dashboard.

To deploy from GitHub Actions on every push to `main`, add the key as a repository secret named `CANUP_API_KEY`, then commit this file:

```yaml title=".github/workflows/canup.yml"
name: Deploy actions to CanUp
on:
  push:
    branches: [main]
    paths: ['canup/**']
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npx @canup/cli deploy
        env:
          CANUP_API_KEY: ${{ secrets.CANUP_API_KEY }}
```

## Your keys

`login` keeps your account's key in `~/.canup/credentials`, and `init` keeps the app's key in `~/.canup/keys/`. `logout` revokes and deletes both. Neither goes in your project. On a computer that already has a key for the app, as when you link the same app in a second folder, `init` uses that key. An app's keys are named for the computer and the day, so you can tell them apart in the dashboard.

See and revoke keys in the dashboard: your account's in **Account**, **API keys**, and each app's in **Config**, **API keys**.
