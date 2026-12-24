# Your privacy policy

Canva asks every public app for a link to its [privacy policy](https://www.canva.dev/docs/apps/app-listing-guidelines/app-urls/). CanUp handles some of your users' data for your app, so your policy should say so. Here is what CanUp keeps, where and for how long, and a paragraph to adapt. It isn't legal advice.

## Who is responsible

For your users' data, you are the controller, who decides what it's for, and CanUp is your processor, which handles it for you: CanUp uses it only to run CanUp for your app. One exception: CanUp records each subscription's Canva team ID, plan and amount in its own product analytics, and is responsible for that part itself.

CanUp's [Terms](https://canup.link/terms) ask your privacy policy to say that you use CanUp as your processor and that payments go through your Stripe account. Their Annex A is the data processing agreement. CanUp's [privacy policy](https://canup.link/privacy) lists the providers it uses and where they store data.

## What CanUp keeps about your users

- **Canva IDs**: The Canva user ID and team ID of each person who uses your app, which Canva gives your app. Canva doesn't give CanUp their name or email.
- **Use of your app**: When they open it, which features they use, when they run out of credits and when they open the page of your plans.
- **Subscriptions**: For a team that subscribes: its plan, the subscription's status, its invoices, and the billing email and name given to Stripe. CanUp copies them from your Stripe account. Card details go straight to Stripe.
- **Backend code**: Only for an action with code: its errors and what your code prints. CanUp doesn't keep what your app sends to the code or what the code returns.

CanUp's components store nothing in your users' browser, and the page where they choose a plan has no analytics.

## Where and for how long

CanUp stores it in the United States.

- When people open your app, run out of credits or open the page of your plans: 14 months. Daily totals that name no one stay until you delete the app.
- Which feature ran, when, and for whom: until you delete the app.
- Errors and printed output of backend code: 30 days.
- A subscriber's billing email and name, and the links to their invoices in Stripe: until the team's billing data is deleted, or you delete the app.
- The history of a team's plan, and the number, status, amounts and dates of its invoices, under the team's ID and its Stripe IDs: until you delete the app.

What is deleted can stay in CanUp's encrypted backups for up to 65 days more.

## When someone removes your app

Once the uninstall endpoint is set, as in [Go live](./go-live.md#uninstall), CanUp deletes the record of when that person opened your app, ran out of credits or opened the page of your plans, and removes their Canva user ID from what they ran. If they pay for their team's subscription, it stops renewing, and the team's billing data is deleted when it ends. If Stripe isn't connected, this happens once you connect it again. Their Canva user ID stays on the subscription and its invoices in your Stripe account, and CanUp records it again if the subscription is renewed, or if they come back to your app before it ends.

When a team asks you to delete its billing data, see [Delete a team's billing data](./analytics.md#delete).

## A paragraph to adapt

Keep the part in brackets only if one of your actions has backend code. What the paragraph says about removing the app is true once you set the [uninstall endpoint](./go-live.md#uninstall).

```text
Our app uses CanUp (canup.link) to manage credits and subscriptions [and to run some of its features]. CanUp receives your Canva user and team IDs, and records when you open the app and which features you use. If your team subscribes, it also keeps your plan, your invoices, and the billing email and name you give Stripe, our payment provider. CanUp processes this data for us, in the United States, and deletes the record of when you open the app after 14 months. When you remove the app from Canva, CanUp deletes that record and removes your Canva user ID from its other records. If you subscribed for your team, the ID stays on the subscription and its invoices in our Stripe account. CanUp's privacy policy: https://canup.link/privacy
```
