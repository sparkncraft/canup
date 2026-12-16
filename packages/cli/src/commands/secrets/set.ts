import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { readSecretInput } from '../../ui/prompts.js';
import { success, error, warn } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';

export function registerSecretsSetAction(secretsCommand: Command): void {
  secretsCommand
    .command('set <name>')
    .description('Set a secret value')
    .option(
      '--value <value>',
      'Secret value. Piping it through stdin keeps it out of your shell history',
    )
    .action(async (name: string, options: { value?: string }) => {
      const { config, client } = requireClient();

      const value = await readSecretInput(options.value, { prompt: 'Enter value: ' });

      if (!value) {
        error('Secret value cannot be empty');
        process.exit(1);
      }

      try {
        const result = await client.setSecret(config.appId, name, value);

        success(result.created ? `Secret ${name} set.` : `Secret ${name} updated.`);

        if (!result.synced) {
          warn(
            'Saved, but running actions have not picked it up yet. Run the command again in a moment.',
          );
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
