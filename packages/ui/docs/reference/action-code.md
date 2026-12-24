# Action code

An action with code runs one function on CanUp each time your app calls it, with CanUp's button or `useAction`. This page is what the function gets and what it returns. To add code to an action, see [Run backend code](../guides/run-backend-code.md).

## The file

One file per action, in `canup/actions/`, named after the action: `your-feature.ts` for `your-feature`. `npx @canup/cli actions new <name> --language typescript`, `javascript` or `python` creates it, the TypeScript file with `params` and `context` typed, and `npx @canup/cli deploy` sends it to CanUp.

CanUp runs each action from that one file, so keep all of its code there. `deploy` and `actions test` refuse an action that imports another file of your project, such as `./helpers.js` or `from helpers import shout`. The [packages](./action-code.md#packages) you added are fine.

- **JavaScript**: `.js` or `.mjs`, on Node.js 24.
- **TypeScript**: `.ts` or `.mts`, on Node.js 24. The types are removed before it runs, so write enums, namespaces and constructor parameter properties as plain JavaScript, and import types with `import type`.
- **Python**: `.py`, on Python 3.12.

## handler(params, context)

```js
export async function handler(params, context) {
  return { text: `Hello, ${params.name}` };
}
```

```python
def handler(params, context):
    return {"text": f"Hello, {params['name']}"}
```

- In JavaScript and TypeScript, export a function called `handler`, or export it as default. It can be `async`. The file is a module: `import` and top-level `await` work.
- In Python, `handler` is a plain `def`, not `async def`.

## params

What your app sent: the `params` of `<ActionButton>`, or of `run()` from [`useAction`](./hooks.md#action). An object with string keys and JSON values, and `{}` when the app sent none.

## context

- `userId` (`string`): The Canva user who clicked.
- `brandId` (`string`): Their Canva team. Credits and plans belong to the team.
- `appId` (`string`): Your Canva app's ID.
- `runId` (`string`): This run's ID: the one `actions logs` and **Runs** in the dashboard list it under.

In Python, `context` is a dict: `context["userId"]`. On your computer, `actions test` passes `test-user` and `test-brand`. Change them with `--context '{"userId":"…"}'`.

## What it returns

Any value JSON can carry: an object, an array, a string, a number, `true`, `false` or `null`. Your app gets it in `onSuccess`, or from `run()`. A value JSON can't carry, or one too large, fails the run.

## Secrets

Each secret is an environment variable with the secret's name: `process.env.YOUR_API_KEY` in TypeScript and JavaScript, `os.environ["YOUR_API_KEY"]` in Python. In a JavaScript action, put `import process from "node:process";` at the top, so the lint of Canva's starter kit accepts `process`. Set them as in [Add a secret](../guides/run-backend-code.md#secret).

A name starts with a letter, and has only letters, digits and underscores. Names that start with `AWS_`, `LAMBDA_` or `CANUP_` are refused, and so are a few the runtime uses, such as `PATH` and `NODE_OPTIONS`. On your computer, `actions test` reads your own environment instead.

## Packages

Import the packages you added as in [Add packages](../guides/run-backend-code.md#packages), as you would anywhere else, such as `import { z } from 'zod'` or `import requests`. Node.js and Python's own modules need nothing added.

## What it prints

What the code prints, with `console.log` or `print`, is kept with the run. Read it under **Console** in the run's details in the dashboard, or with `npx @canup/cli actions logs --id` and the run's ID. See [See every run](../guides/run-backend-code.md#runs).

## When it fails

The run fails when the code throws an error, returns a value JSON can't carry, stops, or takes too long. Then:

- Your users see “Couldn't complete that. Please try again.” under the button.
- Your app's `onError` gets `SCRIPT_ERROR`, or `TIMEOUT_ERROR` for a run that took too long. See [Errors](./errors.md).
- Your error's own text never reaches your users' browser: the app's error says “Your action's code failed. See why: npx @canup/cli actions logs --id” and the run's ID. A test run, with `actions run`, `actions test --remote` or **Test** in the dashboard, shows the whole error.
- The error, its stack trace and the output are kept with the run.
- A run that ends in an error doesn't use the user's credit. A run that took too long does.

## What it can't do

- Each run has 256 MB of memory and 35 seconds. See [Limits](../guides/run-backend-code.md#limits) for how many runs CanUp allows at once and each month.
- It can't start processes or threads: `child_process`, `worker_threads` and `cluster` in Node.js, `subprocess`, `os.system` and `os.fork` in Python.
- Don't count on anything kept from one run to the next, in memory or in files.
