/**
 * Read-only access to the repository the CLI lives in, for tests that check
 * the published packages and their documentation against the code.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PackageJson } from 'type-fest';

export const REPO_ROOT = join(import.meta.dirname, '../../..');

const WORKSPACE_DIRS = ['packages', 'examples'];

const CLI_README = 'packages/cli/README.md';
const TABLE_CELL_SEPARATOR = '|';
/** A Markdown table row starts with `|`, so the second cell is at index 2. */
const DESCRIPTION_CELL = 2;

export interface WorkspacePackage {
  dir: string;
  manifest: PackageJson;
}

/** Every package under the workspace folders, published or not. */
export function readWorkspacePackages(): WorkspacePackage[] {
  return WORKSPACE_DIRS.flatMap((workspaceDir) =>
    readdirSync(join(REPO_ROOT, workspaceDir))
      .map((name) => join(REPO_ROOT, workspaceDir, name))
      .filter((dir) => existsSync(join(dir, 'package.json')))
      .map((dir) => ({
        dir,
        manifest: JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')) as PackageJson,
      })),
  );
}

/** Packages that are published to npm (not marked private). */
export function readPublishedPackages(): WorkspacePackage[] {
  return readWorkspacePackages().filter(({ manifest }) => !manifest.private);
}

/** The description a command has in the CLI README's command table, e.g. `login` for `canup login`. */
export function readmeCommandDescription(command: string): string | undefined {
  const readme = readFileSync(join(REPO_ROOT, CLI_README), 'utf-8');
  const row = readme.split('\n').find((line) => line.startsWith(`| \`canup ${command}\``));
  return row?.split(TABLE_CELL_SEPARATOR)[DESCRIPTION_CELL]?.trim();
}
