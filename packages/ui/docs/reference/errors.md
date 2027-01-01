# Errors

When a request to CanUp fails, your app gets a `CanupError`. Its `code` says what happened. The components already show your users the right message, so most apps need nothing from this page.

## CanupError

- `code` (`CanupErrorCode`): What happened, such as `SCRIPT_ERROR`: one of the 16 codes [below](./errors.md#codes). `CanupErrorCode`, from `@canup/ui`, is their type, so your editor suggests them. Treat a code you don't know like any other failure.
- `message` (`string`): What happened, in English, for you. It isn't written for your users.
- `httpStatus` (`number | undefined`): The HTTP status. Missing when no answer came back.

Your app gets it in `onError` of [`<ActionButton>`](./components.md#button), and in `error` of [the hooks](./hooks.md). `run()` and `openBilling()` reject with it. To check that a value is one, use `isCanupError(error)` from `@canup/ui`.

```tsx
<ActionButton
  action="your-feature"
  params={{ prompt }}
  variant="primary"
  onError={(error) => {
    if (error.code === "TIMEOUT_ERROR") {
      setNote("That took too long. Try a shorter prompt.");
    } else if (error.code !== "CREDITS_EXHAUSTED") {
      setNote("Couldn't complete that. Please try again.");
    }
  }}
>
  Generate
</ActionButton>
```

With `onError`, the button shows no message of its own when the action fails, so show yours. Out of credits needs none: the button turns off and the credits line says why.

## What your users see

Without `onError`, `<ActionButton>` shows one of these under the button:

- **Out of credits**: No error. The button turns off, and the credits line says “You're out of Your Canva App credits.” with a way to get more.
- **Offline**: “Couldn't connect. Check your internet connection and try again.”
- **No answer from CanUp**: “Couldn't reach the server. Try again in a moment.”
- `APP_MONTHLY_CAP_EXCEEDED`: “This app is temporarily unavailable.”
- `APP_NOT_FOUND`: “This app is no longer available.”
- `ACTION_NOT_FOUND`: “This feature isn't available.”
- **Anything else**: “Couldn't complete that. Please try again.”

For you, the browser console shows `[canup] action "your-feature" failed:` with the code and the message. For `SCRIPT_ERROR` the message is the command that shows why, with the run's ID. When they can't load, `<ActionCredits>` shows “Couldn't load your credits.” and `<SubscriptionStatus>` “Couldn't load billing details.”, with **Try again**.

## The codes

### When the action's code runs

- `SCRIPT_ERROR` (`422`): Your code threw an error, returned a value JSON can't carry, stopped, or imported a package you didn't add. Your error's own text never reaches your user's browser: `message` is “Your action's code failed. See why: npx @canup/cli actions logs --id” and the run's ID. That command, or the run in **Runs**, shows the error, the stack trace and what the code printed: see [See every run](../guides/run-backend-code.md#runs). A test run (`actions run`, `actions test --remote`, **Test** in the dashboard) shows the whole error at once. It doesn't use the user's credit. A fix to the action's code reaches your users as soon as you deploy it; a fix in your app's own code needs a new version through Canva.
- `TIMEOUT_ERROR` (`504`): The run took longer than 35 seconds. It uses the user's credit. See [Limits](../guides/run-backend-code.md#limits).
- `PLATFORM_ERROR` (`502`): The run failed on CanUp's side, not in your code. `message` names the run the same way as for `SCRIPT_ERROR`. It doesn't use the user's credit. Try again.

### Credits and limits

- `CREDITS_EXHAUSTED` (`403`): The team has used its credits for this action. See [Plans and credits](../guides/plans-and-credits.md).
- `RATE_LIMITED` (`429`): This user started more than 60 runs in a minute, with code or without. `message` says how long to wait.
- `APP_CONCURRENCY_EXCEEDED` (`429`): Too many runs of code at once: more than 3 for this user or 10 for your app, or too many for your account or all of CanUp. Try again when one ends.
- `APP_MONTHLY_CAP_EXCEEDED` (`429`): Your app reached its 100,000 runs of code this month. Actions without code keep working. The count starts again each month, from the day you added the app. If you deleted or transferred an app this month, your account also has [its own limit](../guides/run-backend-code.md#limits). If your app needs more, [write to us](https://canup.link/#contact).
- `RESOURCE_BUSY` (`503`): CanUp is finishing another change to the same thing. Try again in a moment.

### Your setup

- `ACTION_NOT_FOUND` (`404`): Your app has no action with that name on CanUp. Check the name, and that you created the action or deployed it.
- `APP_NOT_FOUND` (`404`): CanUp doesn't know this Canva app: it was deleted, or the App ID it runs with isn't the one you added.
- `UNAUTHENTICATED` (`401`): The request had no valid Canva user token. The components get one from Canva, so they work only inside Canva.
- `CANVA_UNAVAILABLE` (`503`): CanUp couldn't reach Canva to check the user's token. Nothing ran and no credit was used. Try again in a moment.
- `BILLING_UNAVAILABLE` (`no status`): `openBilling()` had no page to open: your app's Stripe key is missing or rejected and the team has no subscription, or Canva doesn't allow payment pages here, such as in its iOS app. Check `canOpenBilling` first.

### The request

- `VALIDATION_ERROR` (`400`): Something in the request isn't valid, such as `params` that isn't an object. `message` says what.
- `PAYLOAD_TOO_LARGE` (`413`): `params` is too large.
- `INTERNAL_ERROR` (`500`): Something unexpected failed on CanUp's side. Try again.
- `TRANSPORT_ERROR` (`no status`): No usable answer from CanUp. Without `httpStatus`, no answer came back: the user is offline, CanUp couldn't be reached, or it didn't answer within the time limit (15 seconds, 45 for a run). A run that hit the time limit may still have used its credit.

## In the CLI

A command that fails prints what went wrong, then exits with `1`. A command written wrong exits with `2`. See [CLI](./cli.md).
