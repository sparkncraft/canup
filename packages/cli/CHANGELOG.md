# @canup/cli

## 0.3.3

- `canup next` guides a coding agent, or you, through adding CanUp to an app. It does what it can, prints the one step that comes next and who does it, and ends: it never asks and never waits. Run it again at any time, in a new session too, and it says the step the app is really at. The sign-in link it gives keeps working for an hour after the command ends, so creating an account and confirming the email can take their time.
- Without a terminal, as when a coding agent runs them, `canup init` and `canup login` no longer wait for the sign-in: they print the link, which works for an hour, and exit 1. Once you have signed in, run `canup init` again. Before, an agent that stopped the command while you were creating your account left you on a page that didn't open.
- `canup init` and every command that asks before changing data ask only when both their input and their output are a terminal. Before, a coding agent that runs commands in a terminal of its own, with the output going elsewhere, waited forever on a question nobody saw.
- A sandbox that doesn't let the CLI sign in, as some coding agents have, is reported as such, with what to do, instead of `listen EPERM`.

## 0.3.2

- `canup pull` takes the deployed code into a file you haven't changed since your last pull or deploy, without `--force`: only the code on CanUp changed, so nothing of yours is lost. A file you did change is still kept, and the message now says how to see the difference.
- `canup pull --diff` shows how the deployed code differs from your files, as `git diff` does, and writes nothing. `canup deploy` names it when it holds back an action changed in the dashboard.
- The note `canup init` adds for coding agents says that `deploy` publishes only the code in `canup/actions/`, while a change to the app's own code needs a new version submitted to Canva.

## 0.3.1

- The note `canup init` adds for coding agents points to the docs inside `node_modules/@canup/ui/docs/`, which match the installed version, and to canup.link when the folder is missing.
- `canup actions test`, `canup deploy` and `canup actions run` on a track-only action say it has no code to test, deploy or run, and how to give it code, instead of "Action not found". With no file for an action that has code on CanUp, `test` and `deploy` say to download it with `canup pull`.

## 0.3.0

- In CI, commands that use your app, such as `canup deploy`, take the API key from `CANUP_API_KEY`: an API key from your app's **Config**, **API keys** in the dashboard. It wins over a key `canup init` stored. `canup login` and `canup init`, which need a browser, stop at once in CI and say to use it, instead of waiting 10 minutes. CI is recognized by the `CI` variable every common CI service sets. A `CANUP_API_KEY` that CanUp rejects, or that is another app's key, is reported as such, with the app's ID and where to create a key, instead of saying to run `canup init`. `canup stripe connect` and `disconnect` say first that they need you logged in, as an app's API key can't change the Stripe connection, with the dashboard page that can.
- `canup actions invocations` is now `canup actions logs`, and its output says "run" instead of "execution", as the docs do. `actions runs` works too. `--cursor` shows the next page, and a list that has more ends with the command for it. `--id` takes no action name: a run ID is enough, and a name next to it is refused instead of ignored. A name the app has no action for says so, instead of listing no runs.
- `canup actions new <name> --language` takes `typescript`, `javascript` or `python`. The TypeScript file has the types of `params` and `context`, and runs as it is. The JavaScript file documents them too, and says to import `process` from `node:process` to read a secret, so Canva's starter kit lint passes. `nodejs` still works and means JavaScript. The `deps` commands take the same names for `--language`, and every hint and example uses them. `canup actions list` gives a never-deployed action the language of its file, as `canup status` does, instead of calling it track only.
- `--json` prints the CLI's own names, as the docs and an action's code use them: `actions list` and `status` give each action's `name` and `runtime` (`nodejs`, for JavaScript and TypeScript alike, `python`, or `null` for track only) instead of `language`, and `actions list` leaves out its code and internal IDs; `actions logs` gives `{ runs, nextCursor }`, each run with `action`, `userId` and `brandId`, and `--id` adds `errorMessage`, `stackTrace` and `output`.
- On a Stripe test key nobody can pay for real, and the CLI says so: `canup stripe connect` ends with how to test and the page that turns on real payments, and `canup status` and `canup stripe status` say "Payments: test. Nobody can pay for real yet." with the same page. Their `--json` has `payments`: `test`, `real` or `null`. While a move to real payments runs, they say how far it is, and when Stripe rejects the key, that payments are stopped and how to reconnect, instead of the key's mode alone.
- `canup stripe connect` takes the key with `--key`; `--value` still works. Every `--yes` also takes `-y`. `list` commands also answer to `ls`, `remove` commands to `rm`.
- The help speaks of your app and its code: `canup init` links "the Canva app in this folder", `canup pull` downloads "your actions' deployed code". A missing deploy says `canup deploy <name>`, not `canup actions deploy`.
- An action's `context.invocationId` is now `context.runId`, the ID `canup actions logs` lists the run under: in the templates of `canup actions new` and in the context of `canup actions test`.
- `canup secrets delete` is now `canup secrets remove`, as `canup actions remove` and `canup deps remove` are. `delete` still works, and `canup deps delete` too.
- `canup init`'s next steps create the action before adding `<ActionButton>`, as the quick start does: a button for an action that doesn't exist yet says "This feature isn't available". `canup actions new <name> --language …` ends with how to test the action, then deploy it.
- `canup init` offers to add a short CanUp note for coding agents, between `<!-- BEGIN:canup -->` and `<!-- END:canup -->` markers. It says where CanUp's current docs are and what the agent must leave to you. The note goes in `AGENTS.md`, and in `CLAUDE.md` too when that is a file of its own that doesn't import `AGENTS.md`; in a project with only `CLAUDE.md`, it goes there. Without a terminal, as when a coding agent runs `init`, it adds the note without asking and says so. `--no-agents-md` leaves both files alone.
- Running `canup init` again brings a note between the markers up to date, and leaves the rest of the file as it is.
- New projects get `@canup/ui` 0.3, whose hooks were renamed. See its changelog.
- `canup init` installs `@canup/ui` with your project's package manager: the one a lockfile or the `packageManager` field names, in the app's folder or the nearest one above it, else npm. If the install fails, init says why and keeps the install command as the first next step. `--no-install` leaves it to you. A version `package.json` already lists is left as it is. Before, init only added it to `package.json`.
- `canup actions test` on a Python action says to install Python 3, or to test on CanUp with `--remote`, when Python 3 isn't on the computer, without calling it a failed test. On Windows it finds Python 3 as `py -3`, `python` or `python3`, never an old Python 2.
- `canup deploy` and `canup actions test` refuse an action that imports another file of your project, such as `import { shout } from './helpers.js'` or `from helpers import shout`, and say to move that code into the action's file. On CanUp each action is deployed on its own, so the import worked on your computer and failed once deployed. The code is read, not searched as text: `import type`, an import inside a string such as an AI prompt, and an import of a package your app installs all pass.
- `canup actions test` on a package added on CanUp but not installed on your computer says to install it there, or to test with `--remote`, instead of saying to add it again.
- After a deploy, the starting credits point to the action's Credits tab in the dashboard, its current name.
- `canup actions test` on a Python action imports the way CanUp does: a file next to the action, such as `random.py` in `canup/actions/`, can't replace one of Python's modules.
- `canup actions test` runs each local test from a folder of its own, so a stray file in the system's temp folder named like one of Python's modules, such as `json.py`, no longer breaks it. The folder is removed afterwards, also when the test fails or you stop it with Ctrl+C or by closing the terminal. Stopping a test also stops the action, even one that ignores the signal.
- Every request to CanUp has a time limit, an answer that stops halfway included: 60 seconds, and 3 minutes for `canup deploy`. Past it, the command says CanUp didn't answer in time.
- Commands that take an action's name, such as `canup deploy <name>` and `canup actions test <name>`, stop when two files have that action's name, such as `resize.ts` and `resize.py`, and name both. Before, one was picked by extension order.
- `--params` of `canup actions run` and `canup actions test` must be a JSON object, such as `'{"prompt":"hello"}'`, as CanUp requires; anything else, or a file that doesn't exist, is refused before the request with one message.
- `canup init` in a folder inside another app's folder links it to its own app when you pass `--app-id`, and says the outer folder stays linked to its app. Without `--app-id`, it says which app the folder is in. In a folder with no `package.json`, it stops before logging in and says to run it in your Canva app's folder.
- `canup init` no longer mentions a `canup.json` outside the `canup/` folder.
- `canup init` for an app this computer already has a key for, as when you link the same app in a second folder, uses that key instead of creating another, so `canup logout` can still revoke it. New keys are named for the computer and the day, such as "CanUp CLI on my-laptop (2026-12-23)", instead of all being "canup-cli".
- `canup init` takes the address of the app's page in Canva's Developer Portal wherever it takes an app ID. It checks the ID, the name's length (at most 120 characters) and that Canva has the app before it asks to register it, and asks again for an empty, wrong or unknown ID instead of stopping. A `CANVA_APP_ID` in `.env` may be the address too.
- `canup deps add` says how to write a version CanUp can install, with an example, before sending anything: `sharp@latest` is not a version, and a Python package takes an exact one after `==`. Python extras, such as `uvicorn[standard]`, are refused with a message, as CanUp doesn't install them. A package added without a version is listed with the version CanUp installed. `canup deps remove` asks for the package's name alone when given a version, and no longer repeats the package name after its error.
- `canup pull <name>` on an action with no code says it is track only, or has no code yet, instead of "No deployed actions to pull". When your file is in the other language, it says how to take the deployed one or replace it with yours. A deployed TypeScript action is pulled as a `.ts` file, not `.js`, so `canup actions test` runs it.
- Without a terminal, `canup init` asks for `--name` only for an app it will register: an app already in your account keeps its name.
- In a terminal that reports a width of 0 columns, as some scripted terminals and coding agents' terminals do, the CLI's progress lines no longer freeze it: `canup init` used to hang at "Checking the app ID with Canva...".
- `canup stripe connect` can move an app whose teams hold only test subscriptions to another Stripe test account. It says those teams lose their plan in your app and that you'll have to create your paid plans again, with no real money involved, and asks first; `--yes` answers for you without a terminal.
- A command line the CLI can't read ends with where that command's help is, such as "Run `npx @canup/cli actions --help` for help."
- `--help` of `actions test`, `actions run`, `deps add`, `secrets set`, `pull` and `actions logs` shows examples. Every command that takes an action calls it `name`.
- `canup actions new <name>` creates a track-only action, as the dashboard's **New action** does: your app runs the feature and CanUp counts each use. `--language nodejs` or `--language python` creates a code file to deploy instead; without it, the action used to get a Node.js file. `--track-only` still works.
- `canup init` lists your app's icon, Canva's uninstall endpoint and, last, turning on real payments, with the link to the app's Stripe page in the dashboard, under "Before you go live", apart from the next steps, and says the API key is saved in `~/.canup`, not in the project.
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
