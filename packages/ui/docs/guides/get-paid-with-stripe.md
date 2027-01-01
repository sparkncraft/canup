# Get paid with Stripe

People pay you through your own Stripe account, and the money goes straight to you. CanUp makes the checkout, keeps every team's plan in step with Stripe, and gives subscribers a page to manage their plan. You start in test mode, where nobody is charged. Real payments come last, in [Go live](./go-live.md), and your plans move over with them.

## Connect Stripe

Connect Stripe in test mode as in [step 4 of Add CanUp to your app](../quickstart.md#stripe). You need your own Stripe account: [check that Stripe is available in your country](https://stripe.com/global).

- The key has limited access: only the permissions CanUp needs. Real payments take only this kind of key.
- More than one Stripe account? Switch to this app's account in Stripe before you create the key.
- There's nothing else to set up in Stripe. CanUp adds the webhook that keeps subscriptions in step, and sets up the page where subscribers manage their plan.

## What your users see when they pay

- **1. In your app.** A link opens the browser. On screen:

  ```text
  [ Your feature ] (button, turned off)
  You're out of Your Canva App credits.
  Get more Your Canva App credits (link)
  You're on Your Canva App Free.
  ```
- **2. Choose a plan.** With one plan and one price, there's nothing to choose and this page is skipped. On screen:

  ```text
  Choose your plan
  Pro, $5.00 / month, 100 credits
  Studio, $15.00 / month, 500 credits
  ```
- **3. Pay.** On Stripe's page, with your app's name and icon. A page then confirms the subscription, or the free trial. On screen:

  ```text
  Your Canva App
  Subscribe to Pro
  $5.00 per month
  [ Subscribe ] (button)
  ```
- **4. Back in your app.** The new plan and credits show by themselves. On screen:

  ```text
  [ Your feature ] (button)
  Used 0 of 100 Your Canva App monthly credits
  You're subscribed to Your Canva App Pro.
  Manage Your Canva App subscription (link)
  ```

- **A free trial**, if the plan has one, starts at checkout for a team that never subscribed to your app before: Stripe takes the card now and charges it when the trial ends.
- **Where Canva doesn't allow payments**, as in its iOS app, your app asks people to open it in a web browser instead.

## How subscribers manage their plan

**Manage Your Canva App subscription**, in your app, opens Stripe's billing page. CanUp sets it up, so subscribers can:

- cancel: the plan stays until the end of the period they paid for, then the team is back on Free;
- move to another plan: see [what happens to the price and the credits](./plans-and-credits.md#several);
- update their card and see their invoices;
- change their billing email, address and tax ID.

The person who subscribed goes straight in. Anyone else in the Canva team gets Stripe's sign-in page, where whoever has the billing email gets a link. The link to this page is in `<SubscriptionStatus />`: Canva's review asks apps for a way to manage the plan, so keep it in your app.

## Promotion codes and tax

These are in the dashboard only. Open your app, then **Config** and **Stripe**. Under **Checkout**:

- **Promotion codes** lets people enter a code you created in Stripe.
- **Stripe Tax** has Stripe work out the tax: the payment page asks for a billing address, and businesses can enter a tax ID. Set up Stripe Tax in your Stripe account first.

Both apply to payments from then on: subscriptions already sold keep what they had.

Prices are set and recorded in US dollars. If [Adaptive Pricing](https://docs.stripe.com/payments/currencies/localize-prices/adaptive-pricing) is on in your Stripe account, Stripe may show buyers the price in their own currency at checkout. You can turn it off in Stripe's payment settings.

## Refunds, cancellations and failed payments

Handle them in your Stripe Dashboard, as you normally would. Stripe tells CanUp about every change, and your app follows.

- **Cancel** a subscription, and the team is back on Free when it ends.
- **Refund** a payment, and the subscription carries on. Cancel it too if the team shouldn't keep the plan.
- **When a renewal fails**, the team keeps the plan, and the credits of the new period, for up to 14 days while Stripe retries (when the first payment after a trial fails, only what is left of the trial's credits), and your app shows them the date to update their card by. If it's still unpaid then, the team is back on Free until it's paid, and your app tells them that paying what's overdue brings the plan back, as it does until Stripe's last retry.
- **After Stripe's last retry**, choose **Cancel the subscription** in Stripe's [failed payment settings](https://dashboard.stripe.com/settings/billing/automatic): the team is back on Free and can subscribe again from your app. Paying the cancelled subscription's last invoice no longer brings the plan back, so void that invoice in Stripe, and nobody pays it for nothing. With **Mark the subscription as unpaid**, Stripe keeps each later invoice as a draft that the team can't pay from the billing page, so they may not get the plan back on their own.

Each team's plan, invoices and credits are in **Subscribers**. If the connection to Stripe breaks, **Config**, **Stripe** says what's wrong and how to fix it, and so does `npx @canup/cli stripe status`.
