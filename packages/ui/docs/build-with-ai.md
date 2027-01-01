# Build with an AI agent

A coding agent can add CanUp to your app for you. It runs the commands and writes the code, and it stops when a step needs you.

## Before you start

- A coding agent that runs commands in your app's folder and reads web pages, such as Claude Code, Codex or Cursor.
- What [Add CanUp to your app](./quickstart.md) asks for: your Canva app with its `CANVA_APP_ID` in `.env`, Node.js, and a Stripe account.

## Steps

### 1. Give your agent the prompt

Open your agent in your app's folder and paste:

```text
Add CanUp to my Canva app: run `npx @canup/cli next` in its folder and do what it says. Show me your plan before you change anything.
```

The prompt has your agent run `npx @canup/cli next`, which gives it one step at a time. The first is to read your app and send you its plan, before it changes anything. Then it runs the commands and writes the code itself, and stops for the steps that need you. If it stops halfway, paste the prompt again, in a new session too: it goes on from where your app is.

> **You should see:**
>
> One message with your agent's plan: which feature becomes an action, whether it needs a server, so its code runs on CanUp, for example to keep an API key out of your app, whether it uses credits, your app's name as your users will see it, and the steps you'll do yourself. Reply OK, or say what to change.

### 2. Do the steps that need you

Once you say OK, your agent runs the commands and writes the code. It stops for you to sign in. When its part is done, it tells you what it changed and sends you the other steps in one message:

- Sign in to CanUp, or create a free account, in your browser. Then click **Authorize**. Use the link your agent sends you, on the computer it runs on: it works for an hour. An agent that runs in the cloud can't sign you in this way: use one that runs on your own computer.
- [Connect Stripe](./quickstart.md#stripe), in the dashboard or in your own terminal, so the key stays out of the chat.
- [Create the paid plan](./quickstart.md#plan), in the dashboard. Plans are only there.
- [Try your app in Canva](./quickstart.md#pay) and pay with a test card.

If an action of yours needs a secret, such as an API key, set it yourself too, as in [Add a secret](./guides/run-backend-code.md#secret).

> **You should see:**
>
> In Canva, after the test payment: **You're subscribed to Your Canva App Pro.** under your button.

## The CanUp note in AGENTS.md

Agents read a file such as `AGENTS.md` or `CLAUDE.md` at the start of each session. `npx @canup/cli next` and `init` add this note to your project's `AGENTS.md`, or to `CLAUDE.md` if that's the only one it has, so every session reads CanUp's docs before it touches CanUp code:

```md
<!-- BEGIN:canup -->
## CanUp

This Canva app uses CanUp for credits, payments, backend code and analytics (`@canup/ui` and the `canup/` folder). CanUp is newer than your training data: before you write or change CanUp code, read the page you need in `node_modules/@canup/ui/docs/`, starting from its `llms.txt`. Those docs match the version installed here. If the folder is missing, use ./llms.txt; adding `.md` to a page's URL gives its Markdown.

- I sign in to CanUp, connect Stripe, and set plans, prices and secrets myself. Never ask me for a Stripe key or a secret in the chat.
- Ask me before you deploy. `deploy` publishes only the code in `canup/actions/`, to every user at once; a change to the app's own code reaches users only in a new version submitted to Canva.
<!-- END:canup -->
```

- In a terminal, `init` asks first. `next` doesn't ask: your agent's plan says it will add the note.
- When your project has both, the note goes in `CLAUDE.md` too, unless it imports `AGENTS.md`: Claude Code reads only `CLAUDE.md`.
- Running `init` again keeps the note between its two markers up to date, and leaves the rest of the file alone.
- To leave those files alone, run `npx @canup/cli init --no-agents-md` yourself before you give your agent the prompt.

## These docs, for agents

- **In your project**: `@canup/ui` brings these docs as Markdown in `node_modules/@canup/ui/docs/`, for the version you installed, starting from its `llms.txt`. The note above points there. Nothing in that folder reaches your app's bundle.
- `canup.link/llms.txt`: what to do to add CanUp, and every page with a line about it.
- `canup.link/llms-full.txt`: every page in one file.
- **A page's Markdown**: add `.md` to the page's address, as in `canup.link/docs/quickstart.md`. An agent that asks for Markdown, with the header `Accept: text/markdown`, gets it at the page's own address too.

## Next

- [Add CanUp to your app](./quickstart.md): The steps your agent follows.
- [CLI](./reference/cli.md): Every command your agent can run.
