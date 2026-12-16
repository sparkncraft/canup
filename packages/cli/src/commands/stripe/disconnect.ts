import type { Command } from 'commander';
import { requireAccountClient } from '../../config/require-project.js';
import { success, error } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { confirmDestructive, YES_OPTION_DESCRIPTION } from '../../ui/prompts.js';

const DISCONNECT_QUESTION =
  'Disconnect Stripe? Subscribers keep being billed by Stripe but lose their paid plan until you reconnect the same Stripe account.';

export function registerStripeDisconnectAction(stripeCommand: Command): void {
  stripeCommand
    .command('disconnect')
    .description('Disconnect Stripe from your app')
    .option('--yes', YES_OPTION_DESCRIPTION)
    .action(async (options: { yes?: boolean }) => {
      const { config, client } = requireAccountClient();

      if (!(await confirmDestructive(DISCONNECT_QUESTION, options))) return;

      try {
        await client.disconnectStripe(config.appId);
        success('Stripe disconnected. Webhook endpoint removed.');
      } catch (err) {
        if (!reportApiError(err, 'user')) {
          const e = err as Error;
          error(e.message);
        }
        process.exit(1);
      }
    });
}
