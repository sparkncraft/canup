import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { formatDate, languageLabel } from '../../lib/format.js';
import { error, info, hint, formatTable } from '../../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../../ui/json.js';
import { reportApiError } from '../../ui/api-errors.js';
import { CLI_COMMAND } from '../../lib/command.js';

/** A track-only action has no code to deploy: it counts credits as soon as it exists. */
const TRACK_ONLY_LABEL = 'track only';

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
          hint(`Deploy one with \`${CLI_COMMAND} deploy <name>\`.`);
          return;
        }

        const table = formatTable(
          ['Name', 'Language', 'Deployed', 'Updated'],
          actions.map((a) => [
            a.slug,
            languageLabel(a.language),
            a.language === null ? TRACK_ONLY_LABEL : a.deployed ? 'yes' : 'no',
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
