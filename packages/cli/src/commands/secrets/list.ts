import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { error, info, hint, formatTable } from '../../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../../ui/json.js';
import { reportApiError } from '../../ui/api-errors.js';
import { CLI_COMMAND } from '../../lib/command.js';

export function registerSecretsListAction(secretsCommand: Command): void {
  secretsCommand
    .command('list')
    .alias('ls')
    .description('List all secrets')
    .option('--json', JSON_OPTION_DESCRIPTION)
    .action(async (options: { json?: boolean }) => {
      const { config, client } = requireClient();

      try {
        const secrets = await client.listSecrets(config.appId);

        if (options.json) {
          printJson(secrets);
          return;
        }

        if (secrets.length === 0) {
          info('No secrets found.');
          hint(`Run \`${CLI_COMMAND} secrets set KEY\` to add your first secret.`);
          return;
        }

        const table = formatTable(
          ['Name', 'Value'],
          secrets.map((s) => [s.name, s.maskedValue]),
        );
        console.log(table);
      } catch (err) {
        if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
