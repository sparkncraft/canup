# Go live

Before people can pay for your app, do these five steps in order. The last one is Canva's review, as usual.

## Before you start

- Your app works with test payments, as in [Add CanUp to your app](../quickstart.md) and [Get paid with Stripe](./get-paid-with-stripe.md).
- Your plans, prices and credits are the ones you want to sell. You can change them later too.

## Steps

### 1. Add your app's icon

Your users see it, with your app's name, when they choose a plan and pay. Its main color becomes the color of the buttons they press.

**In the terminal**

```sh
npx @canup/cli icon ./icon.png
```

Use the square PNG or JPG you uploaded to Canva.

> **You should see:**
>
> `✓ Icon updated`
>
> Then `Color` and the color it took from the icon.

**In the dashboard**

Open your app, then **Config** and **General**. Click **Upload icon** and choose the square PNG or JPG you uploaded to Canva.

[Screenshot: Name, icon and color in Config, General: the name, the Upload icon button highlighted, the color, and a preview of what users see.](https://canup.link/screenshots/icon-light.png)

> **You should see:**
>
> Your icon in **What your users see**. Change the color under **Color** if you like.

### 2. Set the uninstall endpoint

When someone uninstalls your app, Canva tells CanUp. CanUp removes their Canva user ID from their usage. If they pay for their team's subscription, it stops renewing, and their billing data is deleted when it ends. If Stripe isn't connected, this happens once you connect it again.

This step is in Canva's Developer Portal, whichever way you work:

1. Open **Your apps**, then your app, then **Webhooks**.
2. Set **App uninstall endpoint** to this, and save:

```url
https://canup.link/canva/uninstall
```

It's the same for every app, and the dashboard shows it in **Config**, **General**. Canva doesn't tell CanUp it's set, so click **Mark as done** in the dashboard's **Get started** list.

### 3. Check what Stripe sends your subscribers

Stripe, not CanUp, emails your subscribers. Open your app, then **Config** and **Stripe**: **Stripe settings to review** links to each setting in your Stripe Dashboard.

- Receipts for successful payments.
- Emails about failed payments and expiring cards.
- A reminder before a free trial ends, if a plan has one.
- Cancellation emails.
- Your icon and color for Stripe's billing page and emails. Stripe's payment page already shows the ones you set in CanUp.

Stripe emails no one about test payments, so you won't see these emails before payments are real.

### 4. Turn on real payments

Only in the dashboard. Do it before you submit your app to Canva: until then, nobody can pay in your released app. `npx @canup/cli status` tells you whether payments are still test.

1. Open your app, then **Config** and **Stripe**. Click **Turn on real payments**.
2. Click **Create a live key with limited access in Stripe**. Stripe opens with the key's name and permissions filled in. Click **Create key** and copy the key.
3. Paste it in **Live key with limited access** and click **Check key**. CanUp lists what will happen.
4. Click **Turn on real payments**, and keep the window open until it finishes. If it stops, you can resume where it left off.

[Screenshot: The Turn on real payments window: the Create a live key with limited access in Stripe button, the Live key with limited access field, Check key, and Turn on real payments.](https://canup.link/screenshots/golive-light.png)

The **Turn on real payments** window.

What happens:

- Your plans are created in your live Stripe account, with the same prices, credits and trial. Archived plans aren't: they're removed from CanUp.
- Test subscriptions stay in your Stripe sandbox and stop counting. Every team starts on Free and subscribes again with a real card.
- Every team's credits start again, and the test subscription history is cleared. Every past run stays listed in **Runs**.
- Coupons and promotion codes aren't copied. Create them again in live mode if you use them.
- If Stripe Tax isn't active in your live account, tax at checkout is turned off.

> **You should see:**
>
> **Real payments are on. Your plans are live in Stripe.** The **Test payments** label in the dashboard is gone. In the terminal, `npx @canup/cli status` shows `Payments: real.`

Your development build and the released one are the same app for Canva, so from now on, subscribing from your development build charges a real card too. Finish your tests before this step: Stripe [doesn't allow testing with real cards](https://docs.stripe.com/testing). If a released app still uses a test key, nobody is charged, and the dashboard warns you on every page.

### 5. Submit your app to Canva

Build your app and submit it in Canva's Developer Portal, as you would without CanUp. Canva's [submission checklist](https://www.canva.dev/docs/apps/submission-checklist/) lists what to check first. Your listing needs a privacy policy: see [Your privacy policy](./privacy-policy.md) for what to say about CanUp.

CanUp's button and status are made to follow Canva's [monetization guidelines](https://www.canva.dev/docs/apps/design-guidelines/monetization-status/): they name your app on credits and plans, show the current plan and how to manage it, and say when credits run out. Where Canva doesn't allow payment links, such as in its iOS app, they ask people to open your app in a web browser instead. Canva reviews your app as a whole.

**To let Canva's reviewer try your paid features** without paying, raise the free credits while your app is in review: see [Set the free credits](./plans-and-credits.md#free). In your submission notes, say which features are paid. Once Canva approves your app, lower the credits again before you release it: they apply to everyone on Free. A paid plan you create meanwhile starts from the raised number, each month: check its credits. A feature you keep for paying teams with `hasPaidPlan` stays closed to the reviewer: create a promotion code for 100% off in Stripe, in live mode once step 4 is done, turn on **Promotion codes** as in [Promotion codes and tax](./get-paid-with-stripe.md#checkout), and put the code in your submission notes. Checkout still asks the reviewer for a card, and charges nothing. Give the coupon a duration of **Once** and a few redemptions, in case Canva reviews again. Once Canva approves your app, cancel the reviewer's subscriptions in Stripe, so their card is never charged.

## Once it's live

Follow how it's used and what it earns in [Analytics](./analytics.md). You can change plans, prices and credits at any time, without releasing a new version of your app.

## Stop using CanUp

1. Stop payments first, so nobody pays for a period your app no longer gives. Open your app, then **Config**, **Stripe** and **Disconnect Stripe**, and keep the box that cancels renewing subscriptions at the end of their current period ticked. Or run `npx @canup/cli stripe disconnect --cancel-subscriptions`. Stripe charges nobody again, nobody can subscribe, and subscribers keep their plan until their period ends, plus up to 3 days. CanUp also removes its webhook from your Stripe account.
2. While your users move to your next version, set every action to **Unlimited** on Free, so nobody runs out: see [Set the free credits](./plans-and-credits.md#free). An action with code on CanUp keeps running, and counts toward your app's runs.
3. Release a version of your app without CanUp. Remove `@canup/ui` and its components and hooks, the stand-in in `jest.setup.ts`, the `canup/` folder, the CanUp note in `AGENTS.md` or `CLAUDE.md`, and the CanUp paragraph in your [privacy policy](./privacy-policy.md#text). In Canva's Developer Portal, clear **App uninstall endpoint**.
4. Once your users have that version, open your app in the [dashboard](https://canup.link/apps), then **Config**, **Danger zone** and **Delete app**. It deletes the app's actions, secrets, API keys, usage and settings from CanUp. Your Stripe products, prices and customers stay in Stripe. Until your users have the new version, keep the app: once it's deleted, the old one shows "This app is no longer available."

To delete your CanUp account with all its apps, open **Account**, then **Delete account**. Stop the renewals of any subscription to your apps first: the dialog does it with **Stop renewals**.
