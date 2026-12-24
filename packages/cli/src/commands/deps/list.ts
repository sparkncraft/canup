import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { languageLabel } from '../../lib/format.js';
import { error, info, label, formatTable } from '../../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../../ui/json.js';
import { reportApiError } from '../../ui/api-errors.js';
import {
  formatBytes,
  resolveDepsLanguage,
  DEPS_LANGUAGE_OPTION_DESCRIPTION,
  MAX_LAYER_SIZE_DISPLAY,
} from './_shared.js';

/** A package added without a version gets the latest one when its layer is built. */
const UNPINNED_VERSION_LABEL = 'latest';

export function registerDepsListAction(depsCommand: Command): void {
  depsCommand
    .command('list')
    .alias('ls')
    .description('List installed packages')
    .option('-l, --language <language>', DEPS_LANGUAGE_OPTION_DESCRIPTION)
    .option('--json', JSON_OPTION_DESCRIPTION)
    .action(async (options: { language?: string; json?: boolean }) => {
      const project = requireClient();
      const { config, client } = project;
      const language = resolveDepsLanguage(options.language, project);

      try {
        const result = await client.listDeps(config.appId, language);

        if (options.json) {
          printJson({ packages: result.packages, sizeBytes: result.layerSize });
          return;
        }

        if (result.packages.length === 0) {
          info(`No packages installed for ${languageLabel(language)}`);
          return;
        }

        const table = formatTable(
          ['Package', 'Version'],
          result.packages.map((pkg) => [pkg.name, pkg.version ?? UNPINNED_VERSION_LABEL]),
        );
        console.log(table);

        if (result.layerSize != null) {
          label('Size', `${formatBytes(result.layerSize)} / ${MAX_LAYER_SIZE_DISPLAY}`);
        }
      } catch (err) {
        if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
