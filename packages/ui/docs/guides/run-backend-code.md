# Run backend code

Canva runs only your app's interface. When a feature needs a server, for example to call an AI service with a secret key, you write one function and CanUp runs it each time your app calls the action, with CanUp's button or `useAction`. CanUp checks the Canva user and their credits first. There's no server for you to set up or look after.

## Before you start

- Your app linked to CanUp: step 1 of [Add CanUp to your app](../quickstart.md). For the terminal steps, that's `npx @canup/cli init` in your app's folder.
- Coming from step 2 of that page, steps 1 to 5 below create the action with its code. For an action that's already track only, the same steps give it code, and its credits and plans stay as they are.

An action with code uses credits like any other: each team gets 3 free ones to start. To run its code without charging anyone, set its credits to **Unlimited** in **Credits**: see [Plans and credits](./plans-and-credits.md).

## Add code to an action

### 1. Create the function

**In the terminal**

```sh
npx @canup/cli actions new your-feature --language typescript
```

It creates `canup/actions/your-feature.ts`, with a function called `handler` whose `params` and `context` are typed. Use `--language javascript` for `your-feature.js`, or `--language python` for `your-feature.py`.

> **You should see:**
>
> `✓ Created your-feature`

**In the dashboard**

Open your app, then **Actions**, `your-feature` and **Code**. Choose **JavaScript/TypeScript** or **Python**.

[Screenshot: The Code tab of your-feature: Add code to your-feature, with Python and JavaScript/TypeScript to choose from, and JavaScript/TypeScript highlighted.](https://canup.link/screenshots/addcode-light.png)

For a new action, choose the language as its **Type** in **New action**.

> **You should see:**
>
> The editor, with a function called `handler`.

### 2. Write the code

The function receives what your app sends in `params`. What it returns goes back to your app. For example, to send a prompt to an AI service with your key:

```ts
/** What your app sends: the `params` of <ActionButton> or of run(). */
interface Params {
  prompt: string;
}

export async function handler(params: Params) {
  const response = await fetch('https://api.example.com/generate', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.YOUR_API_KEY}` },
    body: JSON.stringify({ prompt: params.prompt }),
  });
  const { text } = (await response.json()) as { text: string };
  return { text };
}
```

`api.example.com` stands for the service you use. In the dashboard, paste the code into the editor.

In JavaScript, leave out the types, `export async function handler(params)`, and put `import process from "node:process";` at the top so the lint of Canva's starter kit accepts `process`. In Python, the function starts with `def handler(params, context):` and reads the key with `os.environ["YOUR_API_KEY"]`. `context` says who clicked: `userId`, and `brandId` for their Canva team. All of it is in [Action code](../reference/action-code.md).

### 3. Add your key as a secret

Secrets stay on CanUp: your app and your users never see them. Every action of the app can read them.

**In the terminal**

```sh
npx @canup/cli secrets set YOUR_API_KEY
```

It asks for the value.

> **You should see:**
>
> `✓ Secret YOUR_API_KEY set.`

**In the dashboard**

Open your app, then **Config** and **Secrets**. Click **Add secret**, enter the name `YOUR_API_KEY` and paste the value, then click **Add secret**.

[Screenshot: The Add secret window, with the name YOUR_API_KEY, a hidden value, and the Add secret button highlighted.](https://canup.link/screenshots/secret-light.png)

> **You should see:**
>
> `YOUR_API_KEY` in the list of secrets.

### 4. Test it

A test runs your code on CanUp, with your secrets, and uses no credits. What's deployed doesn't change.

**In the terminal**

```sh
npx @canup/cli actions test your-feature --remote --params '{"prompt":"Hello"}'
```

Without `--remote`, it runs on your computer, where your CanUp secrets aren't available.

> **You should see:**
>
> `✓ Test passed`
>
> Then `Returned:` and what `handler` returned.

**In the dashboard**

In **Test parameters**, beside the editor, enter `{ "prompt": "Hello" }`. Then click **Test**.

[Screenshot: The code editor with the example handler, and the Test button highlighted next to Deploy.](https://canup.link/screenshots/test-light.png)

> **You should see:**
>
> What `handler` returned, beside the editor, or the error if it failed.

### 5. Deploy it

**In the terminal**

```sh
npx @canup/cli deploy
```

It deploys every action in `canup/actions` that changed.

> **You should see:**
>
> `✓ Deployed your-feature`

**In the dashboard**

Click **Deploy**, next to **Test**.

> **You should see:**
>
> **Deployed successfully**

What you deploy runs for every user of your app at once, so a fix to an action's code needs no new version of your app. A change to your app's own code reaches users only in a new version you submit to Canva.

### 6. Use the result in your app

Send what the function needs in `params`. Once the run has worked, `onSuccess` gets what the function returned:

```tsx
<ActionButton
  action="your-feature"
  params={{ prompt }}
  onSuccess={showResult}
  variant="primary"
  stretch
>
  Your feature
</ActionButton>
```

Here `prompt` is what someone typed in your app, and `showResult` is your own function: it receives `{ text }`.

Each click checks a credit, runs your code on CanUp, then calls `onSuccess`. Your users see the same button and credits as before.

> **You should see, in Canva:**
>
> Click the button: your app shows the text the service sent back.

If the code fails, the button shows **Couldn't complete that. Please try again.** Your browser's console gives the command that shows why, with the run's ID, and **Runs** lists the run. The error's own text never reaches your users. A run that ends in an error doesn't use the credit. A run that takes longer than 35 seconds does.

## See every run

**In the terminal**

```sh
npx @canup/cli actions logs your-feature
```

It lists the latest runs. `actions logs --id` and a run's ID show its error and what it printed.

**In the dashboard**

Open the action, then **Runs**. Each run shows whether it worked, how long it took, and where it came from: your Canva app, or a test. Open one to see its error and what it printed.

Tests are listed too, but they never use credits.

## Add packages

To import a package, add it once. Every action in the same language shares it.

**In the terminal**

```sh
npx @canup/cli deps add zod
```

JavaScript packages come from npm, Python ones from PyPI. If your actions use both languages, add `--language python`, or `--language typescript` or `javascript`, which share one set of packages.

The package is installed on CanUp, not in your project. For your editor and TypeScript to find it, install it in your project too, as a dev dependency: `npm install --save-dev zod`.

**In the dashboard**

Open your app, then **Config** and **Packages**. Click **Add packages** under the language, enter the names, then click **Install**.

## Terminal and dashboard together

You can change the same action in both. After a change in the dashboard, `npx @canup/cli pull` brings it into your folder, unless you changed the same file too: `npx @canup/cli pull --diff` then shows the difference. `deploy` never replaces a change made in the dashboard: it stops and tells you what to run.

## Limits

Each run has 256 MB of memory and 35 seconds. A run that takes longer stops, and your app gets `TIMEOUT_ERROR`. A run that takes too long, runs out of memory or stops before it returns keeps only the last 4 KB of what it printed.

- **10 runs at once** for your app, and **3** for one user. Past that, a click gets `APP_CONCURRENCY_EXCEEDED`: it works again when a run ends.
- **60 runs a minute** for one user, counting every action, with code or without. Past that, a click gets `RATE_LIMITED`, and its `message` says how long to wait.
- **100,000 runs a month** for your app, counted from the day you added it. Failed runs, runs that took too long and tests count too. We email you when your app reaches 80% of the limit, and again when it reaches the limit. After that, runs of code get `APP_MONTHLY_CAP_EXCEEDED` until the next month starts, and your users see “This app is temporarily unavailable.” Actions without code never count, and they keep working.
- **500,000 runs in a calendar month** for your account, once you delete or transfer an app that month. The runs of that app still count.

If your app needs more, [write to us](https://canup.link/#contact): we can raise the monthly limit for your app.
