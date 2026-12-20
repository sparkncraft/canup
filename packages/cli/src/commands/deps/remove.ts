import type { Command } from 'commander';
import { isCanupError, type Language } from '@canup/contracts';
import type { CanupClient } from '../../api-client.js';
import { requireClient } from '../../config/require-project.js';
import { success, error, hint } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import {
  pollLayerBuild,
  resolveDepsLanguage,
  DEPS_LANGUAGE_OPTION_DESCRIPTION,
} from './_shared.js';

/** Remove one package and wait for its layer rebuild. False, after printing why, on failure. */
async function removePackage(
  client: CanupClient,
  appId: string,
  language: Language,
  packageName: string,
): Promise<boolean> {
  try {
    const result = await client.removeDep(appId, language, packageName);
    if (result.status !== 'building') return true;
    return await pollLayerBuild(client, appId, language, result.buildId, {
      progress: `Removing ${packageName}`,
      done: 'Packages updated',
    });
  } catch (err) {
    if (isCanupError(err) && err.code === 'PACKAGE_NOT_FOUND') {
      error(`Package not found: ${packageName}.`);
    } else if (!reportApiError(err, 'app')) {
      error(err instanceof Error ? err.message : String(err));
    }
    return false;
  }
}

/**
 * Register `deps remove`. Packages are removed one at a time: a removal is
 * committed only when its layer build succeeds, and a second removal while
 * that build runs would be refused.
 */
export function registerDepsRemoveAction(depsCommand: Command): void {
  depsCommand
    .command('remove <packages...>')
    .description('Remove packages')
    .option('-l, --language <language>', DEPS_LANGUAGE_OPTION_DESCRIPTION)
    .action(async (packages: string[], options: { language?: string }) => {
      const project = requireClient();
      const { config, client } = project;
      const language = resolveDepsLanguage(options.language, project);

      for (const [index, packageName] of packages.entries()) {
        if (!(await removePackage(client, config.appId, language, packageName))) {
          hint(`Not removed: ${packages.slice(index).join(', ')}.`);
          process.exit(1);
          return;
        }
        success(`Removed ${packageName}.`);
      }
    });
}
