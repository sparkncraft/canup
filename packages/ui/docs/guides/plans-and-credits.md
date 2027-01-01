# Plans and credits

Choose how many free uses people get, sell paid plans, and change both at any time. It all happens in the dashboard, and changes reach your app without a new version.

## Set the free credits

Every app has a free plan, called Free. Everyone starts on it.

1. In the [dashboard](https://canup.link/apps), open your app, then **Plans**, **Free** and **Edit**.
2. Under **Credits**, give each action a number and a period: **per day**, **per week**, **per month** or **in total**. Or tick **Unlimited**. The number goes from 1 to 1,000,000, so every action gives at least one free use.
3. Click **Save changes**.

[Screenshot: One row of Credits: your-feature, 3, in total, and an Unlimited box.](https://canup.link/screenshots/quota-light.png)

One row of **Credits**.

A new action starts at 3 in total on Free. In total means once per team, ever: subscribing and then cancelling doesn't give them back.

## Add a paid plan

[Connect Stripe](../quickstart.md#stripe) first. Until then, **Plans** shows **Connect Stripe** in place of **New plan**.

1. In **Plans**, click **New plan**, give it a name, then **Create plan**. The plan opens on **Edit**.
2. Fill in **Description** and **Marketing features**. People read them when they choose a plan.
3. Under **Credits**, set the credits for each action. A new plan starts with what the plan before it gives, and at least what Free gives, with 10 a month as the least. Its credits always renew, because a subscription does: 20 in total on Free starts it at 20 a month, so check the number if you raised Free's for a while, as for Canva's review. A paid plan that gives an action less than Free says so in **Plans** and on **Edit**: people who pay for it would get fewer credits than those who don't. So does one that gives credits in total: a subscriber gets them once, and no more when the plan renews.
4. Click **Add price** and choose **Monthly** or **Yearly** and an amount in US dollars. The price saves at once and puts the plan on sale in your app.
5. If you want a trial, fill in **Free trial (days)**. Only a team's first subscription to your app gets it.
6. Click **Save changes**.

> **To check it:**
>
> In **Plans**, click **See what your users see**. It shows the page your users see when they choose a plan, and nothing there charges anyone.

## Offer more than one plan

With more than one paid plan or price, people see this page before they pay:

[Screenshot: The plan page: Choose your plan, with Pro at $5.00 a month and 100 credits, and Studio at $15.00 a month and 500 credits.](https://canup.link/screenshots/choose-light.png)

Two plans, Pro and Studio, as an example.

In **Plans**, drag your paid plans into order of price, cheapest first. A move to a later plan counts as an upgrade:

Free → Pro ($5 / month) → Studio ($15 / month)

Free is always first. Moving to the right is an upgrade.

- An upgrade is paid at once, for the difference, and the new plan's credits apply at once: what the team already used in the current period still counts.
- A downgrade starts at the end of the period, and what the team used on the higher plan still counts.

Subscribers change plan from **Manage Your Canva App subscription**, in your app.

## Keep a feature for paying teams

Every action gives at least one free use on Free, so credits alone can't keep a feature for paying teams. To show it only to them, read `hasPaidPlan` from [`useSubscription`](../reference/hooks.md#subscription), and offer the plans to everyone else:

```tsx
const { hasPaidPlan, canOpenBilling, openBilling } = useSubscription();

if (!hasPaidPlan) {
  return canOpenBilling ? (
    <Button variant="secondary" onClick={() => openBilling().catch(showError)}>
      Subscribe to use your feature
    </Button>
  ) : null;
}
return (
  <ActionButton action="your-feature" onSuccess={runYourFeature}>
    Your feature
  </ActionButton>
);
```

- `hasPaidPlan` is `true` on every paid plan. To tell paid plans apart, compare `planName`. Renaming a plan in the dashboard changes `planName` at once, while your released app keeps the old name until its next version.
- The check runs in your app only: CanUp doesn't refuse an action on Free, and the action's code doesn't receive the team's plan.
- For Canva's review, give the reviewer a way in: see [Submit your app to Canva](./go-live.md#submit).

## Change prices and credits

- **Prices** can't be edited. Add the new one, then archive the old one: subscribers keep the price they have, and new ones get the new price.
- **Credits** change at once for everyone on the plan. Before you save lower ones, the dashboard shows how many teams are on the plan.
- To set one action's credits on every plan at once, open the action in **Actions**, then **Credits**.

## How credits work

- **Teams share them**: Credits and subscriptions belong to a Canva team: everyone in it shares the credits, and one subscription covers them all.
- **Each team has its own dates**: On a paid plan, credits refresh on the subscription's billing date, so every payment brings new ones, the first after a trial too: until that one succeeds, the team keeps what is left of the trial's. A move to a yearly price starts them again at once. On Free, a period starts at the team's first use. A period lasts a day, a week or a month. When credits run out, your app shows the date they refresh.
- **Yearly prices still refresh**: A yearly price with 500 credits a month gives 500 every month, on the billing day, not 500 for the whole year.
- **Each action counts alone**: Every run from your app uses one credit of its own action. Two actions can't share one count, and you can't give one team more credits than its plan gives.
- **Subscribing starts fresh**: Uses on Free don't count against a paid plan, and credits a paid plan gives in total count the uses since the subscription started. When a subscription ends, the team is back on Free. What it used on the paid plan counts toward the credits Free gives in total.
