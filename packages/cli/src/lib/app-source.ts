import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { CANUP_DIR } from '../config/project-config.js';

/** Where Canva's starter kit keeps the app; beside it are examples and templates that are not the app. */
const SOURCE_DIR = 'src';

/** Folders that hold no source of the app itself. */
const SKIPPED_FOLDERS: ReadonlySet<string> = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
  'tests',
  '__tests__',
  '__mocks__',
  CANUP_DIR,
]);
const SOURCE_FILE = /\.[jt]sx?$/;
const TEST_FILE = /\.(test|spec|stories|tests)\./;

/** Comments that start their line: elsewhere `/*` may be in a string, as in `accept="image/*"`. */
const COMMENTS = /^[ \t]*(?:\{\s*)?\/\*[\s\S]*?\*\/|^[ \t]*\/\/.*$/gm;

const USES_CANUP = /from\s+['"]@canup\/ui['"]/;
const RUNS_AN_ACTION = /<ActionButton\b|\buseAction\s*[<(]/;
const SHOWS_SUBSCRIPTION = /<SubscriptionStatus\b|\buseSubscription\(/;
const HAS_BUTTON = /<Button\b/;
/** An action named in place: in a CanUp component's `action`, or as a hook's first argument. */
const NAMED_ACTION =
  /(?:<Action(?:Button|Credits)\b(?:=>|[^>])*?\saction=\{?\s*|\buse(?:Action|Credits)(?:<[^()]*>)?\(\s*)["'`]([^"'`$]+)["'`]/g;

/** What an app's own code says about its use of CanUp. */
export interface AppSource {
  /** The known actions its code names, once it has something that runs one; those a component or hook names come first. */
  usedActions: string[];
  /** Actions it asks CanUp for that are not among the known ones. */
  unknownActions: string[];
  /** Whether it shows the subscription, which is where people manage it. */
  showsSubscription: boolean;
  /** Files with one of Canva's buttons, relative to the project. */
  filesWithButtons: string[];
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.') || SKIPPED_FOLDERS.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return entry.isFile() && SOURCE_FILE.test(entry.name) && !TEST_FILE.test(entry.name)
      ? [path]
      : [];
  });
}

const quotes = (text: string, value: string): boolean =>
  ['"', "'", '`'].some((quote) => text.includes(`${quote}${value}${quote}`));

/**
 * Read how an app uses CanUp from its source: `src/`, or the whole project
 * without one. It looks for names, not for syntax, so an action kept in a
 * constant counts too. The app's own type check finds what this can't.
 */
export function readAppSource(projectDir: string, knownActions: string[]): AppSource {
  const sourceDir = join(projectDir, SOURCE_DIR);
  const files = sourceFiles(existsSync(sourceDir) ? sourceDir : projectDir).map((path) => ({
    path: relative(projectDir, path),
    text: readFileSync(path, 'utf-8').replace(COMMENTS, ''),
  }));
  const withCanup = files.filter(({ text }) => USES_CANUP.test(text));
  const named = withCanup.flatMap(({ text }) =>
    [...text.matchAll(NAMED_ACTION)].map((match) => match[1]),
  );
  const mentioned = knownActions.filter((action) => files.some(({ text }) => quotes(text, action)));
  const runsAnAction = withCanup.some(({ text }) => RUNS_AN_ACTION.test(text));
  return {
    usedActions: runsAnAction
      ? [...new Set([...named.filter((action) => knownActions.includes(action)), ...mentioned])]
      : [],
    unknownActions: [...new Set(named)].filter((action) => !knownActions.includes(action)),
    showsSubscription: withCanup.some(({ text }) => SHOWS_SUBSCRIPTION.test(text)),
    filesWithButtons: files.filter(({ text }) => HAS_BUTTON.test(text)).map(({ path }) => path),
  };
}
