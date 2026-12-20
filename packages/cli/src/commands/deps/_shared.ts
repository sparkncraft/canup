import type { Language, PackageSpec } from '@canup/contracts';
import { type CanupClient } from '../../api-client.js';
import { discoverActions } from '../../config/actions-discovery.js';
import { getActionsDir, type ProjectConfig } from '../../config/project-config.js';
import { USAGE_ERROR_EXIT_CODE } from '../../lib/exit-codes.js';
import { languageLabel } from '../../lib/format.js';
import { assertLanguage } from '../../lib/options.js';
import { error, hint } from '../../ui/output.js';
import { createSpinner } from '../../ui/spinner.js';

export const BUILD_POLL_INTERVAL_MS = 2000;
export const MAX_LAYER_SIZE_DISPLAY = '250MB';

/** Help text of `-l, --language` on the deps commands. */
export const DEPS_LANGUAGE_OPTION_DESCRIPTION =
  'Language: python or nodejs (optional when all your actions use one)';

const PASS_LANGUAGE_HINT = 'Pass `-l nodejs` or `-l python`.';

/**
 * The language a deps command acts on: `-l` when given, otherwise the one
 * language every action file in this project uses. Exits 2, saying to pass
 * `-l`, when the project has no action files or has both languages.
 */
export function resolveDepsLanguage(
  option: string | undefined,
  { canupDir, config }: { canupDir: string; config: ProjectConfig },
): Language {
  if (option !== undefined) {
    assertLanguage(option);
    return option;
  }

  const languages = [
    ...new Set(discoverActions(getActionsDir(canupDir, config)).map((a) => a.language)),
  ];
  if (languages.length === 1) return languages[0];

  if (languages.length === 0) {
    error('No action files to tell the language from.');
  } else {
    error(`Your actions use ${languages.map(languageLabel).join(' and ')}.`);
  }
  hint(PASS_LANGUAGE_HINT);
  process.exit(USAGE_ERROR_EXIT_CODE);
}

/**
 * Parse package specs like "express@4.18.2", "@types/node@20", "requests==2.31.0"
 * into { name, version } objects.
 *
 * npm: split on last @ (handles scoped packages like @types/node@20)
 * pip: split on ==
 */
export function parsePackageSpecs(specs: string[], language: string): PackageSpec[] {
  return specs.map((spec) => {
    if (language === 'nodejs') {
      // npm: split on last @ (handles scoped packages like @types/node@20)
      const lastAt = spec.lastIndexOf('@');
      if (lastAt > 0) {
        return { name: spec.slice(0, lastAt), version: spec.slice(lastAt + 1) };
      }
      return { name: spec };
    }
    // pip: split on ==
    const eqIdx = spec.indexOf('==');
    if (eqIdx > 0) {
      return { name: spec.slice(0, eqIdx), version: spec.slice(eqIdx + 2) };
    }
    return { name: spec };
  });
}

/**
 * Format a byte count into a human-readable string.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes}B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
}

/**
 * Poll a layer build to completion, driving the spinner with elapsed seconds.
 * `progress` is the in-flight verb phrase ("Installing packages") and `done` the success phrase. Resolves true on success; on a failed
 * build it ends the spinner with the failure and resolves false. A status
 * request that throws fails the spinner and rethrows for the command to report.
 */
export async function pollLayerBuild(
  client: CanupClient,
  appId: string,
  language: Language,
  buildId: string,
  { progress, done }: { progress: string; done: string },
): Promise<boolean> {
  const running = `${progress}...`;
  const spin = createSpinner(running);
  const startTime = Date.now();

  try {
    while (true) {
      await new Promise((resolve) => setTimeout(resolve, BUILD_POLL_INTERVAL_MS));

      const build = await client.getBuildStatus(appId, language, buildId);

      if (build.status === 'success') {
        const sizeLabel = build.sizeBytes != null ? formatBytes(build.sizeBytes) : '?';
        spin.succeed(`${done} (${sizeLabel} / ${MAX_LAYER_SIZE_DISPLAY})`);
        return true;
      }

      if (build.status === 'failed') {
        spin.fail(`Build failed: ${build.errorMessage ?? 'Unknown error'}`);
        return false;
      }

      // Still building -- update spinner with elapsed time
      const elapsed = ((Date.now() - startTime) / 1000).toFixed(0);
      spin.update(`${running} (${elapsed}s)`);
    }
  } catch (err) {
    spin.fail(running);
    throw err;
  }
}
