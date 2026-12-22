import type { Command } from 'commander';
import type { StripeKeyMode } from '@canup/contracts';
import { requireClient } from '../../config/require-project.js';
import { formatDateTime } from '../../lib/format.js';
import { error, hint, warn, label } from '../../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../../ui/json.js';
import { reportApiError } from '../../ui/api-errors.js';
import { CLI_COMMAND } from '../../lib/command.js';

/** How each Stripe mode reads, with what it means for payments. */
const MODE_LABELS: Record<StripeKeyMode, string> = {
  test: 'Test (no real payments)',
  live: 'Live (real payments)',
};

export function registerStripeStatusAction(stripeCommand: Command): void {
  stripeCommand
    .command('status')
    .description('Show Stripe connection status')
    .option('--json', JSON_OPTION_DESCRIPTION)
    .action(async (options: { json?: boolean }) => {
      const { config, client } = requireClient();

      try {
        const status = await client.stripeStatus(config.appId);

        if (options.json) {
          printJson(status);
          return;
        }

        if (status.state === 'not_connected') {
          console.log('Stripe: Not connected');
          hint(`Run \`${CLI_COMMAND} stripe connect\` to connect your Stripe account.`);
          return;
        }

        console.log('Stripe: Connected');
        if (status.mode) {
          label('Mode', MODE_LABELS[status.mode]);
        }
        if (status.maskedKey) {
          label('API Key', status.maskedKey);
        }

        switch (status.state) {
          case 'healthy':
            label('Health', 'Healthy');
            break;
          case 'unknown':
            label('Health', 'Not checked yet');
            break;
          case 'key_invalid':
            warn('The stored API key was rejected by Stripe.');
            hint(`Run \`${CLI_COMMAND} stripe connect\` with a valid key to reconnect.`);
            break;
          case 'permission_missing':
            warn('Your Stripe key is missing permissions:');
            for (const { resource, access } of status.missingPermissions) {
              console.log(`  ${resource} (${access})`);
            }
            hint(
              'Turn these back on for this key in Stripe, then recheck in the dashboard (Config, Stripe).',
            );
            break;
          case 'webhook_broken':
            warn('Webhook delivery is impaired — subscription events may be delayed.');
            break;
        }

        if (status.lastCheckedAt) {
          label('Last checked', formatDateTime(status.lastCheckedAt));
        }
      } catch (err) {
        if (!reportApiError(err, 'app')) {
          const e = err as Error;
          error(e.message);
        }
        process.exit(1);
      }
    });
}
