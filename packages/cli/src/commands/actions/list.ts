import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { getActionsDir } from '../../config/project-config.js';
import { discoverActions } from '../../config/actions-discovery.js';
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
    .alias('ls')
    .description('List all actions')
    .option('--json', JSON_OPTION_DESCRIPTION)
    .action(async (options: { json?: boolean }) => {
      const { config, canupDir, client } = requireClient();

      try {
        // An action holds no code on CanUp until its first deploy: its language
        // is then its file's, as `status` says, and only one with neither is track only.
        const localLanguage = new Map(
          discoverActions(getActionsDir(canupDir, config)).map((a) => [a.name, a.language]),
        );
        const actions = (await client.listActions(config.appId)).map((action) => ({
          ...action,
          language: action.language ?? localLanguage.get(action.slug) ?? null,
        }));

        if (options.json) {
          printJson(
            actions.map((action) => ({
              name: action.slug,
              // CanUp stores one runtime for JavaScript and TypeScript: `nodejs`.
              runtime: action.language,
              deployed: action.deployed,
              createdAt: action.createdAt,
              updatedAt: action.updatedAt,
            })),
          );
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
