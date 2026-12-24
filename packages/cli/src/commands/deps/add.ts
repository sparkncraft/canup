import type { Command } from 'commander';
import { helpExamples } from '../../lib/command.js';
import { requireClient } from '../../config/require-project.js';
import { success, error, label } from '../../ui/output.js';
import { USAGE_ERROR_EXIT_CODE } from '../../lib/exit-codes.js';
import { reportApiError } from '../../ui/api-errors.js';
import {
  pollLayerBuild,
  packageSpecProblem,
  parsePackageSpecs,
  formatBytes,
  resolveDepsLanguage,
  DEPS_LANGUAGE_OPTION_DESCRIPTION,
  MAX_LAYER_SIZE_DISPLAY,
} from './_shared.js';

export function registerDepsAddAction(depsCommand: Command): void {
  depsCommand
    .command('add <packages...>')
    .description('Add packages')
    .addHelpText(
      'after',
      helpExamples([
        ['deps add sharp@0.34.2', 'Add a Node.js package at a version'],
        ['deps add requests --language python', 'Add a Python package'],
      ]),
    )
    .option('-l, --language <language>', DEPS_LANGUAGE_OPTION_DESCRIPTION)
    .action(async (packages: string[], options: { language?: string }) => {
      const project = requireClient();
      const { config, client } = project;
      const language = resolveDepsLanguage(options.language, project);

      // CanUp would refuse the whole request for one spec: say which, and how to write it.
      const problem = packages
        .map((spec) => packageSpecProblem(spec, language))
        .find((p) => p !== null);
      if (problem) {
        error(problem);
        process.exit(USAGE_ERROR_EXIT_CODE);
        return;
      }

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
        // A package asked for without a version was installed at the latest
        // one, which CanUp lists once the build is done.
        const installed = await client
          .listDeps(config.appId, language)
          .then(({ packages: listed }) => new Map(listed.map((pkg) => [pkg.name, pkg.version])))
          .catch(() => new Map<string, string | undefined>());
        for (const pkg of result.packages) {
          const version = pkg.version ?? installed.get(pkg.name);
          label('Package', `${pkg.name}${version ? `@${version}` : ''}`);
        }
      } catch (err) {
        if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
