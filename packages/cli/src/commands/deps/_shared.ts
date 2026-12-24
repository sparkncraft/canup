import type { Language, PackageSpec } from '@canup/contracts';
import { type CanupClient } from '../../api-client.js';
import { discoverActions } from '../../config/actions-discovery.js';
import { getActionsDir, type ProjectConfig } from '../../config/project-config.js';
import { USAGE_ERROR_EXIT_CODE } from '../../lib/exit-codes.js';
import { languageLabel } from '../../lib/format.js';
import { LANGUAGE_CHOICES, parseSourceLanguage, runtimeOf } from '../../lib/options.js';
import { error, hint } from '../../ui/output.js';
import { createSpinner } from '../../ui/spinner.js';

export const BUILD_POLL_INTERVAL_MS = 2000;
export const MAX_LAYER_SIZE_DISPLAY = '250MB';

/** Help text of `-l, --language` on the deps commands. */
export const DEPS_LANGUAGE_OPTION_DESCRIPTION = `Language: ${LANGUAGE_CHOICES} (optional when all your actions use one)`;

const PASS_LANGUAGE_HINT = 'Pass `-l typescript`, `-l javascript` or `-l python`.';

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
    return runtimeOf(parseSourceLanguage(option));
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

/** A package name as npm and PyPI write it; a scope is allowed (`@types/node`). */
const PACKAGE_NAME = /^(@[a-z0-9._-]+\/)?[a-z0-9][a-z0-9._-]*$/i;

/** A Python package with extras: `uvicorn[standard]`. */
const PYTHON_EXTRAS = /^([a-z0-9][a-z0-9._-]*)(\[[^\]]*\])$/i;

/** A plain version or range, the only kind CanUp installs: `1.2.3`, `^1.2`, `>=2,<3`. */
const PACKAGE_VERSION = /^[\^~<>=!]{0,3}[vV]?[0-9*xX][0-9A-Za-z.*^~<>=!,|+-]*$/;

/** A Python version CanUp installs after `==`: exact, or with a wildcard (`2.*`). */
const PYTHON_EXACT_VERSION = /^[vV]?[0-9][0-9A-Za-z.*+-]*$/;

/** An example version for the messages that ask for one. */
const EXAMPLE_VERSION = '1.2.3';

/** The name in a spec, before any version, for the messages that quote it. */
export function specName(spec: string, language: Language): string {
  if (language === 'nodejs') {
    const at = spec.lastIndexOf('@');
    return at > 0 ? spec.slice(0, at) : spec;
  }
  return spec.split(/[=<>!~@ ]/)[0] ?? spec;
}

/** Whether a spec names a version, which only `deps add` takes. */
export function specHasVersion(spec: string, language: Language): boolean {
  return specName(spec, language) !== spec;
}

/**
 * What is wrong with a package spec given to `deps add`, in a sentence that
 * says what to write instead; null when CanUp takes it.
 */
export function packageSpecProblem(spec: string, language: Language): string | null {
  const name = specName(spec, language);
  const extras = language === 'python' ? PYTHON_EXTRAS.exec(name) : null;
  if (extras) {
    return `${spec}: CanUp doesn't install a package's extras, such as ${extras[2]}. Add ${extras[1]}, then by name the packages its extras bring.`;
  }
  if (!PACKAGE_NAME.test(name)) {
    return `'${spec}' is not a package name: use the name the package has on npm or PyPI, such as sharp or @types/node.`;
  }
  if (name === spec) return null;
  if (language === 'nodejs') {
    const version = spec.slice(name.length + 1);
    if (PACKAGE_VERSION.test(version)) return null;
    return `${spec}: '${version}' is not a version. Give one, such as ${name}@${EXAMPLE_VERSION}, or leave it out for the newest: ${name}.`;
  }
  const exact = spec.startsWith(`${name}==`) ? spec.slice(name.length + 2) : null;
  if (exact !== null && PYTHON_EXACT_VERSION.test(exact)) return null;
  return `${spec}: a Python package takes an exact version after ==, such as ${name}==${EXAMPLE_VERSION}, or none for the newest: ${name}.`;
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
