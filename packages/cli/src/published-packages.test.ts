import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT, readPublishedPackages, readWorkspacePackages } from '#test/workspace.js';

const LICENSE_FILE = 'LICENSE';
const CHANGELOG_FILE = 'CHANGELOG.md';

const PUBLISHED = readPublishedPackages().map(({ dir, manifest }) => ({
  name: manifest.name,
  version: manifest.version,
  dir,
}));

function readIfExists(path: string): string | null {
  return existsSync(path) ? readFileSync(path, 'utf-8') : null;
}

describe('published packages', () => {
  test.for(PUBLISHED)('$name ships the repository licence', ({ dir }) => {
    const rootLicense = readFileSync(join(REPO_ROOT, LICENSE_FILE), 'utf-8');

    expect(readIfExists(join(dir, LICENSE_FILE))).toBe(rootLicense);
  });

  test.for(PUBLISHED)('$name has a changelog entry for its version', ({ dir, version }) => {
    const headings = (readIfExists(join(dir, CHANGELOG_FILE)) ?? '')
      .split('\n')
      .filter((line) => line.startsWith('## '));

    expect(headings).toContain(`## ${version}`);
  });
});

/** `[major, minor, patch]` of a plain version such as `0.3.0`. */
function versionParts(version: string): number[] {
  return version.split('.').map(Number);
}

/**
 * Whether the caret range `range` admits `version`: same major, and for 0.x
 * the same minor, at or above the range's own version.
 */
function caretAdmits(range: string, version: string): boolean {
  if (!range.startsWith('^')) return false;
  const [major, minor, patch] = versionParts(range.slice(1));
  const [vMajor, vMinor, vPatch] = versionParts(version);
  if (major !== vMajor || (major === 0 && minor !== vMinor)) return false;
  return vMinor! > minor! || (vMinor === minor && vPatch! >= patch!);
}

// A package of this repository, such as the example app, names a package it
// publishes by an npm range, so a copy of it installs from npm; the range
// admits the version here, so inside the repository pnpm links the local one.
describe('workspace dependencies', () => {
  const versions = new Map(PUBLISHED.map(({ name, version }) => [name, version]));
  const uses = readWorkspacePackages().flatMap(({ manifest }) =>
    Object.entries({ ...manifest.dependencies, ...manifest.devDependencies })
      .filter(([name]) => versions.has(name))
      .map(([name, range]) => ({ user: manifest.name, name, range: range! })),
  );

  test.for(uses)(
    "$user asks for $name at a range that admits this repository's version",
    ({ name, range }) => {
      expect(caretAdmits(range, versions.get(name)!), `${name}@${range}`).toBe(true);
    },
  );
});
