# Get paid with Stripe

People pay you through your own Stripe account, and the money goes straight to you. CanUp makes the checkout, keeps every team's plan in step with Stripe, and gives subscribers a page to manage their plan. You start in test mode, where nobody is charged. Real payments come last, in [Go live](./go-live.md), and your plans move over with them.

## Connect Stripe

Already done in [Add CanUp to your app](../quickstart.md)? Skip to the next section.

**In the terminal**

```sh
npx @canup/cli stripe connect
```

It prints two links, **Test key** and **Live key**. Open **Test key**: Stripe opens with the key's name and permissions filled in. Click **Create key**, copy the key and paste it in the terminal.

> **You should see:**
>
> `✓ Stripe connected in test mode`

**In the dashboard**

Open your app, then **Config** and **Stripe**. Click **Create a test key**: Stripe opens with the key's name and permissions filled in. Click **Create key**, copy the key, paste it, then click **Connect in test mode**.

[Screenshot: The Stripe page in Config, with Create a test key highlighted and a test key pasted.](https://canup.link/screenshots/stripe-light.png)

> **You should see:**
>
> **Stripe connected**

- The key has limited access: only the permissions CanUp needs. Real payments take only this kind of key.
- More than one Stripe account? Switch to this app's account in Stripe before you open the link.
- There's nothing else to set up in Stripe. CanUp adds the webhook that keeps subscriptions in step, and sets up the page where subscribers manage their plan.

## What your users see when they pay

1. In your app, they click **Subscribe to Your App** or, when their credits run out, **Get more Your App credits**. Canva opens the next page in their browser.
2. If you sell more than one plan or price, they choose one here. With one plan and one price, they skip this page.

[Screenshot: The plan page: Choose your plan, with Pro at $5.00 a month and 100 credits, and Studio at $15.00 a month and 500 credits.](https://canup.link/screenshots/choose-light.png)

Two plans, Pro and Studio, as an example.

3. They pay on Stripe's payment page, which shows your app's name and icon. If the plan has a free trial and the team never subscribed to your app before, the trial starts: Stripe takes the card now and charges it when the trial ends.
4. A page confirms it: **You're subscribed**, or **Your free trial has started**. Back in Canva, your app shows the new plan and credits by itself.

Where Canva doesn't allow payments, as in its iOS app, your app asks them to open it in a web browser instead.

> **To try it:**
>
> In **Plans**, click **See what your users see** to see the plan page. To go all the way, subscribe from your app in Canva and pay with the test card `4242 4242 4242 4242`, any future date and any CVC.

## How subscribers manage their plan

**Manage Your App subscription**, in your app, opens Stripe's billing page. CanUp sets it up, so subscribers can:

- cancel: the plan stays until the end of the period they paid for, then the team is back on Free;
- move to another plan: an upgrade is charged at once, for the difference, and what they already used in the current period still counts; a downgrade starts at the end of the period;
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
