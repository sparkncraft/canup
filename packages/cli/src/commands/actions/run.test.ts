import { describe, expect, vi } from 'vitest';
import type { Mock } from 'vitest';
import { writeFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { CanupError } from '@canup/contracts';
import {
  test as baseTest,
  output,
  client,
  spinner,
  project,
  type MockSpinner,
} from '#test/fixtures.js';

const test = baseTest.extend('tmpFile', async ({}, { onCleanup }) => {
  const file = join(tmpdir(), `canup-run-test-${Date.now()}.json`);
  onCleanup(() => {
    try {
      unlinkSync(file);
    } catch {
      /* file may not exist */
    }
  });
  return file;
});

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../../ui/output.js', () => output);
vi.mock('../../ui/spinner.js', () => spinner);

/** A deployed, code-backed action returned by listActionsWithScript. */
function deployedAction(slug: string, code = 'def handler(p, c): return 1', language = 'python') {
  return {
    id: `act-${slug}`,
    slug,
    language,
    deployed: true,
    contentHash: 'hash',
    script: code,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

/** A track-only action (no deployed code, no language). */
function trackOnlyAction(slug: string) {
  return {
    id: `act-${slug}`,
    slug,
    language: null,
    deployed: false,
    contentHash: null,
    script: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

/** Register `canup actions run` on a fresh program and run it with `args`. */
async function runActionsRun(...args: string[]): Promise<void> {
  const { Command } = await import('commander');
  const { registerActionsRunAction } = await import('../../commands/actions/run.js');

  const program = new Command();
  registerActionsRunAction(program.command('actions'));

  await program.parseAsync(['actions', 'run', ...args], { from: 'user' });
}

/** The spinner double the command started. */
function startedSpinner(spinner: MockSpinner): { succeed: Mock; fail: Mock } {
  return spinner.createSpinner.mock.results[0]?.value as { succeed: Mock; fail: Mock };
}

describe('actions run command', () => {
  describe('command handler', () => {
    test('fetches deployed code then invokes the test endpoint with no params', async ({
      client,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([
        deployedAction('my-action', 'def handler(p, c): return 1', 'python'),
      ]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 50, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(client.listActionsWithScript).toHaveBeenCalledWith('test-app-id');
      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        'def handler(p, c): return 1',
        'python',
        {},
        'my-action',
      );
    });

    test('forwards inline JSON params to the test endpoint', async ({ client, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 50, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action', '--params', '{"key":"val"}'], {
        from: 'user',
      });

      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        expect.any(String),
        'python',
        { key: 'val' },
        'my-action',
      );
    });

    test('reads params from a JSON file path', async ({ client, tmpFile, processMocks }) => {
      writeFileSync(tmpFile, JSON.stringify({ fromFile: true, count: 3 }));

      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 50, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action', '--params', tmpFile], {
        from: 'user',
      });

      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        expect.any(String),
        'python',
        { fromFile: true, count: 3 },
        'my-action',
      );
    });

    test('normalizes nodejs-variant languages to nodejs for the API', async ({
      client,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([
        deployedAction('my-action', 'export const handler = () => 1', 'nodejs'),
      ]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 5, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        'export const handler = () => 1',
        'nodejs',
        {},
        'my-action',
      );
    });

    test('displays success result with return value and duration', async ({
      client,
      spinner,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: { answer: 42 }, durationMs: 120, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(startedSpinner(spinner).succeed).toHaveBeenCalledWith('Run succeeded');
      expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('"answer": 42'));
      expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('120ms'));
    });

    test('displays success result with printOutput', async ({ client, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 50, printOutput: 'hello from action' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(processMocks.log).toHaveBeenCalledWith('Output:');
      expect(processMocks.log).toHaveBeenCalledWith('hello from action');
    });

    test('displays error result with error type and message', async ({
      client,
      output,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: false,
        error: {
          type: 'TypeError',
          message: 'x is not defined',
          durationMs: 80,
          printOutput: '',
        },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(output.error).toHaveBeenCalledWith('TypeError: x is not defined');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('displays error result with stack trace', async ({ client, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: false,
        error: {
          type: 'ReferenceError',
          message: 'foo is not defined',
          stackTrace: 'at line 10\n  at handler',
          durationMs: 60,
          printOutput: '',
        },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(processMocks.error).toHaveBeenCalledWith('at line 10\n  at handler');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('displays error print output before error message', async ({ client, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: false,
        error: { type: 'Error', message: 'fail', durationMs: 10, printOutput: 'debug output here' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(processMocks.log).toHaveBeenCalledWith('Output:');
      expect(processMocks.log).toHaveBeenCalledWith('debug output here');
    });

    test('formats duration in seconds when >= 1000ms', async ({ client, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: { value: 1 }, durationMs: 2500, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('2.5s'));
    });

    test('a track-only action has no code to run', async ({ client, output, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([trackOnlyAction('observe')]);

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'observe'], { from: 'user' });

      expect(output.error).toHaveBeenCalledWith(
        'observe is track only: your Canva app runs it, so it has no code to run.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(client.testCode).not.toHaveBeenCalled();
    });

    test('an action with no code deployed yet says to deploy it', async ({
      client,
      output,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([
        { ...deployedAction('resize'), script: undefined, contentHash: null, deployed: false },
      ]);

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      registerActionsRunAction(program.command('actions'));

      await program.parseAsync(['actions', 'run', 'resize'], { from: 'user' });

      expect(output.error).toHaveBeenCalledWith("Action 'resize' has no deployed code to run.");
      expect(output.hint).toHaveBeenCalledWith(expect.stringContaining('deploy resize'));
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('errors when the action name is not in the app', async ({
      client,
      output,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([]);

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'missing'], { from: 'user' });

      expect(output.error).toHaveBeenCalledWith('Action not found: missing');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(client.testCode).not.toHaveBeenCalled();
    });

    test('handles 401 error with authentication message', async ({
      client,
      output,
      processMocks,
    }) => {
      const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
      client.listActionsWithScript.mockRejectedValue(apiError);

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(output.error).toHaveBeenCalledWith('Not authenticated.');
      expect(output.hint).toHaveBeenCalledWith(
        'Run `npx @canup/cli init` to create a new key for this app.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('handles 404 error from the server with action name', async ({
      client,
      output,
      processMocks,
    }) => {
      const apiError = new CanupError('ACTION_NOT_FOUND', 'Not found', 404);
      client.listActionsWithScript.mockRejectedValue(apiError);

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'nonexistent-action'], { from: 'user' });

      expect(output.error).toHaveBeenCalledWith('Action not found: nonexistent-action');
      expect(output.hint).toHaveBeenCalledWith(
        'Deploy the action first with `npx @canup/cli deploy nonexistent-action`.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('handles generic API error', async ({ client, output, processMocks }) => {
      client.listActionsWithScript.mockRejectedValue(new Error('Network timeout'));

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action'], { from: 'user' });

      expect(output.error).toHaveBeenCalledWith('Run failed: Network timeout');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });
  });

  describe('run output', () => {
    test('a failed result ends the spinner with fail, never succeed', async ({
      client,
      spinner,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: false,
        error: {
          type: 'ValueError',
          message: 'bad input',
          stackTrace: null,
          durationMs: 5,
          printOutput: '',
        },
      });

      await runActionsRun('my-action');

      expect(spinner.createSpinner).toHaveBeenCalledWith('Running my-action...');
      expect(startedSpinner(spinner).fail).toHaveBeenCalledWith('Run failed');
      expect(startedSpinner(spinner).succeed).not.toHaveBeenCalled();
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('a request that throws fails the spinner with its running text', async ({
      client,
      output,
      spinner,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockRejectedValue(
        new CanupError('TRANSPORT_ERROR', "Couldn't reach test.api (ECONNREFUSED)."),
      );

      await runActionsRun('my-action');

      expect(startedSpinner(spinner).fail).toHaveBeenCalledWith('Running my-action...');
      expect(output.error).toHaveBeenCalledWith(
        "Run failed: Couldn't reach test.api (ECONNREFUSED).",
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('an ACTION_TIMED_OUT result prints the message alone', async ({
      client,
      output,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: false,
        error: {
          type: 'ACTION_TIMED_OUT',
          message: 'Action timed out after 35 s.',
          stackTrace: null,
          durationMs: 35000,
          printOutput: '',
        },
      });

      await runActionsRun('my-action');

      expect(output.error).toHaveBeenCalledWith('Action timed out after 35 s.');
      expect(output.error).not.toHaveBeenCalledWith(expect.stringContaining('ACTION_TIMED_OUT'));
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('a script error prints Type: message once', async ({ client, output, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: false,
        error: {
          type: 'TypeError',
          message: 'x is not defined',
          stackTrace: 'TypeError: x is not defined\n    at handler (index.mjs:3:9)',
          durationMs: 8,
          printOutput: '',
        },
      });

      await runActionsRun('my-action');

      expect(output.error).toHaveBeenCalledTimes(1);
      expect(output.error).toHaveBeenCalledWith('TypeError: x is not defined');
      expect(processMocks.error).toHaveBeenCalledWith('    at handler (index.mjs:3:9)');
      expect(processMocks.error).not.toHaveBeenCalledWith(
        expect.stringContaining('x is not defined'),
      );
    });

    test('a Python traceback prints Type: message once', async ({
      client,
      output,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: false,
        error: {
          type: 'ValueError',
          message: 'boom',
          stackTrace:
            'Traceback (most recent call last):\n' +
            '  File "my-action.py", line 2, in handler\n' +
            "    raise ValueError('boom')\n" +
            'ValueError: boom\n',
          durationMs: 8,
          printOutput: '',
        },
      });

      await runActionsRun('my-action');

      expect(output.error).toHaveBeenCalledTimes(1);
      expect(output.error).toHaveBeenCalledWith('ValueError: boom');
      expect(processMocks.error).toHaveBeenCalledWith(
        'Traceback (most recent call last):\n' +
          '  File "my-action.py", line 2, in handler\n' +
          "    raise ValueError('boom')",
      );
      expect(processMocks.error).not.toHaveBeenCalledWith(
        expect.stringContaining('ValueError: boom'),
      );
    });

    test('a null result prints Returned: null', async ({ client, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 12, printOutput: '' },
      });

      await runActionsRun('my-action');

      expect(processMocks.log).toHaveBeenCalledWith('Returned: null (12ms)');
    });
  });

  describe('parseParams (tested indirectly through command)', () => {
    // A run's params reach the action as an object: CanUp refuses anything
    // else, so a local test must not accept it either.
    test.for(['[1]', '"text"', '42', 'null'])(
      'params that are not a JSON object (%s) exit with a usage error',
      async (params, { client, output, processMocks }) => {
        client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);

        const { Command } = await import('commander');
        const { registerActionsRunAction } = await import('../../commands/actions/run.js');
        const program = new Command();
        registerActionsRunAction(program.command('actions'));
        await program.parseAsync(['actions', 'run', 'my-action', '--params', params], {
          from: 'user',
        });

        expect(output.error).toHaveBeenCalledWith(
          'Invalid --params: must be a JSON object, like \'{"prompt":"hello"}\'.',
        );
        expect(processMocks.exit).toHaveBeenCalledWith(2);
      },
    );

    test('exits with error for invalid inline JSON', async ({ client, output, processMocks }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 10, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action', '--params', '{invalid json}'], {
        from: 'user',
      });

      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        'Invalid --params: failed to parse JSON string.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(2);
    });

    test('exits with error for file containing invalid JSON', async ({
      client,
      output,
      tmpFile,
      processMocks,
    }) => {
      writeFileSync(tmpFile, 'not valid json content');

      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 10, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(['actions', 'run', 'my-action', '--params', tmpFile], {
        from: 'user',
      });

      expect(output.error).toHaveBeenCalledWith(
        expect.stringContaining('Invalid --params: failed to parse JSON from file'),
      );
      expect(processMocks.exit).toHaveBeenCalledWith(2);
    });

    test('exits with error for non-existent file path that does not look like JSON', async ({
      client,
      output,
      processMocks,
    }) => {
      client.listActionsWithScript.mockResolvedValue([deployedAction('my-action')]);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 10, printOutput: '' },
      });

      const { Command } = await import('commander');
      const { registerActionsRunAction } = await import('../../commands/actions/run.js');

      const program = new Command();
      const actions = program.command('actions');
      registerActionsRunAction(actions);

      await program.parseAsync(
        [
          'actions',
          'run',
          'my-action',
          '--params',
          '/tmp/nonexistent-file-that-does-not-exist.json',
        ],
        { from: 'user' },
      );

      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        'Invalid --params: there is no file /tmp/nonexistent-file-that-does-not-exist.json. Give a JSON object, such as \'{"prompt":"hello"}\', or the path of a file holding one.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(2);
    });
  });
});
