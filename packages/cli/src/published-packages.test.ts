import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT, readPublishedPackages } from '#test/workspace.js';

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
