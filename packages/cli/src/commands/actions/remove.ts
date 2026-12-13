import type { Command } from 'commander';
import { isCanupError } from '@canup/contracts';
import { requireClient } from '../../config/require-project.js';
import { success, error, hint } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { confirmDestructive, YES_OPTION_DESCRIPTION } from '../../ui/prompts.js';

export function registerActionsRemoveAction(actionsCommand: Command): void {
  actionsCommand
    .command('remove <name>')
    .alias('delete')
    .description('Remove a deployed action')
    .option('--yes', YES_OPTION_DESCRIPTION)
    .action(async (name: string, options: { yes?: boolean }) => {
      const { config, client } = requireClient();

      if (!(await confirmDestructive(`Remove the action "${name}"?`, options))) return;

      try {
        await client.deleteAction(config.appId, name);
        success(`Removed ${name}`);
      } catch (err) {
        if (isCanupError(err) && err.code === 'ACTION_NOT_FOUND') {
          error(`Action not found: ${name}`);
          hint('Run `canup actions list` to see deployed actions.');
        } else if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
