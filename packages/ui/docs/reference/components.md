# Components

`@canup/ui` has three React components for your Canva app. They show your users their credits and their plan, with the links Canva's monetization guidelines ask for.

`npx @canup/cli init` installs the package in your app. It uses the React, App UI Kit and `react-intl` your app already has. After you update it, stop `npm start` and run it again: until then, your app keeps the old version.

```tsx
import { ActionButton, ActionCredits, SubscriptionStatus } from '@canup/ui';
```

## \<ActionButton>

`<ActionButton>` runs an action when it's clicked, and shows the action's credits under it.

```tsx
<ActionButton action="your-feature" onSuccess={runYourFeature} variant="primary">
  Your feature
</ActionButton>
```

### What users see

- **Credits left.** Each click uses one credit, then `onSuccess` runs. On screen:

  ```text
  [ Your feature ] (button)
  Used 1 of 3 Your Canva App credits
  ```
- **Out of credits.** The button is off, and the alert links to your plans. On screen:

  ```text
  [ Your feature ] (button, turned off)
  You're out of Your Canva App credits.
  Get more Your Canva App credits (link)
  ```
- **The run failed.** The next click clears the alert. The reason is in the browser console. On screen:

  ```text
  [ Your feature ] (button)
  Couldn't complete that. Please try again.
  Used 1 of 3 Your Canva App credits
  ```

While the action runs, the button shows a spinner. When the browser is offline, the alert says “Couldn't connect. Check your internet connection and try again.” When CanUp doesn't answer for another reason, it says “Couldn't reach the server. Try again in a moment.”

### Props

- `action` (`string`, required): The action's name, such as `your-feature`.
- `params` (`Record<string, unknown>`): Sent to the action's code, if it has some. See [Action code](./action-code.md).
- `onSuccess` (`(result) => void`): Runs once a click has worked, with what the action's code returned, or `null` for a track-only action. It can be async: the button stays busy until it ends, and if it throws or rejects, shows its error alert and logs the cause. Name the type with `<ActionButton<YourResult>>`: CanUp doesn't check it.
- `onError` (`(error: CanupError) => void`): Runs when the action fails, in place of the alert and the console warning. Not when `onSuccess` fails. `error.code` says why: see [Errors](./errors.md).
- `onStart` (`() => void`): Runs on the click, before the action runs.
- `onSettled` (`() => void`): Runs when the click is done, once `onSuccess` has finished, whether it worked or not.
- `showCredits` (`boolean`): Default `true`. `false` hides the credits under the button. They still show when a click is refused for lack of credits.

It also takes the props of the App UI Kit's `Button`, such as `variant`, `stretch` and `disabled`, but not `onClick`, `loading` or `pressed`: the button sets those itself.

## \<ActionCredits>

`<ActionCredits>` shows how many credits of one action the user has used, and what to do when they run out. `<ActionButton>` already shows it: use it on its own when the credits belong somewhere else in your app.

```tsx
<ActionCredits action="your-feature" />
```

### What users see

- **Credits left.** The word before “credits” is daily, weekly or monthly, or none for credits that never refresh. With a limit of one, the line is singular: “Used 0 of 1 Your Canva App credit”. Numbers follow the user's language. On screen:

  ```text
  Used 2 of 10 Your Canva App monthly credits
  ```
- **Out, not subscribed.** The link opens your plans, once Stripe is connected. On screen:

  ```text
  You're out of Your Canva App credits.
  Credits refresh Jan 7, 2027.
  Get more Your Canva App credits (link)
  ```
- **Out, subscribed.** For a team with a subscription, a paused or unpaid one included. On screen:

  ```text
  You're out of Your Canva App credits.
  Credits refresh Jan 7, 2027.
  Manage Your Canva App subscription (link)
  ```

“Credits refresh” shows only for credits that refresh. For an action without a credit limit, it shows nothing. If the credits can't load, it says “Couldn't load your credits.” with **Try again**. For an action your app doesn't have, usually a mistyped name, it says “This feature isn't available.”

### Props

- `action` (`string`, required): The action's name, such as `your-feature`.

## \<SubscriptionStatus>

`<SubscriptionStatus>` shows the plan the user's team is on, with the link to subscribe or to manage the subscription. Put it once in your app, for example under the button.

```tsx
<SubscriptionStatus />
```

### What users see

- **Free.** No subscription. Until Stripe is connected, nothing shows. On screen:

  ```text
  You're on Your Canva App Free.
  Subscribe to Your Canva App (link)
  ```
- **Subscribed.** If it's canceled, “Subscription ends Jan 7, 2027.” shows under the first line. On screen:

  ```text
  You're subscribed to Your Canva App Pro.
  Manage Your Canva App subscription (link)
  Subscribed as hello@example.com.
  ```
- **Trial.** Until the trial ends and the first payment goes through. If the trial was canceled, “Your subscription won't start after the trial.” shows under the date, which is then the day it ends. On screen:

  ```text
  You're on a trial of Your Canva App.
  Trial ends Jan 7, 2027.
  Manage Your Canva App subscription (link)
  Subscribed as hello@example.com.
  ```
- **Payment problem.** The team keeps the plan until that date, while Stripe tries the payment again. On screen:

  ```text
  There's a problem with your Your Canva App payment.
  Update your card by Jan 7, 2027 to keep your subscription.
  Manage Your Canva App subscription (link)
  Subscribed as hello@example.com.
  ```
- **On hold.** After that date, the team is on the free plan until the payment goes through. A paused subscription reads “…is paused.” and doesn't ask for a payment. On screen:

  ```text
  Your Your Canva App subscription is on hold because a payment is overdue.
  You're on Free.
  Pay what's overdue to get your subscription back.
  Manage Your Canva App subscription (link)
  Subscribed as hello@example.com.
  ```

**Manage Your Canva App subscription** opens Stripe's billing portal for the member who subscribed. Other members of the team get the portal's sign-in page, where whoever has the billing email signs in. See [How subscribers manage their plan](../guides/get-paid-with-stripe.md#manage).

When an out-of-credits alert on the screen already has the link, `<SubscriptionStatus>` leaves its own out. If the plan can't load, it says “Couldn't load billing details.” with **Try again**.

### Props

None.

## All three

- **Your app's name** comes from CanUp, in every line: set it in **Config**, **General**.
- **Language.** They follow your app's language, from its `AppI18nProvider`: English and 17 more, with English for any other. Until Canva has [translated your app](https://www.canva.dev/docs/apps/localization/), it runs in English for everyone, whatever language they use Canva in. To see the components in another language before then, choose it in Canva's Dev Toolkit, under **Preview language**.
- **Live.** A credit used or a plan bought updates every component on the screen, with nothing to set up.
- **Where Canva doesn't allow payment links,** such as in its iOS app, the links give way to “Open this app in a web browser to manage your plan.”
- **If CanUp no longer has your app,** for example after you deleted it, they say “This app is no longer available.”

To draw your own interface instead, use the [Hooks](./hooks.md).

## In tests

The components need Canva and CanUp's server, which tests don't have. With Jest, as in Canva's starter kit, add this to `jest.setup.ts`. In every test, a click on `<ActionButton>` then runs `onSuccess` at once, as if the user had a credit left, and the other two show nothing.

```ts title="jest.setup.ts"
import type { ActionButtonProps } from '@canup/ui';

jest.mock('@canup/ui', () => {
  const { createElement } = jest.requireActual('react');
  const { Button } = jest.requireActual('@canva/app-ui-kit');
  return {
    ActionButton: ({ onSuccess, children, variant, disabled }: ActionButtonProps) =>
      createElement(Button, { variant, disabled, onClick: () => onSuccess?.(null) }, children),
    ActionCredits: () => null,
    SubscriptionStatus: () => null,
  };
});
```

With it, the starter kit's own tests pass as they are. If your app uses the [hooks](./hooks.md), add them to the object too, returning what your tests need.
