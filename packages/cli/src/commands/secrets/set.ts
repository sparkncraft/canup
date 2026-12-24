import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { readSecretInput } from '../../ui/prompts.js';
import { success, error, warn } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { CLI_COMMAND, helpExamples } from '../../lib/command.js';

/** What to do when no value arrived: nothing was entered, piped or passed with `--value`. */
function emptyValueMessage(name: string): string {
  return `Secret value cannot be empty. Pipe it in (printf %s "$VALUE" | ${CLI_COMMAND} secrets set ${name}) or pass --value.`;
}

export function registerSecretsSetAction(secretsCommand: Command): void {
  secretsCommand
    .command('set <name>')
    .description('Set a secret value')
    .addHelpText(
      'after',
      helpExamples([
        ['secrets set OPENAI_API_KEY', 'Asks for the value'],
        ['secrets set OPENAI_API_KEY < key.txt', 'Reads it from a file'],
      ]),
    )
    .option(
      '--value <value>',
      'Secret value. Piping it through stdin keeps it out of your shell history',
    )
    .action(async (name: string, options: { value?: string }) => {
      const { config, client } = requireClient();

      const value = await readSecretInput(options.value, { prompt: 'Enter value: ' });

      if (!value) {
        error(emptyValueMessage(name));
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
