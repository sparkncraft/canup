import type { Command } from 'commander';
import { requireAccountClient } from '../../config/require-project.js';
import { error, info } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { confirmDestructive, YES_OPTION_DESCRIPTION } from '../../ui/prompts.js';
import { createSpinner } from '../../ui/spinner.js';

const DISCONNECT_QUESTION =
  "Disconnect Stripe? Subscribers keep their plan until their current billing period ends, plus 3 days' grace, then get the free plan until you reconnect the same Stripe account. Stripe keeps renewing and charging them.";

const DISCONNECT_AND_CANCEL_QUESTION =
  'Disconnect Stripe and cancel every renewing subscription at the end of its current period? Subscribers keep their plan until then and are not billed again.';

interface DisconnectOptions {
  yes?: boolean;
  cancelSubscriptions?: boolean;
}

/** "1 subscription" / "3 subscriptions". */
function subscriptionsNoun(count: number): string {
  return `${count} subscription${count === 1 ? '' : 's'}`;
}

export function registerStripeDisconnectAction(stripeCommand: Command): void {
  stripeCommand
    .command('disconnect')
    .description('Disconnect Stripe from your app')
    .option(
      '--cancel-subscriptions',
      'Also set every renewing subscription to end at the end of its current period',
    )
    .option('-y, --yes', YES_OPTION_DESCRIPTION)
    .action(async (options: DisconnectOptions) => {
      const { config, client } = requireAccountClient();
      const cancelSubscriptionsAtPeriodEnd = options.cancelSubscriptions === true;

      const question = cancelSubscriptionsAtPeriodEnd
        ? DISCONNECT_AND_CANCEL_QUESTION
        : DISCONNECT_QUESTION;
      if (!(await confirmDestructive(question, options))) return;

      const spin = createSpinner(
        cancelSubscriptionsAtPeriodEnd
          ? 'Disconnecting Stripe and canceling renewals...'
          : 'Disconnecting Stripe...',
      );
      try {
        const result = await client.disconnectStripe(config.appId, {
          cancelSubscriptionsAtPeriodEnd,
        });
        spin.succeed('Stripe disconnected. Webhook endpoint removed.');
        if (cancelSubscriptionsAtPeriodEnd) {
          info(
            `${subscriptionsNoun(result.subscriptionsCanceled)} set to end at the end of the current period.`,
          );
        }
      } catch (err) {
        spin.fail('Disconnect failed');
        if (!reportApiError(err, 'user')) {
          const e = err as Error;
          error(e.message);
        }
        process.exit(1);
      }
    });
}
