import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { success, error } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { confirmDestructive, YES_OPTION_DESCRIPTION } from '../../ui/prompts.js';
import { assertLanguage } from './_shared.js';

export function registerDepsClearAction(depsCommand: Command): void {
  depsCommand
    .command('clear')
    .description('Remove all packages and detach layer')
    .requiredOption('-l, --language <language>', 'Language (python or nodejs)')
    .option('--yes', YES_OPTION_DESCRIPTION)
    .action(async (options: { language: string; yes?: boolean }) => {
      const { language } = options;
      assertLanguage(language);

      const { config, client } = requireClient();

      if (!(await confirmDestructive(`Remove all ${language} packages?`, options))) return;

      try {
        await client.clearDeps(config.appId, language);
        success(`All ${language} packages cleared`);
      } catch (err) {
        if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
