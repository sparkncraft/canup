import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test } from 'vitest';

// The docs that ship in the package, for coding agents: a copy of the site's
// Markdown, generated for the version they describe.
const PACKAGE_DIR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS_DIR = join(PACKAGE_DIR, 'docs');
const INDEX_FILE = join(DOCS_DIR, 'llms.txt');
const VERSION_LINE = /^These docs are for @canup\/ui and @canup\/cli (\d+\.\d+\.\d+)\b/m;
const MARKDOWN_LINK = /\[[^\]]*\]\(([^)\s]+)\)/g;

const packageJson = JSON.parse(readFileSync(join(PACKAGE_DIR, 'package.json'), 'utf-8')) as {
  version: string;
  files: string[];
  exports: Record<string, Record<string, Record<string, string>>>;
};

const docsFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? docsFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  );

describe('the docs in the package', () => {
  test('describe this version', () => {
    const index = readFileSync(INDEX_FILE, 'utf-8');

    expect(index.match(VERSION_LINE)?.[1]).toBe(packageJson.version);
  });

  test.for(docsFiles(DOCS_DIR).map((file) => relative(DOCS_DIR, file)))(
    '%s links only to pages in the package or to whole addresses, and has no pictures',
    (file) => {
      const text = readFileSync(join(DOCS_DIR, file), 'utf-8');
      const links = [...text.matchAll(MARKDOWN_LINK)].map(([, target]) => target ?? '');

      for (const target of links.filter((link) => !/^(https?:|mailto:|#)/.test(link))) {
        const path = target.split('#')[0] ?? '';
        expect(existsSync(join(DOCS_DIR, dirname(file), path)), `${file} → ${target}`).toBe(true);
      }
      expect(text).not.toMatch(/!\[/);
    },
  );

  // Bundlers follow `exports`, which names only dist: nothing in docs/ can be
  // imported, so none of it reaches a built Canva app.
  test('are packed, and cannot be imported', () => {
    expect(packageJson.files).toContain('docs');
    const targets = Object.values(packageJson.exports['.'] ?? {}).flatMap((conditions) =>
      Object.values(conditions),
    );
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.every((target) => target.startsWith('./dist/'))).toBe(true);
    expect(Object.keys(packageJson.exports)).toEqual(['.']);
  });
});
