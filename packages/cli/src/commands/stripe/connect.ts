import type { Command } from 'commander';
import { requireAccountClient } from '../../config/require-project.js';
import { isCanupError, type StripeKeyMode, type StripeStatusResult } from '@canup/contracts';
import { readSecretInput } from '../../ui/prompts.js';
import { error, hint, info } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { createSpinner } from '../../ui/spinner.js';

/** Full-access (`sk_`) and limited-access (`rk_`) secret keys name their kind before the mode. */
const STRIPE_KEY_PREFIX = /^([sr])k_(test|live)_/;

/** Before the links, on an app with no key yet: what each kind of key does, as the dashboard says it. */
const CHOOSE_KEY =
  "Create a key in Stripe. A test key tries your plans with Stripe's test cards, and nobody is charged. A live key charges real cards. Not sure yet? Start with a test key: you can turn on real payments later in the dashboard.";

const CREATE_KEY_STEPS =
  "Stripe opens in that key's mode, with the key's name and permissions filled in: only the ones CanUp needs. Using several Stripe accounts? Switch to the one for this app in Stripe first. Click Create key, then paste it here.";

const KEY_LINK_LABEL: Record<StripeKeyMode, string> = { test: 'Test key', live: 'Live key' };

/** What the connected key means for the teams who subscribe, the line the dashboard shows. */
const CONNECTED_MODE_MEANING: Record<StripeKeyMode, string> = {
  test: "Test key: payments aren't real. Try your plans with Stripe's test cards.",
  live: 'Live key: teams pay with real cards as soon as they subscribe.',
};

/**
 * Print the Stripe links that create a secret key with limited access, holding
 * every permission CanUp needs: one for each mode on an app with no key, and
 * only the connected key's mode on one that has a key, since a new key there
 * must be of the same mode.
 */
function showCreateKeyLinks(status: StripeStatusResult): void {
  const modes: StripeKeyMode[] = status.mode ? [status.mode] : ['test', 'live'];
  info(
    status.mode
      ? `This app is connected in ${status.mode} mode. Create a new ${status.mode} key in Stripe:`
      : CHOOSE_KEY,
  );
  for (const mode of modes) {
    console.log(`  ${KEY_LINK_LABEL[mode]}: ${status.createKeyUrls[mode]}`);
  }
}

/** Print an error the API answered for a connect, or anything else that failed. */
function reportConnectError(err: unknown): void {
  if (
    isCanupError(err) &&
    (err.code === 'STRIPE_KEY_INVALID' || err.code === 'STRIPE_PERMISSION_ERROR')
  ) {
    error(err.message);
  } else if (!reportApiError(err, 'user')) {
    error(err instanceof Error ? err.message : String(err));
  }
}

export function registerStripeConnectAction(stripeCommand: Command): void {
  stripeCommand
    .command('connect')
    .description('Connect a Stripe API key to your app')
    .option(
      '--value <key>',
      'Stripe API key. Piping it through stdin keeps it out of your shell history',
    )
    .action(async (options: { value?: string }) => {
      const { config, client } = requireAccountClient();

      let status: StripeStatusResult;
      const statusSpin = createSpinner('Checking Stripe connection...');
      try {
        status = await client.stripeStatus(config.appId);
        if (status.mode) {
          statusSpin.succeed(`Stripe is connected in ${status.mode} mode`);
        } else {
          statusSpin.stop();
          info('Stripe is not connected');
        }
      } catch (err) {
        statusSpin.fail('Could not check the Stripe connection');
        reportConnectError(err);
        process.exit(1);
        return;
      }

      const prompting = options.value === undefined && process.stdin.isTTY;
      if (prompting) {
        showCreateKeyLinks(status);
        hint(CREATE_KEY_STEPS);
      }

      const key = await readSecretInput(options.value, { prompt: 'Enter Stripe API key: ' });

      if (!key) {
        // Without a terminal the link was not shown yet; it is where the key comes from.
        if (!prompting) showCreateKeyLinks(status);
        error('Stripe API key cannot be empty.');
        process.exit(1);
        return;
      }

      const spin = createSpinner('Connecting Stripe...');
      const [, kind, mode] = (STRIPE_KEY_PREFIX.exec(key) ?? []) as [
        string?,
        string?,
        StripeKeyMode?,
      ];

      try {
        await client.connectStripe(config.appId, key);
        spin.succeed(mode ? `Stripe connected in ${mode} mode` : 'Stripe connected');
        if (mode) hint(CONNECTED_MODE_MEANING[mode]);
        if (kind === 's' && mode === 'test') {
          hint(
            `This key can do anything in your Stripe account. A secret key with limited access holds only what CanUp needs, and live mode takes only a key with limited access: ${status.createKeyUrls.test}`,
          );
        }
      } catch (err) {
        spin.fail('Connection failed');
        reportConnectError(err);
        process.exit(1);
      }
    });
}
