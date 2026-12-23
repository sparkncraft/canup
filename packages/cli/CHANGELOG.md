# @canup/cli

## 0.3.0

- `canup init` offers to add a short CanUp note for coding agents, between `<!-- BEGIN:canup -->` and `<!-- END:canup -->` markers. It says where CanUp's current docs are and what the agent must leave to you. The note goes in `AGENTS.md`, and in `CLAUDE.md` too when that is a file of its own that doesn't import `AGENTS.md`; in a project with only `CLAUDE.md`, it goes there. Without a terminal, as when a coding agent runs `init`, it adds the note without asking and says so. `--no-agents-md` leaves both files alone.
- Running `canup init` again brings a note between the markers up to date, and leaves the rest of the file as it is.
- New projects get `@canup/ui` 0.3, whose hooks were renamed. See its changelog.
- `canup init` installs `@canup/ui` with your project's package manager: the one a lockfile or the `packageManager` field names, in the app's folder or the nearest one above it, else npm. If the install fails, init says why and keeps the install command as the first next step. `--no-install` leaves it to you. A version `package.json` already lists is left as it is. Before, init only added it to `package.json`.
- `canup actions test` on a Python action says to install Python 3, or to test on CanUp with `--remote`, when `python3` isn't on the computer.
- `canup actions new <name>` creates a track-only action, as the dashboard's **New action** does: your app runs the feature and CanUp counts each use. `--language nodejs` or `--language python` creates a code file to deploy instead; without it, the action used to get a Node.js file. `--track-only` still works.
- `canup init` lists your app's icon and Canva's uninstall endpoint under "Before you go live", apart from the next steps, and says the API key is saved in `~/.canup`, not in the project.
- The CLI's hints, errors and `--help` write commands as `npx @canup/cli <command>`, as the docs do, so they work when copied without a global install.
- When Stripe isn't connected yet, `canup init`'s next steps end with creating a paid plan, with the link to the app's plans in the dashboard.
- `--help` describes CanUp as credits, payments, backend code and analytics for Canva apps.
- `canup stripe disconnect` says how long subscribers keep their plan after their billing period ends: 3 days, not "a few days".
- `canup stripe connect` says "Stripe is not connected" as information, not with a checkmark. Spinners now end with the same checkmark and cross as the rest of the CLI's output.

## 0.2.4

- `canup init` leaves "Connect Stripe" out of the next steps when the app is already connected.

## 0.2.3

- `canup init` reads your app's name from Canva and only asks you to confirm it, when [Canva's CLI](https://www.canva.dev/docs/apps/canva-cli/) is on your machine and logged in. `--name` still wins. Without a terminal, `--name` can now be left out in that case.
- With no app ID in the project, `canup init` also offers the apps in your Canva account that are not in CanUp yet. Without a terminal it lists them.
- `canup icon <file>` sets your app's icon. Your users see it, and the color taken from it, when they choose a plan and pay.
- An app ID that Canva doesn't know is refused when you register the app, with what to do.

## 0.2.2

- `canup stripe connect` explains test and live keys and prints a link that creates each, as the dashboard does. On an app that already has a key it prints only the link for that key's mode. After connecting it says what the mode means: test cards only, or real cards charged.
- Durations under a millisecond read `<1ms` instead of `0ms`. `canup actions invocations` shows `—` for a run that has no duration yet, and longer runs in seconds.
- `canup secrets set` with no value says how to give one: pipe it in or pass `--value`.

## 0.2.1

Published from GitHub Actions with npm provenance, so each version can be traced to the commit it was built from. No code changes.

## 0.2.0

Initial public release.

- `canup login`, `logout` and `whoami` log in to CanUp in your browser, log out, and show who is logged in.
- `canup init` links a directory to your Canva app (from `--app-id`, `CANVA_APP_ID` in `.env`, or a picker of your apps), creates the `canup/` folder and adds `@canup/ui` to your `package.json`. Re-run it in a linked project to get a new API key on another machine. It can add a short CanUp section to your `AGENTS.md` or `CLAUDE.md` for coding agents, after asking. Without a terminal it works from `--app-id`, `--name` and `.env`, and stops with a message naming the missing flag.
- `canup actions new | test | deploy | run | list | invocations | remove` scaffold, test locally or on Lambda, deploy, run and inspect Python and Node.js actions.
- The first deploy of an action says which plans it was added to and the quota it starts with on each (3 uses in total on the free plan, 10 a month on each paid plan, until you change them), and where to change it in the dashboard.
- `canup pull` downloads deployed action scripts.
- `canup secrets set | list | delete` manage secrets exposed to your actions as environment variables.
- `canup deps add | list | remove | clear` manage pip / npm dependencies for your actions.
- `canup stripe connect | status | disconnect` manage the Stripe API key used for billing. In a terminal, `connect` prints a Stripe link that creates a restricted key with the permissions CanUp needs already turned on. A live key must be restricted (`rk_live_…`): an unrestricted live key (`sk_live_…`) is refused. `disconnect --cancel-subscriptions` also sets every renewing subscription to end at the end of its current period.
- `canup status` shows the project, and whether each action is deployed, not deployed, only on your machine or track only.
- `--json` prints `status`, `actions list`, `actions invocations`, `secrets list`, `deps list` and `stripe status` as JSON.
- Exit codes: `0` success, `1` the command failed, `2` the command was called the wrong way.
- Requires Node.js 22.13+ or 24+.
