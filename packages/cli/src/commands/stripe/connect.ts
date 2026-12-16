import type { Command } from 'commander';
import { requireAccountClient } from '../../config/require-project.js';
import { isCanupError } from '@canup/contracts';
import { readSecretInput } from '../../ui/prompts.js';
import { error, hint } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { createSpinner } from '../../ui/spinner.js';

/** Secret (`sk_`) and restricted (`rk_`) keys name their mode after the prefix. */
const STRIPE_KEY_MODE = /^[sr]k_(test|live)_/;

const PERMISSIONS_HINT =
  'A secret key works as is. A restricted key needs the permissions listed in the dashboard (Config, Stripe).';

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

      if (options.value === undefined && process.stdin.isTTY) {
        hint(PERMISSIONS_HINT);
      }

      const key = await readSecretInput(options.value, { prompt: 'Enter Stripe API key: ' });

      if (!key) {
        error('Stripe API key cannot be empty.');
        process.exit(1);
        return;
      }

      const spin = createSpinner('Connecting Stripe...');

      try {
        await client.connectStripe(config.appId, key);
        const mode = STRIPE_KEY_MODE.exec(key)?.[1];
        spin.succeed(mode ? `Stripe connected in ${mode} mode` : 'Stripe connected');
        if (mode === 'test') {
          hint('No real payments yet. Connect a live key when you go live.');
        }
      } catch (err) {
        spin.fail('Connection failed');

        if (isCanupError(err) && err.code === 'STRIPE_KEY_INVALID') {
          error('Invalid Stripe API key. Check that you copied the full key.');
        } else if (isCanupError(err) && err.code === 'STRIPE_PERMISSION_ERROR') {
          error(`Stripe key lacks required permissions: ${err.message}`);
        } else if (!reportApiError(err, 'user')) {
          error(err instanceof Error ? err.message : String(err));
        }

        process.exit(1);
      }
    });
}
