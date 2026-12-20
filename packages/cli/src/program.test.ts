import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, vi } from 'vitest';
import { test as baseTest, output } from '#test/fixtures.js';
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
