// Copies the CanUp docs from the site into @canup/ui, as Markdown files for
// coding agents, or checks that the copy still matches the site.
//
//   node scripts/docs.mjs pull <site>          write packages/ui/docs/ from <site>
//   node scripts/docs.mjs check <site> [dir]   exit 1 when the docs in [dir] differ
//                                              from <site> (default packages/ui/docs/)
//
// <site> serves the docs: https://canup.link once they are live, or a local
// server of the site before a release. Pages link to each other with whole
// canup.link addresses; in the copy those become relative paths, so an agent
// reads the pages that came with the installed version.

import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOCS_DIR = fileURLToPath(new URL('../packages/ui/docs/', import.meta.url));
const CANONICAL_ORIGIN = 'https://canup.link';
const INDEX_FILE = 'llms.txt';
/** The docs' home page, `/docs.md` on the site. */
const HOME_FILE = 'index.md';
/** A page's address on the site: `/docs.md` or `/docs/<path>.md`, with an optional heading. */
const PAGE_ADDRESS = /https:\/\/canup\.link\/docs(\/[a-z0-9/-]+)?\.md(#[a-z0-9-]+)?/g;
const LLMS_ADDRESS = /https:\/\/canup\.link\/llms\.txt/g;
/** Each page opens with a pointer to llms.txt, for an agent that lands on it from a search. */
const SITE_POINTER = /^> Adding CanUp to a Canva app\? Start from .*\n\n/;
const PICTURE = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
const VERSION_LINE = /^These docs are for @canup\/ui and @canup\/cli \d+\.\d+\.\d+\b/m;

/** The file in the copy for a page's path on the site, such as `reference/cli.md`. */
const fileFor = (path) => (path ? `${path.slice(1)}.md` : HOME_FILE);

/** A link from `from` to `to`, both files of the copy, as Markdown wants it. */
const linkBetween = (from, to) => {
  const link = posix.relative(posix.dirname(from), to);
  return link.startsWith('.') ? link : `./${link}`;
};

/** The page as it goes in the copy: links between pages relative, pictures as links. */
export function forPackage(markdown, file) {
  return markdown
    .replace(SITE_POINTER, '')
    .replace(PAGE_ADDRESS, (_address, path, hash = '') => linkBetween(file, fileFor(path)) + hash)
    .replace(LLMS_ADDRESS, linkBetween(file, INDEX_FILE))
    .replace(PICTURE, (_picture, alt, src) => `[Screenshot: ${alt}](${src})`);
}

async function fetchText(site, address) {
  const url = address.replace(CANONICAL_ORIGIN, site);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

/** Every file of the copy, by its path in packages/ui/docs/. */
async function docsFrom(site) {
  const index = await fetchText(site, `${CANONICAL_ORIGIN}/${INDEX_FILE}`);
  if (!VERSION_LINE.test(index)) {
    throw new Error(`${site}/${INDEX_FILE} doesn't say which version its docs are for.`);
  }
  const paths = [...new Set([...index.matchAll(PAGE_ADDRESS)].map(([, path]) => path ?? ''))];
  const files = new Map([[INDEX_FILE, forPackage(index, INDEX_FILE)]]);
  for (const path of paths) {
    const markdown = await fetchText(site, `${CANONICAL_ORIGIN}/docs${path}.md`);
    files.set(fileFor(path), forPackage(markdown, fileFor(path)));
  }
  return files;
}

/** Every file under `dir`, by its path from `root`. */
const filesIn = (root, dir = root) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesIn(root, join(dir, entry.name))
      : [relative(root, join(dir, entry.name)).split('\\').join('/')],
  );

async function pull(site) {
  const files = await docsFrom(site);
  rmSync(DOCS_DIR, { recursive: true, force: true });
  for (const [file, text] of files) {
    mkdirSync(dirname(join(DOCS_DIR, file)), { recursive: true });
    writeFileSync(join(DOCS_DIR, file), text);
  }
  console.log(`Wrote ${files.size} files to packages/ui/docs/ from ${site}.`);
}

const readOrNull = (dir, file) => {
  try {
    return readFileSync(join(dir, file), 'utf-8');
  } catch {
    return null;
  }
};

async function check(site, dir = DOCS_DIR) {
  const files = await docsFrom(site);
  const differ = [...files]
    .filter(([file, text]) => readOrNull(dir, file) !== text)
    .map(([file]) => file);
  const extra = filesIn(dir).filter((file) => !files.has(file));
  if (differ.length + extra.length === 0) {
    console.log(`${dir} matches ${site}.`);
    return;
  }
  console.error(`${dir} differs from ${site}:`);
  for (const file of [...differ, ...extra]) console.error(`  ${file}`);
  process.exitCode = 1;
}

const COMMANDS = { pull, check };

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, site, dir] = process.argv.slice(2);
  if (!(command in COMMANDS) || !site) {
    console.error(
      'Usage: node scripts/docs.mjs pull <site> | check <site> [dir], such as https://canup.link',
    );
    process.exit(2);
  }
  await COMMANDS[command](site.replace(/\/$/, ''), dir);
}
