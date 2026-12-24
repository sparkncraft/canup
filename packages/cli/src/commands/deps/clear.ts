import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { languageLabel } from '../../lib/format.js';
import { success, error } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { confirmDestructive, YES_OPTION_DESCRIPTION } from '../../ui/prompts.js';
import { resolveDepsLanguage, DEPS_LANGUAGE_OPTION_DESCRIPTION } from './_shared.js';

export function registerDepsClearAction(depsCommand: Command): void {
  depsCommand
    .command('clear')
    .description('Remove all packages of a language')
    .option('-l, --language <language>', DEPS_LANGUAGE_OPTION_DESCRIPTION)
    .option('-y, --yes', YES_OPTION_DESCRIPTION)
    .action(async (options: { language?: string; yes?: boolean }) => {
      const project = requireClient();
      const { config, client } = project;
      const language = resolveDepsLanguage(options.language, project);
      const name = languageLabel(language);

      if (!(await confirmDestructive(`Remove all ${name} packages?`, options))) return;

      try {
        await client.clearDeps(config.appId, language);
        success(`All ${name} packages cleared`);
      } catch (err) {
        if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
