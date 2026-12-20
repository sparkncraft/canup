import type { Command } from 'commander';
import { requireAccountClient } from '../../config/require-project.js';
import { isCanupError, type StripeStatusResult } from '@canup/contracts';
import { readSecretInput } from '../../ui/prompts.js';
import { error, hint, info } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { createSpinner } from '../../ui/spinner.js';

/** Full-access (`sk_`) and limited-access (`rk_`) secret keys name their kind before the mode. */
const STRIPE_KEY_PREFIX = /^([sr])k_(test|live)_/;

const CREATE_KEY_STEPS = 'Review the key in Stripe, click Create key, then paste it here.';

/**
 * The Stripe link that creates a secret key with limited access, holding every
 * permission CanUp needs, in the mode of the key already connected (test when none is).
 */
function createKeyUrl(status: StripeStatusResult): string {
  return status.createKeyUrls[status.mode ?? 'test'];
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
        statusSpin.succeed(
          status.mode ? `Stripe is connected in ${status.mode} mode` : 'Stripe is not connected',
        );
      } catch (err) {
        statusSpin.fail('Could not check the Stripe connection');
        reportConnectError(err);
        process.exit(1);
        return;
      }

      const showCreateKeyLink = (): void => {
        info(
          'Create a secret key with limited access in Stripe, with exactly the permissions CanUp needs:',
        );
        console.log(`  ${createKeyUrl(status)}`);
      };

      const prompting = options.value === undefined && process.stdin.isTTY;
      if (prompting) {
        showCreateKeyLink();
        hint(CREATE_KEY_STEPS);
      }

      const key = await readSecretInput(options.value, { prompt: 'Enter Stripe API key: ' });

      if (!key) {
        // Without a terminal the link was not shown yet; it is where the key comes from.
        if (!prompting) showCreateKeyLink();
        error('Stripe API key cannot be empty.');
        process.exit(1);
        return;
      }

      const spin = createSpinner('Connecting Stripe...');
      const [, kind, mode] = STRIPE_KEY_PREFIX.exec(key) ?? [];

      try {
        await client.connectStripe(config.appId, key);
        spin.succeed(mode ? `Stripe connected in ${mode} mode` : 'Stripe connected');
        if (mode === 'test') {
          hint('Test mode: no real payments.');
        }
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
