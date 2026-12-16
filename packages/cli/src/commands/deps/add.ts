import type { Command } from 'commander';
import { requireClient } from '../../config/require-project.js';
import { assertLanguage } from '../../lib/options.js';
import { success, error, label } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import {
  pollLayerBuild,
  parsePackageSpecs,
  formatBytes,
  MAX_LAYER_SIZE_DISPLAY,
} from './_shared.js';

export function registerDepsAddAction(depsCommand: Command): void {
  depsCommand
    .command('add <packages...>')
    .description('Add packages')
    .requiredOption('-l, --language <language>', 'Language (python or nodejs)')
    .action(async (packages: string[], options: { language: string }) => {
      const { language } = options;
      assertLanguage(language);

      const { config, client } = requireClient();

      const parsedPackages = parsePackageSpecs(packages, language);

      try {
        const result = await client.addDeps(config.appId, language, parsedPackages);

        if (result.cached) {
          success('All packages already installed');
          for (const pkg of result.packages) {
            label('Package', `${pkg.name}${pkg.version ? `@${pkg.version}` : ''}`);
          }
          label('Size', `${formatBytes(result.layerSize)} / ${MAX_LAYER_SIZE_DISPLAY}`);
          return;
        }

        // Not cached: a build was kicked off — poll it, then list the packages.
        const built = await pollLayerBuild(client, config.appId, language, result.buildId, {
          progress: 'Installing packages',
          done: 'Packages installed',
        });
        if (!built) {
          process.exit(1);
          return;
        }
        for (const pkg of result.packages) {
          label('Package', `${pkg.name}${pkg.version ? `@${pkg.version}` : ''}`);
        }
      } catch (err) {
        if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
