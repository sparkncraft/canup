import type { Command } from 'commander';
import { isCanupError } from '@canup/contracts';
import { requireClient } from '../../config/require-project.js';
import { success, error, warn } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { confirmDestructive, YES_OPTION_DESCRIPTION } from '../../ui/prompts.js';

export function registerSecretsDeleteAction(secretsCommand: Command): void {
  secretsCommand
    .command('delete <name>')
    .description('Delete a secret')
    .option('--yes', YES_OPTION_DESCRIPTION)
    .action(async (name: string, options: { yes?: boolean }) => {
      const { config, client } = requireClient();

      if (!(await confirmDestructive(`Delete the secret "${name}"?`, options))) return;

      try {
        const result = await client.deleteSecret(config.appId, name);

        success(`Deleted ${name}`);

        if (!result.synced) {
          warn(
            'Deleted, but running actions have not picked up the change yet. It applies with your next secrets change.',
          );
        }
      } catch (err) {
        if (isCanupError(err) && err.code === 'SECRET_NOT_FOUND') {
          error(`Secret "${name}" not found.`);
        } else if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
