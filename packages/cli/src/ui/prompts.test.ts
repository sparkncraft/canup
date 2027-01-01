import { describe, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { CanupError } from '@canup/contracts';
import { test, output } from '#test/fixtures.js';
import { createPromptExitError, mockIsTTY } from '#test/mocks/cli.js';
import { confirmDestructive, reportPromptCancelled } from './prompts.js';

const QUESTION = 'Remove the action "hello"?';
const CTRL_C_EXIT_CODE = 130;

const { mockConfirm } = vi.hoisted(() => ({ mockConfirm: vi.fn() }));

vi.mock('@inquirer/prompts', () => ({ confirm: mockConfirm }));
vi.mock('./output.js', () => output);

describe('confirmDestructive', () => {
  test('without a TTY and without --yes it refuses with exit 2', async ({
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(undefined);

    expect(await confirmDestructive(QUESTION, {})).toBe(false);

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'This command changes data and needs confirmation.',
    );
    expect(output.hint).toHaveBeenCalledExactlyOnceWith('Run it in a terminal, or pass `--yes`.');
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  test('with the output going elsewhere it refuses too, as nobody sees the question', async ({
    processMocks,
  }) => {
    using _tty = mockIsTTY(true, false);

    expect(await confirmDestructive(QUESTION, {})).toBe(false);
    expect(processMocks.exit).toHaveBeenCalledWith(2);
  });

  test('with --yes it proceeds without asking', async ({ output, processMocks }) => {
    using _tty = mockIsTTY(undefined);

    expect(await confirmDestructive(QUESTION, { yes: true })).toBe(true);

    expect(mockConfirm).not.toHaveBeenCalled();
    expect(output.error).not.toHaveBeenCalled();
    expect(processMocks.exit).not.toHaveBeenCalled();
  });

  test('in a terminal it asks the question with No as the default', async ({ output }) => {
    using _tty = mockIsTTY(true);
    mockConfirm.mockResolvedValue(true);

    expect(await confirmDestructive(QUESTION, {})).toBe(true);

    expect(mockConfirm).toHaveBeenCalledExactlyOnceWith({ message: QUESTION, default: false });
    expect(output.info).not.toHaveBeenCalled();
  });

  test('a declined prompt returns false and prints Nothing changed.', async ({
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    mockConfirm.mockResolvedValue(false);

    expect(await confirmDestructive(QUESTION, {})).toBe(false);

    expect(output.info).toHaveBeenCalledExactlyOnceWith('Nothing changed.');
    expect(processMocks.exit).not.toHaveBeenCalled();
  });

  test('Ctrl-C prints Cancelled. and exits 130', async ({ output, processMocks }) => {
    using _tty = mockIsTTY(true);
    mockConfirm.mockRejectedValue(createPromptExitError());

    expect(await confirmDestructive(QUESTION, {})).toBe(false);

    expect(output.error).toHaveBeenCalledExactlyOnceWith('Cancelled.');
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(CTRL_C_EXIT_CODE);
  });

  test('any other prompt failure is rethrown', async ({ processMocks }) => {
    using _tty = mockIsTTY(true);
    const failure = new Error('stdin closed');
    mockConfirm.mockRejectedValue(failure);

    await expect(confirmDestructive(QUESTION, {})).rejects.toBe(failure);
    expect(processMocks.exit).not.toHaveBeenCalled();
  });
});

describe('reportPromptCancelled', () => {
  test('a prompt closed with Ctrl-C prints "Cancelled."', ({ output }) => {
    expect(reportPromptCancelled(createPromptExitError())).toBe(true);
    expect(output.error).toHaveBeenCalledWith('Cancelled.');
  });

  test.for([
    { name: 'a plain Error', err: new Error('boom') },
    { name: 'an API error', err: new CanupError('INTERNAL_ERROR', 'Server error', 500) },
    { name: 'a thrown string', err: 'ExitPromptError' },
  ])('returns false and prints nothing for $name', ({ err }, { output }) => {
    expect(reportPromptCancelled(err)).toBe(false);
    expect(output.error).not.toHaveBeenCalled();
  });
});

describe('readSecretInput', () => {
  test('returns the flag value without reading stdin', async () => {
    vi.resetModules();
    const { readSecretInput } = await import('./prompts.js');
    expect(await readSecretInput('flag-value', { prompt: 'Enter: ' })).toBe('flag-value');
  });

  test('returns an explicit empty flag value (caller guards emptiness)', async () => {
    vi.resetModules();
    const { readSecretInput } = await import('./prompts.js');
    expect(await readSecretInput('', { prompt: 'Enter: ' })).toBe('');
  });

  test('reads from the stdin pipe when no flag and not a TTY', async () => {
    const fakeStdin = Object.assign(new EventEmitter(), { isTTY: undefined });
    using _spy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);

    vi.resetModules();
    const { readSecretInput } = await import('./prompts.js');

    const promise = readSecretInput(undefined, { prompt: 'Enter: ' });
    fakeStdin.emit('data', Buffer.from(' piped-secret '));
    fakeStdin.emit('end');

    expect(await promise).toBe('piped-secret');
  });

  test('prompts for hidden input when no flag and a TTY', async () => {
    const fakeStdin = Object.assign(new EventEmitter(), {
      isTTY: true,
      setRawMode: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      setEncoding: vi.fn(),
      removeListener: vi.fn(),
    });
    using _stdinSpy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);
    using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.stubGlobal(
      'process',
      Object.create(process, { stderr: { value: { isTTY: true, write: vi.fn() } } }),
    );

    vi.resetModules();
    const { readSecretInput } = await import('./prompts.js');

    const promise = readSecretInput(undefined, { prompt: 'Enter secret: ' });
    const dataHandler = fakeStdin.listeners('data')[0] as (key: string) => void;
    dataHandler('h');
    dataHandler('i');
    dataHandler('\r');

    expect(await promise).toBe('hi');
  });
});

describe('a terminal for the input only, as some coding agents give', () => {
  test('a secret is never asked for where nobody sees the question', async () => {
    const exit = vi.fn();
    const stdin = Object.assign(new EventEmitter(), { isTTY: true, setRawMode: vi.fn() });
    vi.stubGlobal(
      'process',
      Object.create(process, {
        stdin: { value: stdin },
        stderr: { value: { isTTY: false, write: vi.fn() } },
        exit: { value: exit },
      }),
    );
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.resetModules();
    const { readSecretInput } = await import('./prompts.js');

    await readSecretInput(undefined, { prompt: 'Enter: ' });

    expect(exit).toHaveBeenCalledWith(2);
    expect(stdin.setRawMode).not.toHaveBeenCalled();
  });
});

describe('readHiddenInput', () => {
  test('resolves with typed characters on Enter', async () => {
    const fakeStdin = Object.assign(new EventEmitter(), {
      setRawMode: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      setEncoding: vi.fn(),
      removeListener: vi.fn(),
    });

    using _stdinSpy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);
    using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    vi.resetModules();
    const { readHiddenInput } = await import('./prompts.js');

    const promise = readHiddenInput('Enter secret: ');

    const dataHandler = fakeStdin.listeners('data')[0] as (key: string) => void;
    dataHandler('a');
    dataHandler('b');
    dataHandler('c');
    dataHandler('\r');

    const result = await promise;
    expect(result).toBe('abc');
    expect(fakeStdin.setRawMode).toHaveBeenCalledWith(true);
  });

  test('handles backspace on empty input without error', async () => {
    const fakeStdin = Object.assign(new EventEmitter(), {
      setRawMode: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      setEncoding: vi.fn(),
      removeListener: vi.fn(),
    });

    using _stdinSpy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);
    using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    vi.resetModules();
    const { readHiddenInput } = await import('./prompts.js');

    const promise = readHiddenInput('Enter: ');

    const dataHandler = fakeStdin.listeners('data')[0] as (key: string) => void;
    dataHandler('\x7f');
    dataHandler('a');
    dataHandler('\r');

    const result = await promise;
    expect(result).toBe('a');
  });

  test('handles backspace correctly', async () => {
    const fakeStdin = Object.assign(new EventEmitter(), {
      setRawMode: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      setEncoding: vi.fn(),
      removeListener: vi.fn(),
    });

    using _stdinSpy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);
    using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    vi.resetModules();
    const { readHiddenInput } = await import('./prompts.js');

    const promise = readHiddenInput('Enter secret: ');

    const dataHandler = fakeStdin.listeners('data')[0] as (key: string) => void;
    dataHandler('a');
    dataHandler('b');
    dataHandler('\x7f'); // backspace
    dataHandler('c');
    dataHandler('\r');

    const result = await promise;
    expect(result).toBe('ac');
  });

  test('Ctrl-C cancels with exit 130', async ({ output }) => {
    const fakeStdin = Object.assign(new EventEmitter(), {
      setRawMode: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      setEncoding: vi.fn(),
      removeListener: vi.fn(),
    });

    using _stdinSpy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);
    using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    using exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never);

    vi.resetModules();
    const { readHiddenInput } = await import('./prompts.js');

    void readHiddenInput('Enter secret: ');

    const dataHandler = fakeStdin.listeners('data')[0] as (key: string) => void;
    dataHandler('\x03'); // Ctrl+C

    expect(output.error).toHaveBeenCalledExactlyOnceWith('Cancelled.');
    expect(exitSpy).toHaveBeenCalledExactlyOnceWith(CTRL_C_EXIT_CODE);
    expect(fakeStdin.setRawMode).toHaveBeenLastCalledWith(false);
  });

  test('a pasted value ending in CR resolves without the CR', async () => {
    const fakeStdin = Object.assign(new EventEmitter(), {
      setRawMode: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      setEncoding: vi.fn(),
      removeListener: vi.fn(),
    });

    using _stdinSpy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);
    using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    vi.resetModules();
    const { readHiddenInput } = await import('./prompts.js');

    const promise = readHiddenInput('Enter secret: ');
    const dataHandler = fakeStdin.listeners('data')[0] as (key: string) => void;
    dataHandler('pasted-secret\r');

    expect(await promise).toBe('pasted-secret');
  });

  test('typed characters write nothing to stderr', async () => {
    const fakeStdin = Object.assign(new EventEmitter(), {
      setRawMode: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      setEncoding: vi.fn(),
      removeListener: vi.fn(),
    });

    using _stdinSpy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);
    const stderrCalls: string[] = [];
    using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
      stderrCalls.push(String(chunk));
      return true;
    });

    vi.resetModules();
    const { readHiddenInput } = await import('./prompts.js');

    const promise = readHiddenInput('Password: ');

    const dataHandler = fakeStdin.listeners('data')[0] as (key: string) => void;
    dataHandler('x');
    dataHandler('y');
    dataHandler('\r');

    await promise;

    expect(stderrCalls).toEqual(['Password: ', '\n']);
  });

  test('restores stdin to normal mode after completion', async () => {
    const fakeStdin = Object.assign(new EventEmitter(), {
      setRawMode: vi.fn(),
      resume: vi.fn(),
      pause: vi.fn(),
      setEncoding: vi.fn(),
      removeListener: vi.fn(),
    });

    using _stdinSpy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);
    using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

    vi.resetModules();
    const { readHiddenInput } = await import('./prompts.js');

    const promise = readHiddenInput('Enter: ');

    const dataHandler = fakeStdin.listeners('data')[0] as (key: string) => void;
    dataHandler('\r');

    await promise;

    expect(fakeStdin.setRawMode).toHaveBeenLastCalledWith(false);
    expect(fakeStdin.pause).toHaveBeenCalled();
  });
});
