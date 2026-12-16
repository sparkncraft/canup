import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { formatDate } from '../../lib/format.js';
import { error, info, hint, formatTable } from '../../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../../ui/json.js';
import { reportApiError } from '../../ui/api-errors.js';

export function registerActionsListAction(actionsCommand: Command): void {
  actionsCommand
    .command('list')
    .description('List all actions')
    .option('--json', JSON_OPTION_DESCRIPTION)
    .action(async (options: { json?: boolean }) => {
      const { config, client } = requireClient();

      try {
        const actions = await client.listActions(config.appId);

        if (options.json) {
          printJson(actions);
          return;
        }

        if (actions.length === 0) {
          info('No actions found.');
          hint('Deploy one with `canup actions deploy <name>`.');
          return;
        }

        const table = formatTable(
          ['Name', 'Language', 'Deployed', 'Updated'],
          actions.map((a) => [
            a.slug,
            a.language ?? '—',
            a.deployed ? 'yes' : 'no',
            formatDate(a.updatedAt),
          ]),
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
