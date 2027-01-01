# Introduction

CanUp runs what your Canva app can't run inside Canva: credits, payments, backend code and analytics.

Each feature of your app is an action. Your app runs it with CanUp's button or a hook, and CanUp counts it. You choose, for each action, whether it uses credits and whether its code runs on CanUp.

**Start here:** [Add CanUp to your app](./quickstart.md)

A button with a few free uses, then a test payment, in six steps.

## What your users see

Your feature's button becomes CanUp's button, and each click uses one credit. Your users don't create an account: CanUp knows them from Canva.

- **Credits left.** The click uses one, and your feature runs. On screen:

  ```text
  [ Your feature ] (button)
  Used 1 of 3 Your Canva App credits
  ```
- **None left.** The button stops and offers more. On screen:

  ```text
  [ Your feature ] (button, turned off)
  You're out of Your Canva App credits.
  Get more Your Canva App credits (link)
  You're on Your Canva App Free.
  ```

From there they choose a plan and pay on Stripe's page, into your Stripe account: see [Get paid with Stripe](./guides/get-paid-with-stripe.md#paying).

## What CanUp covers

**Credits and payments**

Credits limit how often each Canva team uses a feature. Everyone gets some for free, and a paid plan gives more, with checkout in your own Stripe account. You set credits, plans and prices in the dashboard and change them at any time, without a new version of your app.

[Plans and credits](./guides/plans-and-credits.md) [Get paid with Stripe](./guides/get-paid-with-stripe.md)

**Run backend code**

Canva runs only your app's interface. When a feature needs a server, for example to call an AI model with a secret key, you write one function and CanUp runs it each time your app calls the action, with the Canva user already checked. There's no server for you to look after.

[Run backend code](./guides/run-backend-code.md)

**Analytics**

Who opens your app, who uses each feature, and how far teams go from opening it to subscribing, with errors, subscribers and revenue. It needs no code.

[Analytics](./guides/analytics.md)

Use one part or all of them. Credits work without a paid plan, to keep free use in check. An action can run code on CanUp without using credits: set its credits to Unlimited.

## The words you'll see

- **Action**: One feature that CanUp counts, such as “remove background”. Your app runs it with CanUp's button or a hook. Its code runs in your app (track only) or on CanUp.
- **Credits**: How many times a Canva team can use an action. Everyone in the team shares them. They refresh every day, week or month, or never, and can be Unlimited.
- **Plan**: What someone gets: credits for each action and, for a paid plan, a price. Every app starts with a free plan.
- **Subscriber**: A Canva team that pays for a plan. One subscription covers everyone in the team.

## Terminal or dashboard

Most steps work both ways, and each one shows both: choose **Terminal** or **Dashboard** on the step. You can mix them. Before your first step in the terminal, run `npx @canup/cli init` once in your app's folder: it links the folder to your app, even one you registered in the dashboard.

**In the terminal or the dashboard**

- Link your app
- Create actions
- Write, test and deploy backend code
- Secrets and packages
- Connect Stripe
- Your app's icon

**Only in the dashboard**

- Plans, prices and credits
- Subscribers
- Analytics

The terminal is quicker to copy, and it's what an AI agent uses. The dashboard shows everything in one place.

## What CanUp doesn't do

- It doesn't host or review your app. You build it and submit it to Canva as usual.
- It isn't the seller. Your users pay you, into your Stripe account, and Stripe sends the receipts. CanUp doesn't email your users.
- It doesn't sell one-time purchases. A paid plan is a monthly or yearly subscription.
- It doesn't share a subscription between apps. Each app has its own plans.
