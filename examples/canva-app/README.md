# Canva App Example with CanUp

A reference Canva app that demonstrates CanUp components in a realistic project setup. Shows prompt input via `TextInput`, server-side action execution via `ActionButton` (with its built-in credit status), adding generated text to the Canva canvas, and the account-level `SubscriptionStatus` surface.

## Setup

### Prerequisites

- Node.js 22.13+ or 24+
- [pnpm](https://pnpm.io/installation): the example uses `@canup/ui` from this repository (`packages/ui`), so it installs from the repository root as a pnpm workspace
- A [Canva developer account](https://www.canva.dev/) and app created via `canva apps create`

### Steps

Run every command from the root of this repository.

1. Install the dependencies and build the packages:

   ```bash
   pnpm install && pnpm build
   ```

2. Install the CLI and log in:

   ```bash
   npm install -g @canup/cli
   canup login
   ```

3. Copy `.env.template` to `.env` and fill in your Canva app details:

   ```bash
   cp examples/canva-app/.env.template examples/canva-app/.env
   ```

4. Initialize the CanUp project (reads `CANVA_APP_ID` from `.env` and registers the app):

   ```bash
   canup --cwd examples/canva-app init
   ```

5. Deploy the example action:

   ```bash
   canup --cwd examples/canva-app deploy generate-text
   ```

6. Start the dev server:

   ```bash
   pnpm -C examples/canva-app start
   ```

   The dev server runs on `http://localhost:8080`. If you preview in Safari, start with `pnpm -C examples/canva-app start --use-https` instead and bypass the self-signed cert warning each time.

   To point the app at another CanUp API, such as one you run locally, set `CANUP_API_URL` in `.env`. The dev server reads `.env`; `pnpm build` reads only the shell's environment, so a local URL in `.env` never reaches a production bundle.

7. Open the [Canva Developer Portal](https://www.canva.dev/) and preview your app.

## Key code

| File                                | Description                                          |
| ----------------------------------- | ---------------------------------------------------- |
| `src/intents/design_editor/app.tsx` | Main app UI with ActionButton and SubscriptionStatus |
| `canup/actions/generate-text.js`    | Server-side action handler (replace with your logic) |
| `canup/canup.json`                  | Links the folder to your app; `canup init` writes it |

### Core integration

```tsx
import { ActionButton, SubscriptionStatus } from '@canup/ui';

<ActionButton
  action="generate-text"
  params={{ prompt }}
  onResult={async (result) => {
    const { text } = result as { text: string };
    await addElement({ type: 'text', children: [text] });
  }}
  variant="primary"
  stretch
>
  Generate Text
</ActionButton>

<SubscriptionStatus />
```

`ActionButton` handles loading states and credit exhaustion automatically, shows the live credit balance directly below itself (it renders nothing when no credit limit is configured), and shows a short error alert when a run fails or `onResult` throws; pass `onError` to handle failed runs yourself instead, and catch inside `onResult` to handle your feature's own failures. `SubscriptionStatus` adds the account-level subscription and manage/subscribe surface.

Credit limits are set per plan in the [CanUp dashboard](https://canup.link): open your app, then **Plans**, edit a plan, and set its `generate-text` credits under **Action quotas**.

### Using hooks directly

```tsx
import { useAction, useCredits } from '@canup/ui';

function MyComponent() {
  const { execute, loading, error } = useAction('generate-text');
  const { data, exhausted, refresh } = useCredits('generate-text');

  const handleClick = async () => {
    const result = await execute({ prompt: 'Hello' });
    console.log(result);
  };

  return (
    <button onClick={handleClick} disabled={loading || exhausted}>
      {loading ? 'Running...' : 'Execute Action'}
    </button>
  );
}
```

## Links

- [@canup/ui on npm](https://www.npmjs.com/package/@canup/ui)
- [Canva SDK documentation](https://www.canva.dev/docs/apps/)
- [Canva App UI Kit](https://www.canva.dev/docs/apps/app-ui-kit/)
