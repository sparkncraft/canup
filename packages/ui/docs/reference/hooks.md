# Hooks

The hooks give your app the same live data as the [components](./components.md), for an interface of your own.

```tsx
import { useAction, useCredits, useSubscription } from '@canup/ui';
```

## useAction(action)

Runs an action, and tracks the run.

```tsx
const { run, result, loading, error } = useAction<{ text: string }>('your-feature');

return (
  <Button
    variant="primary"
    disabled={loading}
    onClick={() => run({ prompt: 'Hello' }).catch(showError)}
  >
    Your feature
  </Button>
);
```

### Returns

- `run` (`(params?) => Promise<TResult>`): Runs the action with these params. It resolves with what the action's code returned, and rejects with a `CanupError` when the run fails, out of credits included.
- `result` (`TResult | undefined`): What the latest run returned: `undefined` before the first run, while one runs, and when it failed.
- `loading` (`boolean`): `true` from the moment `run` is called until every run has finished. On a button of your own, set `disabled={loading}`: each call to `run` uses a credit, and this way a double click runs the action once.
- `error` (`CanupError | null`): The last failure. `error.code` says why: see [Errors](./errors.md).

The type you give `useAction` names what your action returns. CanUp doesn't check it.

## useCredits(action)

The credits of one action, live.

```tsx
const { credits, exhausted } = useCredits('your-feature');
```

### Returns

- `credits` (`Credits | null`): `used`, `limit`, `remaining`, `interval` and `resetsAt`, or `null` until they load. `interval` is `daily`, `weekly`, `monthly` or `lifetime`, for credits that never refresh. `resetsAt` is when they refresh, or `null`.
- `exhausted` (`boolean`): `true` when the action has a limit and no credits are left.
- `loading` (`boolean`): `true` until the first answer.
- `error` (`CanupError | null`): Why the credits didn't load.
- `refetch` (`() => void`): Loads them again.

For an action with no credit limit, `limit` and `remaining` are `null`, `used` is 0, and `interval` and `resetsAt` are `null`; `exhausted` stays `false`. `remaining` never goes below 0.

## useSubscription()

The subscription of the user's team, live, and the page to subscribe or manage it from a button of your own. One value for the whole app.

```tsx
const { appName, status, canOpenBilling, openBilling } = useSubscription();
if (!canOpenBilling) return null;

return (
  <Button variant="secondary" onClick={() => openBilling().catch(showError)}>
    {status === 'none'
      ? `Subscribe to ${appName}`
      : `Manage ${appName} subscription`}
  </Button>
);
```

### Returns

- `appName` (`string | null`): Your app's name. Canva's guidelines ask for it in every credit and plan line.
- `status` (`'active' | 'trialing' | 'past_due' | 'paused' | 'unpaid' | 'none' | null`): `active` and `trialing`: the team has the paid plan. `past_due`: a payment failed, and the team keeps the plan until `graceEndsAt` while Stripe tries again. When `graceEndsAt` passes, `status` turns `unpaid`. `paused` and `unpaid`: the team is on the free plan until the subscription resumes or the payment goes through. `none`: no subscription. To decide what the user gets, read `hasPaidPlan`.
- `hasPaidPlan` (`boolean`): `true` while the team has the paid plan: `active`, `trialing`, or `past_due` before `graceEndsAt`. Read it to decide what the user gets. `false` until the subscription loads.
- `planName` (`string | null`): The plan the team is on, such as `Pro`, or the free plan's name.
- `endsAt` (`string | null`): When a canceled subscription ends. `null` while it renews.
- `trialEndsAt` (`string | null`): When the trial ends, while `trialing`.
- `graceEndsAt` (`string | null`): The date to fix the payment by, while `past_due`. Once it has passed, `planName` is the free plan's.
- `billingEmail` (`string | null`): The subscription's billing email, the same for every member.
- `canOpenBilling` (`boolean`): `true` when `openBilling()` has a page to open: your app's Stripe key works, or the team has a subscription to manage. `false` where Canva doesn't allow payment pages, such as in its iOS app, and until the plan loads.
- `openBilling` (`() => Promise<void>`): Opens the page that fits the user, outside Canva, as the components' links do: your plans page without a subscription, Stripe's billing portal for the member who subscribed, and the portal's sign-in page for the rest of the team. It rejects with a `CanupError`: `BILLING_UNAVAILABLE` when there's no page to open, or why the page couldn't open.
- `loading` (`boolean`): `true` until the first answer.
- `error` (`CanupError | null`): Why the plan didn't load.
- `refetch` (`() => void`): Loads it again.

Where Canva doesn't allow payment pages, its guidelines ask you to tell users to open your app in a web browser. `getPlatformInfo().canAcceptPayments` from `@canva/platform` says when.

Dates are ISO strings, such as `2027-01-07T00:00:00.000Z`. Show them in the user's language: Canva's guidelines ask for it.

The types are exported too: `UseActionResult`, `UseCreditsResult`, `Credits`, `UseSubscriptionResult` and `CanupError`, with `isCanupError` to check an error.
