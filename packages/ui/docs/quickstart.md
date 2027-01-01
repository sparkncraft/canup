# Add CanUp to your app

Add a button to your Canva app that people can use a few times for free, then subscribe to use more. Its feature can run in your app or on CanUp. You test the whole flow, payment included, without real money.

**Using an AI agent?** Paste this, and it does the steps for you.

```text
Add CanUp to my Canva app: run `npx @canup/cli next` in its folder and do what it says. Show me your plan before you change anything.
```

It stops when a step needs you: signing in or creating a free account, Stripe, the paid plan, and trying the app in Canva. [Build with an AI agent](./build-with-ai.md) has more.

## Before you start

- A Canva app made from Canva's [starter kit](https://github.com/canva-sdks/canva-apps-sdk-starter-kit), with its `CANVA_APP_ID` in `.env`. No Canva app yet? Create one with Canva's [quickstart](https://www.canva.dev/docs/apps/quickstart/) first.
- Node.js 22.13 or later, but not 23.
- For steps 4 to 6, a Stripe account. Test mode is enough.

The names and numbers on this page are examples: `your-feature`, `Pro`, the price and the credits. Use your own, and keep the same action name in every step.

---

## Count free uses (No Stripe needed)

### 1. Link your app

**In the terminal**

Are you a coding agent? Run `npx @canup/cli next` instead of following this page: it gives one step at a time, with the code and the links.

In your app's folder, run:

```sh
npx @canup/cli init
```

It opens your browser to sign in or create a free account, and waits up to 10 minutes: keep it running until you click **Authorize**. Then it takes your app's name from Canva if it can, or asks for it: your users see that name next to their credits. Next, it installs `@canup/ui`, CanUp's components, with your package manager. Last, it offers a short note in `AGENTS.md` or `CLAUDE.md`, so coding agents read CanUp's current docs: see [The CanUp note](./build-with-ai.md#note).

> **You should see:**
>
> `✓ App linked to CanUp`, then `✓ Installed @canup/ui`

If the install fails, `init` shows why and puts the command to run first in its next steps.

**In the dashboard**

In the [dashboard](https://canup.link/apps), click **Register Canva app**. Paste your app's ID from Canva's Developer Portal and give it a name: your users see that name next to their credits. Then click **Register app**.

[Screenshot: The Register Canva app window in the CanUp dashboard, with the app ID and the name Your Canva App filled in.](https://canup.link/screenshots/register-light.png)

In your app's folder, add CanUp's components:

```sh
npm install @canup/ui
```

> **You should see:**
>
> **Canva app registered**, and your app in the dashboard.

To do a later step in the terminal, run `npx @canup/cli init` once first. It finds the app you registered and links this folder to it.

### 2. Create an action

An action is one feature that CanUp counts. Every action starts with 3 free credits for each team, in total: they don't come back each month. To change that, open the action in the dashboard, then **Credits**.

Choose where the feature runs:

- **In your app**, as most features do. The action is **track only**: CanUp counts the clicks. Follow this step.
- **On CanUp**, when it needs a server, for example to call an AI model with a secret key. Do steps 1 to 5 of [Run backend code](./guides/run-backend-code.md#steps) instead: they create the action with its code. Then come back for step 3.

**In the terminal**

```sh
npx @canup/cli actions new your-feature
```

> **You should see:**
>
> `✓ Created your-feature on CanUp (track only)`

**In the dashboard**

Open your app, then **Actions** and **New action**. Name it `your-feature`, leave the type on **Track only**, then click **Create action**.

[Screenshot: The Create action window, with the name your-feature and the type Track only.](https://canup.link/screenshots/action-light.png)

> **You should see:**
>
> The page of `your-feature`, marked **Track only**.

### 3. Add the button

Put the button where your feature's button was, and the plan status under it. Keep your button's label and props such as `variant` and `disabled`. `onClick` becomes `onSuccess`, and `loading` and `pressed` go: the button sets those itself.

```tsx
import { ActionButton, SubscriptionStatus } from '@canup/ui';

<ActionButton
  action="your-feature"
  onSuccess={runYourFeature}
  variant="primary"
  stretch
>
  Your feature
</ActionButton>
<SubscriptionStatus />
```

For an action with code on CanUp, add `params` as in [Use the result in your app](./guides/run-backend-code.md#button). For a track-only one, each click uses one credit, then `onSuccess` runs your feature: if your feature then fails, the credit stays used. When your feature can't run, for example with nothing selected, turn the button off with `disabled`, so nobody spends a credit for nothing.

Run `npm start` and open your app in Canva's preview. `<SubscriptionStatus>` stays empty until you connect Stripe in step 4.

In Chrome, click **Allow** when it asks to let Canva reach your local network. If the panel stays blank, turn local network access on from the icon in the address bar: see [Canva's preview guide](https://www.canva.dev/docs/apps/previewing-apps/). Brave [blocks local apps without asking](https://brave.com/privacy-updates/27-localhost-permission/): allow localhost access for Canva in Brave's site settings, or preview in Chrome.

> **You should see:**
>
> - When the app opens, on screen:
>
>   ```text
>   [ Your feature ] (button)
>   Used 0 of 3 Your Canva App credits
>   ```
> - After three clicks, on screen:
>
>   ```text
>   [ Your feature ] (button, turned off)
>   You're out of Your Canva App credits.
>   ```

If your app has tests, as the starter kit does, give them a stand-in for CanUp: see [In tests](./reference/components.md#tests).

---

## Take a test payment

### 4. Connect Stripe

Use Stripe's test mode: nobody is charged.

**In the terminal**

```sh
npx @canup/cli stripe connect
```

It prints two links to Stripe. Open **Test key**: Stripe opens with the key's name and permissions filled in. Click **Create key**, copy the key and paste it in the terminal.

> **You should see:**
>
> `✓ Stripe connected in test mode`

**In the dashboard**

Open your app, then **Config** and **Stripe**. Click **Create a test key**: Stripe opens with only the permissions CanUp needs. Click **Create key**, copy the key, paste it, then click **Connect in test mode**.

[Screenshot: The Stripe page in Config, with Create a test key highlighted and a test key pasted.](https://canup.link/screenshots/stripe-light.png)

> **You should see:**
>
> **Stripe connected**

### 5. Create a paid plan

In the [dashboard](https://canup.link/apps), open your app, then **Plans**:

1. **New plan**, give it a name such as `Pro`, then **Create plan**. The plan opens on **Edit**.
2. Under **Credits**, set the credits a subscriber gets each month for `your-feature`, such as `100`. Then click **Save changes**.
3. Click **Add price**, leave **Monthly**, enter an amount such as `5`, and click **Add price** in the window. The price saves at once and puts the plan on sale in your app.

[Screenshot: The Pro plan's Edit page: Credits with your-feature at 100 per month, and Prices with the Add price button highlighted.](https://canup.link/screenshots/plan-light.png)

> **You should see, back in Canva, once the 3 free credits are used:**
>
> On screen:
>
> ```text
> [ Your feature ] (button, turned off)
> You're out of Your Canva App credits.
> Get more Your Canva App credits (link)
> You're on Your Canva App Free.
> ```

### 6. Pay with a test card

Click **Get more Your Canva App credits**, or **Subscribe to Your Canva App** if you still have free credits, and let Canva open the page. On Stripe's payment page, use the card `4242 4242 4242 4242` with any future date and any CVC.

> **You should see, back in Canva:**
>
> On screen:
>
> ```text
> [ Your feature ] (button)
> Used 0 of 100 Your Canva App monthly credits
> You're subscribed to Your Canva App Pro.
> Manage Your Canva App subscription (link)
> ```

## Next

- [Plans and credits](./guides/plans-and-credits.md): Free credits, more plans, yearly prices.
- [Run backend code](./guides/run-backend-code.md): Give an action code that runs on CanUp, with your secrets.
- [Go live](./guides/go-live.md): Real payments, then Canva's review.
