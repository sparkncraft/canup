/**
 * Read-only access to the repository the CLI lives in, for tests that check
 * the published packages and their documentation against the code.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PackageJson } from 'type-fest';

export const REPO_ROOT = join(import.meta.dirname, '../../..');

const WORKSPACE_DIRS = ['packages', 'examples'];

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
