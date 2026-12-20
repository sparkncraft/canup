# @canup/cli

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
