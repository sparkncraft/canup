import { existsSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Command } from 'commander';
import { describe, expect, test } from 'vitest';
import { REPO_ROOT, readPublishedPackages, readWorkspacePackages } from '#test/workspace.js';
import { bin, name as cliPackageName } from '../package.json';
import { createProgram } from './program.js';

const CODE_FENCE = '```';
const INLINE_CODE = /`([^`]+)`/g;
const COMMAND_SEPARATOR = /&&|\|\||[;|]/;
const SHELL_COMMENT = /\s#.*$/;
const SHELL_PROMPT = /^\$\s+/;
const PLACEHOLDER = /^[<[]/;
const ALTERNATIVES_SEPARATOR = '/';
const WORKSPACE_PROTOCOL = 'workspace:';
const LOGIN_DESCRIBED_AS_OAUTH = 'GitHub OAuth';
const CLI_BIN = Object.keys(bin)[0];
/** The npm scope of this repository's packages, such as `@canup/`. */
const OWN_SCOPE = cliPackageName.slice(0, cliPackageName.indexOf('/') + 1);
/** Fence languages read as shell; an untagged fence is read as shell too. */
const SHELL_LANGUAGES = new Set(['', 'sh', 'bash', 'zsh', 'shell', 'console']);
const SAMPLE_README = join(REPO_ROOT, 'SAMPLE.md');

/** Commands that add packages: every non-flag argument is a package name. */
const INSTALL_COMMANDS = ['npm install', 'npm i', 'npm add', 'pnpm add', 'yarn add'];
/** Commands that run a package: the first non-flag argument is the package name. */
const RUN_PACKAGE_COMMANDS = ['npx', 'pnpm dlx'];
/** Commands that install a project's dependencies with npm. */
const NPM_PROJECT_INSTALL_COMMANDS = ['npm install', 'npm i', 'npm ci'];

interface Snippet {
  file: string;
  line: number;
  tokens: string[];
}

const READMES = [
  join(REPO_ROOT, 'README.md'),
  ...readWorkspacePackages().map(({ dir }) => join(dir, 'README.md')),
].filter((file) => existsSync(file));

/** Every shell command in Markdown's shell fences and inline code spans, split into tokens. */
function commandsIn(markdown: string, file: string): Snippet[] {
  const snippets: Snippet[] = [];
  let fenceLanguage: string | null = null;
  markdown.split('\n').forEach((text, index) => {
    const trimmed = text.trim();
    if (trimmed.startsWith(CODE_FENCE)) {
      fenceLanguage =
        fenceLanguage === null
          ? trimmed.slice(CODE_FENCE.length).trim().split(/\s+/)[0].toLowerCase()
          : null;
      return;
    }
    if (fenceLanguage !== null && !SHELL_LANGUAGES.has(fenceLanguage)) return;
    const code =
      fenceLanguage === null ? [...text.matchAll(INLINE_CODE)].map((match) => match[1]) : [text];
    for (const command of code.flatMap((c) => c.split(COMMAND_SEPARATOR))) {
      const tokens = command
        .replace(SHELL_COMMENT, '')
        .trim()
        .replace(SHELL_PROMPT, '')
        .split(/\s+/)
        .filter(Boolean);
      if (tokens.length > 0) snippets.push({ file, line: index + 1, tokens });
    }
  });
  return snippets;
}

const COMMANDS = READMES.flatMap((file) => commandsIn(readFileSync(file, 'utf-8'), file));
const PUBLISHED = new Set(readPublishedPackages().map(({ manifest }) => manifest.name));
const PROGRAM = createProgram();

function where({ file, line, tokens }: Snippet): string {
  return `${relative(REPO_ROOT, file)}:${line}: ${tokens.join(' ')}`;
}

/** The arguments after `command` when the snippet starts with it, else null. */
function argumentsAfter(tokens: string[], command: string): string[] | null {
  const words = command.split(' ');
  return words.every((word, i) => tokens[i] === word) ? tokens.slice(words.length) : null;
}

function withoutVersion(spec: string): string {
  const versionAt = spec.lastIndexOf('@');
  return versionAt > 0 ? spec.slice(0, versionAt) : spec;
}

function nonFlags(args: string[]): string[] {
  return args.filter((arg) => !arg.startsWith('-'));
}

/** Package names a snippet installs or runs. */
function packagesNamed(tokens: string[]): string[] {
  for (const command of INSTALL_COMMANDS) {
    const args = argumentsAfter(tokens, command);
    if (args) return nonFlags(args).map(withoutVersion);
  }
  for (const command of RUN_PACKAGE_COMMANDS) {
    const args = argumentsAfter(tokens, command);
    if (args) return nonFlags(args).slice(0, 1).map(withoutVersion);
  }
  return [];
}

/** A CanUp package name: one in this repository's scope, or the bare CLI name, which npm serves from someone else. */
function isCanupName(name: string): boolean {
  return name === CLI_BIN || name.startsWith(OWN_SCOPE);
}

/** Snippets that install or run a CanUp package this repository does not publish. */
function unpublishedPackages(snippets: Snippet[]): string[] {
  return snippets
    .filter(({ tokens }) =>
      packagesNamed(tokens).some((name) => isCanupName(name) && !PUBLISHED.has(name)),
    )
    .map(where);
}

/** The arguments given to the CLI, run as its binary or through npx; null when the snippet does not run it. */
function cliArguments(tokens: string[]): string[] | null {
  const binAt = tokens.indexOf(CLI_BIN);
  if (binAt >= 0) return tokens.slice(binAt + 1);
  const npxArgs = argumentsAfter(tokens, 'npx');
  if (!npxArgs) return null;
  const packageAt = npxArgs.findIndex((arg) => !arg.startsWith('-'));
  return packageAt >= 0 && withoutVersion(npxArgs[packageAt]) === cliPackageName
    ? npxArgs.slice(packageAt + 1)
    : null;
}

function takesValue(command: Command, flag: string): boolean {
  const option = command.options.find(({ long, short }) => long === flag || short === flag);
  return option ? option.required || option.optional : false;
}

function findSubcommand(command: Command, name: string): Command | undefined {
  return command.commands.find((sub) => sub.name() === name || sub.aliases().includes(name));
}

/** Commander's implicit `help [command]`: listed with the subcommands, but not in `.commands`. */
function implicitHelpCommand(command: Command): Command | undefined {
  return command
    .createHelp()
    .visibleCommands(command)
    .find((sub) => !command.commands.includes(sub));
}

/**
 * The first command path in `args` that the CLI does not have, or null when
 * every command exists. `set/list/delete` names sibling commands; `<name>`
 * and `[name]` are placeholders; `help` is passed over, so `help actions new`
 * checks `actions new`.
 */
function unknownCommand(program: Command, args: string[]): string | null {
  let command = program;
  for (let i = 0; i < args.length && command.commands.length > 0; i++) {
    const arg = args[i];
    if (arg.startsWith('-')) {
      if (takesValue(command, arg)) i++;
      continue;
    }
    if (PLACEHOLDER.test(arg)) return null;
    if (implicitHelpCommand(command)?.name() === arg) continue;
    const alternatives = arg.split(ALTERNATIVES_SEPARATOR);
    const missing = alternatives.find((name) => !findSubcommand(command, name));
    if (missing) return `${command.name()} ${missing}`;
    if (alternatives.length > 1) return null;
    command = findSubcommand(command, arg)!;
  }
  return null;
}

/** Snippets that run a CLI command that does not exist, with the missing command. */
function unknownCommands(snippets: Snippet[]): string[] {
  return snippets.flatMap((snippet) => {
    const args = cliArguments(snippet.tokens);
    const missing = args && unknownCommand(PROGRAM, args);
    return missing ? [`${where(snippet)} (no command "${missing}")`] : [];
  });
}

describe('READMEs', () => {
  test('never describe the CLI login as GitHub OAuth', () => {
    const mentions = READMES.flatMap((file) =>
      readFileSync(file, 'utf-8')
        .split('\n')
        .flatMap((text, index) =>
          text.includes(LOGIN_DESCRIBED_AS_OAUTH)
            ? [`${relative(REPO_ROOT, file)}:${index + 1}`]
            : [],
        ),
    );

    expect(mentions).toEqual([]);
  });

  test('install and run only CanUp packages this repository publishes', () => {
    expect(unpublishedPackages(COMMANDS)).toEqual([]);
  });

  test('use only commands the CLI has', () => {
    expect(unknownCommands(COMMANDS)).toEqual([]);
  });

  test('install a package with workspace dependencies from the repository root, not with npm', () => {
    const workspaceReadmes = new Set(
      readWorkspacePackages()
        .filter(({ manifest }) =>
          Object.values({ ...manifest.dependencies, ...manifest.devDependencies }).some((spec) =>
            spec?.startsWith(WORKSPACE_PROTOCOL),
          ),
        )
        .map(({ dir }) => join(dir, 'README.md')),
    );

    const npmInstalls = COMMANDS.filter(
      ({ file, tokens }) =>
        workspaceReadmes.has(file) &&
        NPM_PROJECT_INSTALL_COMMANDS.some((command) => {
          const args = argumentsAfter(tokens, command);
          return args !== null && nonFlags(args).length === 0;
        }),
    ).map(where);

    expect(npmInstalls).toEqual([]);
  });
});

describe('README rules', () => {
  test.for([
    {
      markdown: '`npx canup status`',
      flagged: ['SAMPLE.md:1: npx canup status'],
    },
    {
      markdown: '```sh\nnpm install @canup/uii\n```',
      flagged: ['SAMPLE.md:2: npm install @canup/uii'],
    },
    { markdown: '`npm install -g @canup/cli@latest`', flagged: [] },
    { markdown: '```bash\nnpm install -g @canva/cli\n```', flagged: [] },
  ])('the package rule on $markdown', ({ markdown, flagged }) => {
    expect(unpublishedPackages(commandsIn(markdown, SAMPLE_README))).toEqual(flagged);
  });

  test.for(['', 'sh', 'bash', 'zsh', 'shell'])(
    'a fence tagged "%s" is read as shell commands',
    (language) => {
      const markdown = `${CODE_FENCE}${language}\ncanup actions credits set\n${CODE_FENCE}`;

      expect(unknownCommands(commandsIn(markdown, SAMPLE_README))).toEqual([
        'SAMPLE.md:2: canup actions credits set (no command "actions credits")',
      ]);
    },
  );

  test('a console fence is read as shell commands without the $ prompt', () => {
    const markdown = `${CODE_FENCE}console\n$ npx canup status\n${CODE_FENCE}`;

    expect(unpublishedPackages(commandsIn(markdown, SAMPLE_README))).toEqual([
      'SAMPLE.md:2: npx canup status',
    ]);
  });

  test.for(['tsx', 'json'])('a fence tagged "%s" is not read as shell commands', (language) => {
    const markdown = `${CODE_FENCE}${language}\nconst canup = useCanup();\nnpm install left-pad\n${CODE_FENCE}`;

    expect(commandsIn(markdown, SAMPLE_README)).toEqual([]);
  });

  test.for([
    { markdown: '`canup help init`', flagged: [] },
    { markdown: '`canup actions help deploy`', flagged: [] },
    {
      markdown: '`canup help actions credits`',
      flagged: ['SAMPLE.md:1: canup help actions credits (no command "actions credits")'],
    },
    { markdown: '`canup --cwd examples/canva-app actions deploy my-action`', flagged: [] },
  ])('the command rule on $markdown', ({ markdown, flagged }) => {
    expect(unknownCommands(commandsIn(markdown, SAMPLE_README))).toEqual(flagged);
  });
});
