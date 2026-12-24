# Analytics

See who opens your app, who uses each feature, how far teams go from opening it to subscribing, and what your app earns. It needs no code: CanUp counts it from the requests CanUp's button and hooks already make, in every version of `@canup/ui`.

## Your app at a glance

Open your app. Until an action has run in Canva or someone has subscribed, **Overview** shows what to do next. Then it shows your numbers for the last 7, 30 or 90 days: pick the period at the top. Click a number to see its chart:

- **MRR**: Monthly recurring revenue: what your subscriptions bring in each month.
- **Active subscribers**: Teams paying for a plan.
- **Opened your app**: People who opened it in Canva. Under it: how many visits they made.
- **Runs**: How many times your actions ran. Under it: the share that failed. Tests aren't counted.

Below them: **From opening to paying** and **Latest from your subscribers**.

**MRR**, **Active subscribers** and **Latest from your subscribers** appear once your app has a paid plan, even before anyone subscribes.

Until every setup step is done, **Overview** also shows the next one at the top. You can hide it.

The money itself, with payouts and refunds, is in your Stripe Dashboard.

## From opening to paying

Also on **Overview**: how far the teams that opened your app went. Each step counts Canva teams, not people, with their share of the teams that opened it. So **Opened your app** can be a different number here than at the top of the page, where it counts people. A team can subscribe without ever running out of credits.

- **Opened your app**: Teams that opened it in Canva. Under it: the visits, and how many people made them.
- **Ran an action**: Teams that used one of your features at least once.
- **Ran out of credits**: Teams that used all their credits for an action.
- **Opened the subscribe page**: Teams that opened the page of your plans. Teams already subscribed aren't counted.
- **Subscribed or started a trial**: Teams that subscribed. Under it: how many did after running out of credits.

Until your app has a paid plan, the block is called **From opening to using** and shows only the first three steps.

## All your apps

**Apps** lists your apps with their numbers for the period you pick. **Opened by** counts the teams that opened each one.

With two or more apps, their numbers are added up at the top once one of them is in use. **Opened your apps** counts people, and someone who opens two of your apps counts in both. Revenue and subscribers leave out apps that take test payments or have Stripe disconnected.

## What's counted

- A visit is one opening of your app in Canva. Closing the app and opening it again within 30 minutes is still the same visit.
- CanUp counts a visit from the first request your app makes to CanUp, which CanUp's button and hooks send as soon as they appear. If your app's first screen uses none of them, someone who opens it and leaves isn't counted.
- Visits in your development build, from `canva apps start`, are left out on their own. If you bundle your app without Canva's starter kit, make sure your bundler replaces `process.env.NODE_ENV`, or your own visits count as real use.
- In **From opening to paying**, runs and the steps after them count only for teams that opened your released app. If you open it from your own team, your runs there count like anyone's.
- In **Runs**, **People** and **Failed**, clicks in your development build count too. Tests from the terminal or the dashboard don't.
- Counting began when this part of CanUp came out. For a period that starts earlier, the block says **Teams, counted since** and the date.
- The record of who opened your app is kept 14 months, and deleted sooner if they remove your app from Canva and you have set the [uninstall endpoint](./go-live.md#uninstall). Daily totals of visits and people stay as long as your app does. So the people over a period and the path to subscribing look back at most 14 months.

## Each feature

Open the action under **Actions**. Its **Overview** shows **Runs**, **People** and **Failed**. If the action has code, it also shows **Usual time**: how long the code usually takes.

The **Runs** tab lists every run, with its error and what your code printed: see [Run backend code](./run-backend-code.md#runs).

## Subscribers

Open your app, then **Subscribers**. At the top, for the period you pick: **New and lost**, **Active subscribers**, **MRR** and **Paid to you**.

Below is every team that has subscribed, including those who left. Search for a name or a billing email, or filter by status and, with two or more paid plans, by plan. The statuses:

- **Payment failed**: Stripe couldn't take their last payment, and they still owe it. Their plan shows the date they keep it until, then **Free plan** until they pay.
- **Ending**: They canceled, and keep the plan until the date shown.
- **On trial**: On a free trial that turns into a paid subscription.
- **Paused**: Their trial ended without a payment method, so the subscription waits for one.
- **Not finished**: They started to subscribe but haven't finished their first payment.
- **Paying**: Paying, and the plan renews.
- **Ended**: The subscription is over, and the team is back on Free. **Never paid** means their first payment never went through.

Teams that never subscribed aren't listed.

## Help one of your users

When someone writes to you about their plan or their credits, search for their billing email in **Subscribers**, then open their row.

[Screenshot: A subscriber opened in Subscribers: their subscription, their credits for your-feature, their recent invoices and their recent activity.](https://canup.link/screenshots/subscriber-light.png)

- Their plan, when it renews or ends, and who in the team subscribed.
- Their credits for each action: used, left, and when they reset.
- Their latest invoices. Each one opens in Stripe.
- What changed and when: subscribed, changed plan, canceled.

To refund or cancel, use your Stripe Dashboard: see [Refunds, cancellations and failed payments](./get-paid-with-stripe.md#changes).

## Delete a team's billing data

If a subscriber asks you to delete their data, open their row and click **Delete billing data**. Stripe has to be connected. CanUp deletes their Stripe customer (billing email, name and payment methods), its copies in CanUp and the links to its invoices.

If their subscription is still running, it stops renewing and their data is deleted when it ends. Their invoices stay in Stripe. CanUp keeps their plan history, invoice amounts and dates, usage and credits. It can't be undone.
