import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, vi } from 'vitest';
import { test as baseTest, output } from '#test/fixtures.js';
import { REPO_ROOT } from '#test/workspace.js';
import { createProgram, runProgram } from './program.js';

const PROBE_COMMAND = 'probe';

const { mockLoadCredentials } = vi.hoisted(() => ({ mockLoadCredentials: vi.fn() }));

vi.mock('./ui/output.js', () => output);
vi.mock('./auth/token-store.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./auth/token-store.js')>()),
  loadCredentials: mockLoadCredentials,
}));

const test = baseTest.extend('dir', async ({}, { onCleanup }) => {
  const dir = mkdtempSync(join(tmpdir(), 'canup-program-'));
  onCleanup(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
});

describe('--cwd', () => {
  test('changes into the given directory before the command runs', async ({ dir }) => {
    using chdir = vi.spyOn(process, 'chdir').mockImplementation(() => undefined);
    const action = vi.fn();
    const program = createProgram();
    program.command(PROBE_COMMAND).action(action);

    await program.parseAsync(['--cwd', dir, PROBE_COMMAND], { from: 'user' });

    expect(chdir).toHaveBeenCalledExactlyOnceWith(dir);
    expect(chdir).toHaveBeenCalledBefore(action);
  });

  test('leaves the directory alone when not given', async () => {
    using chdir = vi.spyOn(process, 'chdir').mockImplementation(() => undefined);
    const action = vi.fn();
    const program = createProgram();
    program.command(PROBE_COMMAND).action(action);

    await program.parseAsync([PROBE_COMMAND], { from: 'user' });

    expect(chdir).not.toHaveBeenCalled();
    expect(action).toHaveBeenCalledOnce();
  });

  test('--cwd to a missing directory prints one line and exits 2', async ({
    dir,
    output,
    processMocks,
  }) => {
    using chdir = vi.spyOn(process, 'chdir').mockImplementation(() => undefined);
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });
    const missing = join(dir, 'missing');
    const action = vi.fn();
    const program = createProgram();
    program.command(PROBE_COMMAND).action(action);

    await expect(
      program.parseAsync(['--cwd', missing, PROBE_COMMAND], { from: 'user' }),
    ).rejects.toThrow('process.exit');

    expect(output.error).toHaveBeenCalledExactlyOnceWith(`--cwd: no such directory: ${missing}`);
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
    expect(chdir).not.toHaveBeenCalled();
    expect(action).not.toHaveBeenCalled();
  });
});

describe('exit codes', () => {
  test.for([
    { name: 'an unknown command', args: ['bogus'], code: 2 },
    { name: 'an unknown option on a subcommand', args: ['actions', 'list', '--bogus'], code: 2 },
    { name: 'a missing required argument', args: ['actions', 'new'], code: 2 },
    {
      name: 'options that conflict',
      args: ['actions', 'new', 'add-caption', '--track-only', '-l', 'python'],
      code: 2,
    },
    { name: '--help', args: ['--help'], code: 0 },
    { name: '--help on a subcommand', args: ['actions', 'new', '--help'], code: 0 },
  ])('$name exits $code', async ({ args, code }, { processMocks }) => {
    using _stdout = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    using _stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });

    await expect(createProgram().parseAsync(args, { from: 'user' })).rejects.toThrow(
      'process.exit',
    );

    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(code);
  });
});

describe('a command line the CLI cannot parse', () => {
  test.for([
    { args: ['bogus'], help: 'npx @canup/cli --help' },
    { args: ['actions', 'bogus'], help: 'npx @canup/cli actions --help' },
    { args: ['actions', 'list', '--bogus'], help: 'npx @canup/cli actions list --help' },
  ])('$args points to `$help`', async ({ args, help }, { processMocks }) => {
    let written = '';
    using _stderr = vi.spyOn(process.stderr, 'write').mockImplementation((text) => {
      written += String(text);
      return true;
    });
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });

    await expect(createProgram().parseAsync(args, { from: 'user' })).rejects.toThrow(
      'process.exit',
    );

    expect(written).toContain(`Run \`${help}\` for help.`);
  });
});

describe('runProgram', () => {
  test('a command that rejects prints one line and exits 1, with no stack', async ({
    output,
    processMocks,
  }) => {
    mockLoadCredentials.mockImplementation(() => {
      throw new Error('EACCES: permission denied');
    });

    await runProgram(['node', 'canup', 'whoami']);

    expect(output.error).toHaveBeenCalledExactlyOnceWith('EACCES: permission denied');
    expect(processMocks.error).not.toHaveBeenCalled();
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});

describe('canup deploy', () => {
  test('is the same command as canup actions deploy, with --force', () => {
    const program = createProgram();
    const deploy = program.commands.find((c) => c.name() === 'deploy')!;
    const actionsDeploy = program.commands
      .find((c) => c.name() === 'actions')!
      .commands.find((c) => c.name() === 'deploy')!;

    expect(deploy.description()).toBe(actionsDeploy.description());
    expect(deploy.registeredArguments.map((a) => a.name())).toEqual(['name']);
    expect(deploy.options.map((o) => o.long)).toEqual(['--force']);
    expect(actionsDeploy.options.map((o) => o.long)).toEqual(['--force']);
  });
});

describe('help', () => {
  /** Every command under `program`, with its full name, such as `actions test`. */
  function allCommands(): { path: string; command: ReturnType<typeof createProgram> }[] {
    const walk = (command: ReturnType<typeof createProgram>, prefix: string) =>
      command.commands.flatMap((child): { path: string; command: typeof child }[] => {
        const path = `${prefix}${child.name()}`;
        return [{ path, command: child }, ...walk(child, `${path} `)];
      });
    return walk(createProgram(), '');
  }

  // One word for one thing: an argument that names an action is `name`
  // everywhere, as the CLI's messages and the docs call it.
  test.for([
    'pull',
    'deploy',
    'actions deploy',
    'actions test',
    'actions run',
    'actions remove',
    'actions new',
    'actions logs',
  ])('%s calls the action it takes `name`', (path) => {
    const found = allCommands().find((c) => c.path === path)!;
    expect(found.command.registeredArguments.map((a) => a.name())).toEqual(['name']);
  });

  // The names fingers type by habit: `ls` lists, `rm` removes, as `delete` does.
  test.for([
    ['actions list', ['ls']],
    ['secrets list', ['ls']],
    ['deps list', ['ls']],
    ['actions remove', ['rm', 'delete']],
    ['secrets remove', ['rm', 'delete']],
    ['deps remove', ['rm', 'delete']],
  ] as const)('%s also answers to %s', ([path, aliases]) => {
    const found = allCommands().find((c) => c.path === path)!;
    expect(found.command.aliases()).toEqual(aliases);
  });

  // Every confirmation a script can skip takes -y as well as --yes.
  test('every --yes has -y', () => {
    const yesOptions = allCommands().flatMap(({ path, command }) =>
      command.options.filter((o) => o.long === '--yes').map((o) => [path, o.short]),
    );
    expect(yesOptions.length).toBeGreaterThan(0);
    expect(yesOptions.filter(([, short]) => short !== '-y')).toEqual([]);
  });

  // The help speaks of your app and its code, as the docs do.
  test('no help text calls the app a project or its code scripts', () => {
    const texts = allCommands().flatMap(({ command }) => [
      command.description(),
      ...command.options.filter((o) => !o.hidden).map((o) => o.description),
    ]);
    expect(texts.filter((text) => /\bprojects?\b|\bscripts?\b/i.test(text))).toEqual([]);
  });

  // `nodejs` still works, as JavaScript, but what the CLI and its docs teach is
  // typescript, javascript or python. Changelogs keep their history.
  test('no text teaches --language nodejs', () => {
    const SKIPPED_DIRS = new Set(['node_modules', 'dist', '.preview', '.git', 'coverage']);
    const filesIn = (dir: string): string[] =>
      readdirSync(join(REPO_ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return SKIPPED_DIRS.has(entry.name) ? [] : filesIn(path);
        return /\.(ts|tsx|js|md)$/.test(entry.name) &&
          !/CHANGELOG\.md$|\.test\.ts$/.test(entry.name)
          ? [path]
          : [];
      });
    const files = filesIn('');
    const teaching = files.filter((file) =>
      /(--language|-l)[ =]nodejs\b/.test(readFileSync(join(REPO_ROOT, file), 'utf-8')),
    );
    expect(files.length).toBeGreaterThan(50);
    expect(teaching).toEqual([]);
  });

  // Each example's description starts in the same column, at least two spaces
  // after the longest command, so none runs into its command.
  test('the main help aligns each example with its description', () => {
    let help = '';
    const program = createProgram();
    program.configureOutput({ writeOut: (text) => (help += text) });
    program.outputHelp();
    const examples = help.split('\n').filter((line) => line.startsWith('  $ '));
    expect(examples.length).toBeGreaterThan(2);
    const columns = examples.map(
      (line) => /^ {2}\$ \S+(?: \S+)*? {2,}(?=\S)/.exec(line)?.[0].length,
    );
    expect(columns.every((column) => column !== undefined && column === columns[0])).toBe(true);
  });

  test('stripe connect takes the key with --key', () => {
    const found = allCommands().find((c) => c.path === 'stripe connect')!;
    const visible = found.command.options.filter((o) => !o.hidden).map((o) => o.long);
    expect(visible).toContain('--key');
    expect(visible).not.toContain('--value');
  });

  // A command whose arguments take a format shows one way to call it.
  test.for(['actions test', 'actions run', 'deps add', 'secrets set', 'pull', 'actions logs'])(
    '%s shows examples that use its own name',
    (path) => {
      const found = allCommands().find((c) => c.path === path)!;
      let help = '';
      found.command.configureOutput({ writeOut: (text) => (help += text) });
      found.command.outputHelp();
      expect(help).toContain('Examples:');
      expect(help).toContain(`$ npx @canup/cli ${path} `);
    },
  );
});
