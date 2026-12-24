import { describe, expect, vi } from 'vitest';
import type { Mock } from 'vitest';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  test as baseTest,
  output,
  client,
  spinner,
  project,
  projectConfig,
  actionsDiscovery,
  type MockSpinner,
} from '#test/fixtures.js';
import { CanupError } from '@canup/contracts';

const { mockReadFileSync, mockWriteFileSync, mockRmSync, mockExistsSync } = vi.hoisted(() => ({
  mockReadFileSync: vi.fn(),
  mockWriteFileSync: vi.fn(),
  mockRmSync: vi.fn(),
  mockExistsSync: vi.fn(),
}));

const { mockSpawn, mockSpawnSync } = vi.hoisted(() => ({
  mockSpawn: vi.fn(),
  mockSpawnSync: vi.fn(),
}));

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
}));

vi.mock('../../config/project-config.js', () => projectConfig);

vi.mock('../../config/actions-discovery.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../config/actions-discovery.js')>()),
  ...actionsDiscovery,
}));

vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../../ui/output.js', () => output);
vi.mock('../../ui/spinner.js', () => spinner);

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  return {
    ...original,
    readFileSync: mockReadFileSync,
    writeFileSync: mockWriteFileSync,
    rmSync: mockRmSync,
    existsSync: mockExistsSync,
  };
});

vi.mock('node:child_process', () => ({
  spawn: mockSpawn,
  spawnSync: mockSpawnSync,
}));

/** Each local run's wrapper folder is really removed, so no test leaves one behind. */
const test = baseTest.extend('wrapperCleanup', { auto: true }, async () => {
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  mockRmSync.mockImplementation(fs.rmSync);
  // An action with no imports, unless a test gives it code of its own.
  mockReadFileSync.mockReturnValue('');
});

function createMockProcess(
  stdoutData: string,
  stderrData: string,
  [exitCode, signal]: [number | null, NodeJS.Signals | null] = [0, null],
) {
  const proc = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter };
  proc.stdout = new EventEmitter();
  proc.stderr = new EventEmitter();
  setTimeout(() => {
    if (stdoutData) proc.stdout.emit('data', Buffer.from(stdoutData));
    if (stderrData) proc.stderr.emit('data', Buffer.from(stderrData));
    proc.emit('close', exitCode, signal);
  }, 5);
  return proc;
}

/**
 * The local runner for real: the wrapper is written to disk and run by node
 * itself. The fixture is an empty directory for the action file.
 */
const testWithRealRunner = test.extend('actionDir', async ({}, { onCleanup }) => {
  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  const childProcess =
    await vi.importActual<typeof import('node:child_process')>('node:child_process');
  mockExistsSync.mockImplementation(fs.existsSync);
  mockReadFileSync.mockImplementation(fs.readFileSync);
  mockWriteFileSync.mockImplementation(fs.writeFileSync);
  mockRmSync.mockImplementation(fs.rmSync);
  mockSpawn.mockImplementation(childProcess.spawn);
  mockSpawnSync.mockImplementation(childProcess.spawnSync);

  const dir = fs.mkdtempSync(join(tmpdir(), 'canup-local-test-'));
  onCleanup(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  return dir;
});

async function runTest(...extraArgs: string[]) {
  const { Command } = await import('commander');
  const { registerActionsTestAction } = await import('../../commands/actions/test.js');

  const program = new Command();
  const actions = program.command('actions');
  registerActionsTestAction(actions);

  await program.parseAsync(['actions', 'test', ...extraArgs], { from: 'user' });
}

const realFs = await vi.importActual<typeof import('node:fs')>('node:fs');

/** How the CLI exits when stopped by a signal: 128 plus the signal's number. */
const SIGNAL_EXIT_CODES = { SIGHUP: 129, SIGINT: 130, SIGTERM: 143 } as const;

/** A temp folder of the test's own, which os.tmpdir() returns while the test runs. */
function sharedTempFolder() {
  const path = realFs.mkdtempSync(join(tmpdir(), 'canup-shared-temp-'));
  vi.stubEnv('TMPDIR', path);
  return { path, [Symbol.dispose]: () => realFs.rmSync(path, { recursive: true, force: true }) };
}

/**
 * Make the mocked `process.exit` do what the real one does to a run's folder:
 * run the `exit` listeners added since, and nothing after it, such as a
 * `finally`, has a say. Returns what `tempDir` held at each exit.
 */
function exitForReal(processMocks: { exit: Mock }, tempDir: string): string[][] {
  const listenersBefore = new Set(process.listeners('exit'));
  const atExit: string[][] = [];
  processMocks.exit.mockImplementation((code?: number) => {
    for (const listener of process.listeners('exit')) {
      if (!listenersBefore.has(listener)) listener(code ?? 0);
    }
    atExit.push(realFs.readdirSync(tempDir));
  });
  return atExit;
}

/** The spinner double the command started. */
function startedSpinner(spinner: MockSpinner): { succeed: Mock; fail: Mock } {
  return spinner.createSpinner.mock.results[0]?.value as { succeed: Mock; fail: Mock };
}

/** The wrapper script the command wrote for the subprocess. */
function writtenWrapper(): string {
  return mockWriteFileSync.mock.calls[0]?.[1] as string;
}

/** The `context` object a wrapper passes to the handler (embedded as a JSON string literal). */
function wrapperContext(wrapper: string): Record<string, unknown> {
  const literal = /^(?:const )?context = (?:json\.loads|JSON\.parse)\((".*")\)/m.exec(wrapper)?.[1];
  return JSON.parse(JSON.parse(literal ?? 'null') as string) as Record<string, unknown>;
}

const REMOTE_ACTION = {
  id: 'act_1',
  slug: 'nonexistent',
  deployed: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('actions test command', () => {
  describe('remote test (--remote)', () => {
    test('sends code to API and displays success result', async ({
      client,
      spinner,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);

      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: { answer: 42 }, durationMs: 120, printOutput: '' },
      });

      mockReadFileSync.mockReturnValue('def handler(p, c): return {"answer": 42}');

      await runTest('my-script.py', '--remote');

      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        'def handler(p, c): return {"answer": 42}',
        'python',
        {},
        'my-script',
      );
      expect(startedSpinner(spinner).succeed).toHaveBeenCalledWith('Test passed');
    });

    test('sends JSON params when --params is provided', async ({ client, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 50, printOutput: '' },
      });

      mockReadFileSync.mockReturnValue('def handler(p, c): pass');

      await runTest('my-script.py', '--remote', '--params', '{"key":"val"}');

      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        'def handler(p, c): pass',
        'python',
        { key: 'val' },
        'my-script',
      );
    });

    test('displays error result for failed remote test', async ({
      client,
      output,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);

      client.testCode.mockResolvedValue({
        ok: false,
        error: {
          type: 'TypeError',
          message: 'x is not defined',
          stackTrace: 'at line 5',
          durationMs: 80,
          printOutput: 'debug info',
        },
      });

      mockReadFileSync.mockReturnValue('export const handler = () => { throw new Error() }');

      await runTest('handler.ts', '--remote');

      expect(output.error).toHaveBeenCalledWith(
        expect.stringContaining('TypeError: x is not defined'),
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('normalizes nodejs-ts language to nodejs for API call', async ({
      client,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);

      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: 'ok', durationMs: 30, printOutput: '' },
      });

      mockReadFileSync.mockReturnValue('export const handler = () => "ok"');

      await runTest('handler.ts', '--remote');

      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        expect.any(String),
        'nodejs',
        {},
        'handler',
      );
    });

    test('resolves bare name from convention directory for remote test', async ({
      client,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);

      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

      actionsDiscovery.resolveActionByName.mockReturnValue({
        name: 'my-action',
        filePath: '/project/canup/actions/my-action.py',
        language: 'python',
      });

      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 10, printOutput: '' },
      });

      mockReadFileSync.mockReturnValue('def handler(p, c): pass');

      await runTest('my-action', '--remote');

      expect(actionsDiscovery.resolveActionByName).toHaveBeenCalledWith(
        '/project/canup/actions',
        'my-action',
      );
      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        'def handler(p, c): pass',
        'python',
        {},
        'my-action',
      );
    });

    test('displays print output for successful remote test', async ({ client, processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 50, printOutput: 'debug log' },
      });
      mockReadFileSync.mockReturnValue('def handler(p, c): pass');

      await runTest('my-script.py', '--remote');

      expect(processMocks.log).toHaveBeenCalledWith('Output:');
      expect(processMocks.log).toHaveBeenCalledWith('debug log');
    });

    test('a failed remote test ends the spinner with fail, never succeed', async ({
      client,
      spinner,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);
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
      mockReadFileSync.mockReturnValue('def handler(p, c): pass');

      await runTest('my-script.py', '--remote');

      expect(spinner.createSpinner).toHaveBeenCalledWith('Testing my-script on CanUp...');
      expect(startedSpinner(spinner).fail).toHaveBeenCalledWith('Test failed');
      expect(startedSpinner(spinner).succeed).not.toHaveBeenCalled();
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('a null remote result prints Returned: null', async ({ client, processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 40, printOutput: '' },
      });
      mockReadFileSync.mockReturnValue('def handler(p, c): return None');

      await runTest('my-script.py', '--remote');

      expect(processMocks.log).toHaveBeenCalledWith('Returned: null (40ms)');
    });
  });

  describe('local test (default)', () => {
    test('spawns python3 for .py files', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({ ok: true, data: { answer: 42 }, duration_ms: 50 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py');

      expect(mockSpawn).toHaveBeenCalledWith(
        'python3',
        expect.arrayContaining([expect.stringContaining('.py')]),
        expect.objectContaining({ stdio: ['ignore', 'pipe', 'pipe'] }),
      );
      expect(output.success).toHaveBeenCalledWith('Test passed');
    });

    test('without python3 on the computer, says to install Python or test on CanUp', async ({
      output,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);
      mockSpawn.mockImplementation(() => {
        const proc = Object.assign(new EventEmitter(), {
          stdout: new EventEmitter(),
          stderr: new EventEmitter(),
        });
        setTimeout(() => {
          proc.emit('error', Object.assign(new Error('spawn python3 ENOENT'), { code: 'ENOENT' }));
        }, 1);
        return proc;
      });

      await runTest('my-script.py');

      // Nothing ran, so it is not a failed test.
      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        "Python 3 isn't on this computer. Install Python 3, or test on CanUp with --remote.",
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('spawns node itself for .ts files', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 30 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('handler.ts');

      expect(mockSpawn).toHaveBeenCalledWith(
        process.execPath,
        expect.arrayContaining([
          '--disable-warning=ExperimentalWarning',
          expect.stringMatching(/canup-test-\w+[\\/]wrapper\.mjs$/),
        ]),
        expect.objectContaining({ stdio: ['ignore', 'pipe', 'pipe'] }),
      );
    });

    test('spawns node itself for .mjs files', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 10 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('handler.mjs');

      expect(mockSpawn).toHaveBeenCalledWith(
        process.execPath,
        expect.arrayContaining([expect.stringContaining('.mjs')]),
        expect.objectContaining({ stdio: ['ignore', 'pipe', 'pipe'] }),
      );
    });

    test('displays local test error result', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({
        ok: false,
        error: { type: 'ValueError', message: 'bad input', stack_trace: 'line 5' },
        duration_ms: 20,
      });
      mockSpawn.mockReturnValue(createMockProcess('', `\n__CANUP_RESULT__${resultJson}`));

      await runTest('my-script.py');

      expect(output.error).toHaveBeenCalledWith(expect.stringContaining('ValueError: bad input'));
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('passes params from --params to local test context', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({ ok: true, data: 'ok', duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py', '--params', '{"key":"val"}');

      expect(mockWriteFileSync).toHaveBeenCalled();
      const [wrapperPath, wrapperContent] = mockWriteFileSync.mock.calls[0] as [string, string];
      expect(wrapperPath).toContain('.py');
      expect(wrapperContent).toContain('key');
      expect(wrapperContent).toContain('val');
    });

    test('cleans up temp wrapper file after local test', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py');

      const wrapperPath = mockWriteFileSync.mock.calls[0]?.[0] as string;
      expect(mockRmSync).toHaveBeenCalledExactlyOnceWith(dirname(wrapperPath), {
        recursive: true,
        force: true,
      });
    });

    test('reads params from a JSON file path', async ({ processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue('{"fromFile": true}');

      const resultJson = JSON.stringify({ ok: true, data: { fromFile: true }, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py', '--params', '/tmp/test-params.json');

      expect(mockReadFileSync).toHaveBeenCalledWith('/tmp/test-params.json', 'utf-8');
      const wrapperContent = mockWriteFileSync.mock.calls[0]?.[1] as string;
      expect(wrapperContent).toContain('fromFile');
    });

    test('an action name with two files says to keep one, as nothing ran', async ({
      output,
      processMocks,
    }) => {
      const { DuplicateActionFilesError } = await import('../../config/actions-discovery.js');
      actionsDiscovery.resolveActionByName.mockImplementation(() => {
        throw new DuplicateActionFilesError('resize', ['resize.py', 'resize.ts']);
      });

      await runTest('resize');

      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        'Found 2 files for the action "resize": resize.py, resize.ts. Keep one.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('resolves bare action name via CWD fallback', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      actionsDiscovery.resolveActionByName.mockReturnValue(null);

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-action');

      expect(output.success).toHaveBeenCalledWith('Test passed');
    });

    test('silently ignores cleanup errors when deleting temp file', async ({
      output,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);
      mockRmSync.mockImplementation(() => {
        throw new Error('EACCES');
      });

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py');

      expect(mockRmSync).toHaveBeenCalled();
      expect(output.success).toHaveBeenCalledWith('Test passed');
      const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
      fs.rmSync(dirname(mockWriteFileSync.mock.calls[0]?.[0] as string), { recursive: true });
    });

    test('streams non-marker stdout and stderr to terminal', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      using _stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
      using _stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

      const resultJson = JSON.stringify({ ok: true, data: 'hello', duration_ms: 5 });
      mockSpawn.mockReturnValue(
        createMockProcess('Handler output\n', `Warning: deprecated\n__CANUP_RESULT__${resultJson}`),
      );

      await runTest('my-script.py');

      expect(_stdoutSpy).toHaveBeenCalledWith('Handler output\n');
      expect(_stderrSpy).toHaveBeenCalledWith('Warning: deprecated\n');
      expect(output.success).toHaveBeenCalledWith('Test passed');
    });

    test('undefined from a local handler prints Returned: null', async ({ processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({ ok: true, data: undefined, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('handler.mjs');

      expect(processMocks.log).toHaveBeenCalledWith('Returned: null (5ms)');
    });

    test('--context overrides merge over the defaults', async ({ processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py', '--context', '{"userId": "custom-user", "plan": "pro"}');

      expect(wrapperContext(writtenWrapper())).toEqual(
        expect.objectContaining({
          userId: 'custom-user',
          brandId: 'test-brand',
          appId: 'test-app-id',
          plan: 'pro',
        }),
      );
    });

    test.for(['my-script.py', 'handler.mjs'])(
      'the local context has userId, brandId, appId and runId and no snake_case key (%s)',
      async (file, { processMocks }) => {
        mockExistsSync.mockReturnValue(true);
        const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
        mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

        await runTest(file);

        expect(wrapperContext(writtenWrapper())).toEqual({
          userId: 'test-user',
          brandId: 'test-brand',
          appId: 'test-app-id',
          runId: expect.stringMatching(/^test-\d+$/),
        });
      },
    );

    test('a hyphenated Python slug loads by file path', async ({ processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.resolveActionByName.mockReturnValue({
        name: 'uat-hello-py',
        filePath: '/project/canup/actions/uat-hello-py.py',
        language: 'python',
      });
      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('uat-hello-py');

      const wrapper = writtenWrapper();
      expect(wrapper).not.toMatch(/import uat-hello-py/);
      expect(wrapper).toContain(
        'importlib.util.spec_from_file_location("canup_action", "/project/canup/actions/uat-hello-py.py")',
      );
      expect(wrapper).toContain('raise ImportError("No handler function found")');
      expect(wrapper.indexOf('try:')).toBeLessThan(wrapper.indexOf('spec_from_file_location'));
    });

    test('the Python wrapper disables bytecode and the spawn env sets PYTHONDONTWRITEBYTECODE', async ({
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);
      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py');

      expect(writtenWrapper()).toMatch(/^import sys\nsys\.dont_write_bytecode = True\n/);
      expect(mockSpawn).toHaveBeenCalledWith(
        'python3',
        expect.any(Array),
        expect.objectContaining({ env: expect.objectContaining({ PYTHONDONTWRITEBYTECODE: '1' }) }),
      );
    });

    test('the Node wrapper imports the action inside the try and drops runtime and wrapper frames from the stack', async ({
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);
      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('handler.mjs');

      const wrapper = writtenWrapper();
      expect(wrapper.indexOf('try {')).toBeLessThan(wrapper.indexOf('await import(scriptUrl)'));
      expect(wrapper.indexOf('try {')).toBeLessThan(
        wrapper.indexOf('No handler or default export'),
      );
      expect(wrapper).toContain(
        "const hiddenFrameParts = ['node:', 'node_modules', import.meta.url.split('/').pop()];",
      );
      expect(wrapper).toContain('.filter(isShownLine)');
    });

    test('a multi-line import error message is printed once', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      const message =
        'Transform failed with 1 error:\n/project/canup/actions/broken.js:3:3: ERROR: Unexpected "}"';
      const resultJson = JSON.stringify({
        ok: false,
        error: { type: 'Error', message, stack_trace: `Error: ${message}` },
        duration_ms: 0,
      });
      mockSpawn.mockReturnValue(createMockProcess('', `\n__CANUP_RESULT__${resultJson}`));

      await runTest('broken.js');

      expect(output.error.mock.calls).toEqual([['Test failed'], [`Error: ${message}`]]);
      expect(processMocks.error).not.toHaveBeenCalled();
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('an import-time SyntaxError is a failed test with one message line', async ({
      output,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);
      const resultJson = JSON.stringify({
        ok: false,
        error: {
          type: 'SyntaxError',
          message: "Unexpected token '}'",
          stack_trace:
            "SyntaxError: Unexpected token '}'\n    at /project/canup/actions/broken.mjs:3:1",
        },
        duration_ms: 0,
      });
      mockSpawn.mockReturnValue(createMockProcess('', `\n__CANUP_RESULT__${resultJson}`));

      await runTest('broken.mjs');

      expect(output.error.mock.calls).toEqual([
        ['Test failed'],
        ["SyntaxError: Unexpected token '}'"],
      ]);
      expect(processMocks.error).toHaveBeenCalledWith(
        '    at /project/canup/actions/broken.mjs:3:1',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    // Python puts the folder of the script it runs first on its import path. A
    // wrapper written straight into the temp folder would import any json.py
    // or time.py lying there instead of Python's own.
    testWithRealRunner(
      "a Python action runs even when the temp folder holds a file named like Python's own modules",
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        const sharedTemp = fs.mkdtempSync(join(tmpdir(), 'canup-shared-temp-'));
        using _rm = { [Symbol.dispose]: () => fs.rmSync(sharedTemp, { recursive: true }) };
        fs.writeFileSync(join(sharedTemp, 'json.py'), 'raise SystemExit("planted json.py ran")\n');
        vi.stubEnv('TMPDIR', sharedTemp);
        const actionPath = join(actionDir, 'hello.py');
        fs.writeFileSync(actionPath, 'def handler(params, context):\n    return {"ok": True}\n');

        await runTest(actionPath);

        expect(output.success).toHaveBeenCalledWith('Test passed');
        expect(processMocks.exit).not.toHaveBeenCalled();
        expect(fs.readdirSync(sharedTemp)).toEqual(['json.py']);
      },
    );

    // A failed test ends with `process.exit`, and Ctrl+C stops the process:
    // neither runs a `finally`, so the run's folder must go some other way.
    describe("each run's own folder is removed", () => {
      testWithRealRunner(
        'when the test fails and the CLI exits',
        async ({ actionDir, processMocks }) => {
          const tempDir = sharedTempFolder();
          using _rm = tempDir;
          const atExit = exitForReal(processMocks, tempDir.path);
          const actionPath = join(actionDir, 'broken.mjs');
          realFs.writeFileSync(
            actionPath,
            "export const handler = () => { throw new Error('no'); };\n",
          );

          await runTest(actionPath);

          expect(processMocks.exit).toHaveBeenCalledWith(1);
          expect(atExit[0]).toEqual([]);
        },
      );

      // An action may ignore the signal, as a loop calling a paid API might:
      // stopping the run must still stop it. A second signal, as `npm run`
      // forwards on top of the terminal's own, must not kill the CLI before
      // it has cleaned up.
      testWithRealRunner.for(['SIGINT', 'SIGTERM', 'SIGHUP'] as const)(
        'when the run is stopped with %s, which stops the action even if it ignores signals',
        async (signal, { actionDir, processMocks }) => {
          const tempDir = sharedTempFolder();
          using _rm = tempDir;
          const atExit = exitForReal(processMocks, tempDir.path);
          using stdout = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
          const listenersBefore = new Set(process.listeners(signal));
          const added = () => process.listeners(signal).filter((l) => !listenersBefore.has(l));
          const actionPath = join(actionDir, 'stubborn.mjs');
          realFs.writeFileSync(
            actionPath,
            "for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => {});\nexport const handler = async () => { console.log('working'); await new Promise((r) => setTimeout(r, 60_000)); };\n",
          );

          const run = runTest(actionPath);
          await vi.waitFor(() => expect(stdout).toHaveBeenCalledWith('working\n'), {
            timeout: 10_000,
          });
          const child = mockSpawn.mock.results[0]?.value as { pid: number };
          for (const listener of added()) listener(signal);
          const stillHandled = added().length;
          await run;

          expect(processMocks.exit.mock.calls[0]).toEqual([SIGNAL_EXIT_CODES[signal]]);
          expect(atExit[0]).toEqual([]);
          expect(stillHandled).toBeGreaterThan(0);
          expect(added()).toEqual([]);
          await vi.waitFor(() => expect(() => process.kill(child.pid, 0)).toThrow(), {
            timeout: 5_000,
          });
        },
      );
    });

    // On CanUp an action is one file, loaded with Python's own modules and the
    // app's packages only, so a file next to it can't stand in for a module.
    // `random` is not loaded before the action runs, unlike `json`.
    testWithRealRunner(
      "a file in the actions folder named like one of Python's modules doesn't replace it",
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        fs.writeFileSync(
          join(actionDir, 'random.py'),
          'raise SystemExit("random.py from the actions folder ran")\n',
        );
        const actionPath = join(actionDir, 'dice.py');
        fs.writeFileSync(
          actionPath,
          'import random\n\ndef handler(params, context):\n    return {"roll": random.randint(1, 6)}\n',
        );

        await runTest(actionPath);

        expect(output.error).not.toHaveBeenCalled();
        expect(output.success).toHaveBeenCalledWith('Test passed');
        expect(processMocks.exit).not.toHaveBeenCalled();
      },
    );

    testWithRealRunner(
      'a Python action that imports another file of the actions folder fails, as it would on CanUp, and says why',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        fs.writeFileSync(
          join(actionDir, 'helpers.py'),
          'def shout(text):\n    return text.upper()\n',
        );
        const actionPath = join(actionDir, 'caption.py');
        fs.writeFileSync(
          actionPath,
          'from helpers import shout\n\ndef handler(params, context):\n    return {"text": shout("hi")}\n',
        );

        await runTest(actionPath);

        expect(output.error.mock.calls).toEqual([
          [
            "caption.py imports 'helpers', another file of your project. On CanUp each action is deployed on its own, so move that code into caption.py.",
          ],
        ]);
        expect(processMocks.exit).toHaveBeenCalledWith(1);
        expect(output.success).not.toHaveBeenCalled();
      },
    );

    // A local test runs offline: CanUp is asked for the app's packages only
    // when they decide, for an import named like a file next to the action.
    testWithRealRunner(
      'a local Python test with no such import asks CanUp nothing',
      async ({ actionDir, client, output }) => {
        const actionPath = join(actionDir, 'hello.py');
        realFs.writeFileSync(
          actionPath,
          'import json\n\ndef handler(params, context):\n    return {"ok": True}\n',
        );

        await runTest(actionPath);

        expect(client.listDeps).not.toHaveBeenCalled();
        expect(output.success).toHaveBeenCalledWith('Test passed');
      },
    );

    testWithRealRunner(
      "an import named like a file next to the action passes when it's one of the app's packages",
      async ({ actionDir, client, output }) => {
        client.listDeps.mockResolvedValue({
          packages: [{ name: 'shoutlib', version: '1.0.0' }],
          layerSize: null,
          layerArn: null,
        });
        realFs.writeFileSync(join(actionDir, 'shoutlib.py'), 'def shout(text):\n    return text\n');
        const actionPath = join(actionDir, 'caption.py');
        realFs.writeFileSync(
          actionPath,
          'def handler(params, context):\n    return {"ok": True}\n\ndef later():\n    import shoutlib\n',
        );

        await runTest(actionPath);

        expect(client.listDeps).toHaveBeenCalledExactlyOnceWith('test-app-id', 'python');
        expect(output.error).not.toHaveBeenCalled();
      },
    );

    testWithRealRunner(
      'a Python action that loads another file of the actions folder by name fails, as it would on CanUp, and says why',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        fs.writeFileSync(
          join(actionDir, 'helpers.py'),
          'def shout(text):\n    return text.upper()\n',
        );
        const actionPath = join(actionDir, 'caption.py');
        fs.writeFileSync(
          actionPath,
          'import importlib\n\ndef handler(params, context):\n    return {"text": importlib.import_module("helpers").shout("hi")}\n',
        );

        await runTest(actionPath);

        expect(output.error.mock.calls).toEqual([
          ['Test failed'],
          [
            "caption.py imports 'helpers', another file of your project. On CanUp each action is deployed on its own, so move that code into caption.py.",
          ],
        ]);
        expect(processMocks.exit).toHaveBeenCalledWith(1);
      },
    );

    testWithRealRunner(
      'a TypeScript action that imports only types, and writes an import inside a prompt, runs',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        const actionPath = join(actionDir, 'caption.mts');
        fs.writeFileSync(
          actionPath,
          [
            "import type { Params } from './types.ts';",
            "const PROMPT = `Explain this line: import { shout } from './helpers.js'`;",
            'export const handler = (params: Params) => ({ prompt: PROMPT });',
            '',
          ].join('\n'),
        );

        await runTest(actionPath);

        expect(output.error).not.toHaveBeenCalled();
        expect(output.success).toHaveBeenCalledWith('Test passed');
        expect(processMocks.exit).not.toHaveBeenCalled();
      },
    );

    testWithRealRunner(
      'a JavaScript action that imports another file of the actions folder is refused before it runs',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        fs.writeFileSync(
          join(actionDir, 'helpers.mjs'),
          'export const shout = (t) => t.toUpperCase();\n',
        );
        const actionPath = join(actionDir, 'caption.mjs');
        fs.writeFileSync(
          actionPath,
          "import { shout } from './helpers.mjs';\nexport const handler = () => ({ text: shout('hi') });\n",
        );

        await runTest(actionPath);

        expect(output.error.mock.calls).toEqual([
          [
            "caption.mjs imports './helpers.mjs', another file of your project. On CanUp each action is deployed on its own, so move that code into caption.mjs.",
          ],
        ]);
        expect(processMocks.exit).toHaveBeenCalledWith(1);
        expect(output.success).not.toHaveBeenCalled();
      },
    );

    testWithRealRunner(
      'an .mjs action that fails to parse names its file in the failure message',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        const actionPath = join(actionDir, 'broken.mjs');
        fs.writeFileSync(actionPath, 'export function handler() {\n  return }\n}\n');

        await runTest(actionPath);

        expect(output.error.mock.calls).toEqual([
          ['Test failed'],
          [`SyntaxError: Unexpected token '}' (${actionPath})`],
        ]);
        expect(processMocks.error).not.toHaveBeenCalled();
        expect(processMocks.exit).toHaveBeenCalledWith(1);
      },
    );

    testWithRealRunner(
      'a .ts action with type annotations runs',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        const actionPath = join(actionDir, 'typed.ts');
        fs.writeFileSync(
          actionPath,
          'interface Params { n: number }\nexport function handler(params: Params): number {\n  return params.n * 2;\n}\n',
        );

        await runTest(actionPath, '--params', '{"n": 21}');

        expect(output.error).not.toHaveBeenCalled();
        expect(output.success).toHaveBeenCalledWith('Test passed');
        expect(processMocks.log).toHaveBeenCalledWith(expect.stringMatching(/^Returned: 42 /));
      },
    );

    testWithRealRunner.for([
      { file: 'action.js', manifest: {} },
      { file: 'action.ts', manifest: {} },
      { file: 'action.js', manifest: { type: 'commonjs' } },
      { file: 'action.ts', manifest: { type: 'commonjs' } },
    ])(
      '$file runs as an ES module, as it does once deployed, in an app whose package.json is $manifest',
      async ({ file, manifest }, { actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        using stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        fs.writeFileSync(join(actionDir, 'package.json'), JSON.stringify(manifest));
        const actionPath = join(actionDir, file);
        fs.writeFileSync(actionPath, 'export const handler = () => 42;\n');

        await runTest(actionPath);

        expect(output.error).not.toHaveBeenCalled();
        expect(processMocks.log).toHaveBeenCalledWith(expect.stringMatching(/^Returned: 42 /));
        expect(stderrSpy).not.toHaveBeenCalled();
      },
    );

    testWithRealRunner(
      'an action that logs to stderr still reports what it returned',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        using stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        const actionPath = join(actionDir, 'noisy.mjs');
        fs.writeFileSync(
          actionPath,
          "export const handler = () => {\n  console.error('careful');\n  return 42;\n};\n",
        );

        await runTest(actionPath);

        expect(output.error).not.toHaveBeenCalled();
        expect(stderrSpy).toHaveBeenCalledWith('careful\n');
        expect(processMocks.log).toHaveBeenCalledWith(expect.stringMatching(/^Returned: 42 /));
      },
    );

    testWithRealRunner(
      'an action that imports a missing package says which one and how to add it, with no stack',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        const actionPath = join(actionDir, 'missing.js');
        fs.writeFileSync(
          actionPath,
          "import { a } from 'not-installed';\nexport const handler = () => a;\n",
        );

        await runTest(actionPath);

        expect(output.error.mock.calls).toEqual([
          ['Test failed'],
          [
            "Package 'not-installed' isn't installed. Add it with `npx @canup/cli deps add not-installed -l javascript`.",
          ],
        ]);
        expect(output.hint).toHaveBeenCalledExactlyOnceWith(
          'Then test it on CanUp with `npx @canup/cli actions test missing --remote`, or install it in this project too to test it here.',
        );
        expect(processMocks.error).not.toHaveBeenCalled();
        expect(processMocks.exit).toHaveBeenCalledWith(1);
      },
    );

    // Added on CanUp, the package is still missing on this computer: that is
    // the step to name, not `deps add` again.
    testWithRealRunner(
      'a package added on CanUp but not installed here says to install it here',
      async ({ actionDir, client, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        const actionPath = join(actionDir, 'missing.js');
        fs.writeFileSync(
          actionPath,
          "import { a } from 'not-installed';\nexport const handler = () => a;\n",
        );
        client.listDeps.mockResolvedValue({
          packages: [{ name: 'not-installed', version: '1.0.0' }],
          layerSize: 1,
          layerArn: 'arn',
        });

        await runTest(actionPath);

        expect(client.listDeps).toHaveBeenCalledWith('test-app-id', 'nodejs');
        expect(output.error.mock.calls).toEqual([
          ['Test failed'],
          ["Package 'not-installed' is added on CanUp but isn't installed on your computer."],
        ]);
        expect(output.hint).toHaveBeenCalledExactlyOnceWith(
          'Install it in this project to test here, as with `npm install not-installed`, or test on CanUp with `npx @canup/cli actions test missing --remote`.',
        );
        expect(processMocks.exit).toHaveBeenCalledWith(1);
      },
    );

    testWithRealRunner(
      'a .ts action with an enum fails as it would once deployed, saying what to write instead',
      async ({ actionDir, output, processMocks }) => {
        const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
        const actionPath = join(actionDir, 'enum.ts');
        fs.writeFileSync(actionPath, 'enum Size { S }\nexport const handler = () => Size.S;\n');

        await runTest(actionPath);

        expect(output.error).toHaveBeenCalledWith('Test failed');
        expect(output.error).toHaveBeenCalledWith(
          expect.stringContaining('write enums, namespaces and constructor parameter properties'),
        );
        expect(processMocks.exit).toHaveBeenCalledWith(1);
      },
    );

    test.for([
      [[3, null], 'No test result received: the action exited with code 3 before returning.'],
      [
        [null, 'SIGKILL'],
        'No test result received: the action exited with signal SIGKILL before returning.',
      ],
      [[null, null], 'No test result received: the action exited before returning.'],
    ] as const)(
      'with no result marker, one line says how the action exited (%j)',
      async ([exit, line], { output, processMocks }) => {
        mockExistsSync.mockReturnValue(true);
        using stderrSpy = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
        mockSpawn.mockReturnValue(createMockProcess('', 'about to exit\n', [...exit]));

        await runTest('handler.mjs');

        expect(stderrSpy).toHaveBeenCalledTimes(1);
        expect(stderrSpy).toHaveBeenCalledWith('about to exit\n');
        expect(output.error.mock.calls).toEqual([[line]]);
        expect(processMocks.error).not.toHaveBeenCalled();
        expect(processMocks.exit).toHaveBeenCalledWith(1);
      },
    );

    test('the Python wrapper reports only the action frames, without its own, importlib or the closing Type: message line', async ({
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);
      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py');

      const wrapper = writtenWrapper();
      expect(wrapper).not.toContain('traceback.format_exc()');
      expect(wrapper).toContain('traceback.extract_tb(e.__traceback__)');
      expect(wrapper).toContain('f.filename != __file__');
      expect(wrapper).toContain('not f.filename.startswith("<frozen ")');
      expect(wrapper).toContain('"stack_trace": "".join(traceback.format_list(frames)).rstrip()');
    });
  });

  describe('error handling', () => {
    test('handles 404 error for missing action on remote test', async ({
      client,
      output,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);

      const apiError = new CanupError('APP_NOT_FOUND', 'Not found', 404);
      client.testCode.mockRejectedValue(apiError);

      mockReadFileSync.mockReturnValue('code');

      await runTest('my-script.py', '--remote');

      expect(output.error).toHaveBeenCalledWith('App not found on server.');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('handles 401 authentication error', async ({ client, output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
      client.testCode.mockRejectedValue(apiError);

      mockReadFileSync.mockReturnValue('code');

      await runTest('my-script.py', '--remote');

      expect(output.error).toHaveBeenCalledWith('Not authenticated.');
      expect(output.hint).toHaveBeenCalledWith(
        'Run `npx @canup/cli init` to create a new key for this app.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('exits on unsupported file extension', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 0 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('./scripts/handler.rb');

      expect(output.error).toHaveBeenCalledWith(
        expect.stringContaining('Unsupported file extension'),
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('exits when --params contains invalid JSON', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(false);

      await runTest('my-script.py', '--params', '{not json');

      expect(output.error).toHaveBeenCalledWith(expect.stringContaining('Invalid --params'));
      expect(processMocks.exit).toHaveBeenCalledWith(2);
    });

    test('--context with bad JSON prints a plain message', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py', '--context', '{');

      expect(output.error).toHaveBeenNthCalledWith(
        1,
        'Invalid --context: failed to parse JSON string.',
      );
      expect(output.error).not.toHaveBeenCalledWith(expect.stringContaining('in JSON at position'));
      expect(processMocks.exit).toHaveBeenNthCalledWith(1, 2);
    });

    // With no file, what CanUp has under that name says what to do.
    test.for([
      [
        'a track-only action',
        [{ ...REMOTE_ACTION, language: null, contentHash: null }],
        'nonexistent is track only: your Canva app runs it, so it has no code to test.',
        'To run its code on CanUp instead',
      ],
      [
        'an action with code on CanUp',
        [{ ...REMOTE_ACTION, language: 'python', contentHash: 'abc' }],
        'nonexistent has code on CanUp but no file in canup/actions/.',
        'pull nonexistent',
      ],
      ['no action', [], 'No file for nonexistent in canup/actions/.', 'actions new nonexistent'],
    ] as const)(
      'with no file, names what to do for %s',
      async ([, remote, message, next], { client, output, processMocks }) => {
        mockExistsSync.mockReturnValue(false);
        actionsDiscovery.resolveActionByName.mockReturnValue(null);
        client.listActions.mockResolvedValue([...remote]);

        await runTest('nonexistent');

        expect(output.error).toHaveBeenCalledWith(message);
        expect(output.hint).toHaveBeenCalledWith(expect.stringContaining(next));
        expect(processMocks.exit).toHaveBeenCalledWith(1);
      },
    );

    test('with no file and CanUp out of reach, says only the file is missing', async ({
      client,
      output,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(false);
      actionsDiscovery.resolveActionByName.mockReturnValue(null);
      client.listActions.mockRejectedValue(new Error('fetch failed'));

      await runTest('nonexistent');

      expect(output.error).toHaveBeenCalledWith('No file for nonexistent in canup/actions/.');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('detects .js files as nodejs-js (normalizes to nodejs for API)', async ({
      client,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(true);

      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: null, durationMs: 10, printOutput: '' },
      });

      mockReadFileSync.mockReturnValue('exports.handler = () => {}');

      await runTest('handler.js', '--remote');

      expect(client.testCode).toHaveBeenCalledWith(
        'test-app-id',
        expect.any(String),
        'nodejs',
        {},
        'handler',
      );
    });

    test('exits when params file contains invalid JSON', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);
      mockReadFileSync.mockReturnValue('not valid json');

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py', '--params', '/tmp/bad-params.json');

      expect(output.error).toHaveBeenCalledWith(
        expect.stringContaining('Invalid --params: failed to parse JSON from file'),
      );
      expect(processMocks.exit).toHaveBeenCalledWith(2);
    });

    test('exits when action path with separator does not exist', async ({
      output,
      processMocks,
    }) => {
      mockExistsSync.mockReturnValue(false);

      await runTest('scripts/handler');

      expect(output.error).toHaveBeenCalledWith(expect.stringContaining('Action file not found'));
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('handles spawn error when command is not found', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const proc = new EventEmitter() as EventEmitter & {
        stdout: EventEmitter;
        stderr: EventEmitter;
      };
      proc.stdout = new EventEmitter();
      proc.stderr = new EventEmitter();
      setTimeout(() => {
        proc.emit('error', new Error('spawn python3 ENOENT'));
      }, 5);
      mockSpawn.mockReturnValue(proc);

      await runTest('my-script.py');

      expect(output.error).toHaveBeenCalledWith(expect.stringContaining('Failed to start'));
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('handles missing result marker in subprocess output', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      const proc = new EventEmitter() as EventEmitter & {
        stdout: EventEmitter;
        stderr: EventEmitter;
      };
      proc.stdout = new EventEmitter();
      proc.stderr = new EventEmitter();
      setTimeout(() => {
        proc.stdout.emit('data', Buffer.from('some output without marker\n'));
        proc.emit('close', 1);
      }, 5);
      mockSpawn.mockReturnValue(proc);

      await runTest('my-script.py');

      expect(output.error).toHaveBeenCalledWith(expect.stringContaining('No test result received'));
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('handles malformed JSON after result marker', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      mockSpawn.mockReturnValue(createMockProcess('\n__CANUP_RESULT__not-valid-json', ''));

      await runTest('my-script.py');

      expect(output.error).toHaveBeenCalledWith(
        expect.stringContaining('Failed to parse test result'),
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });
  });

  describe('formatDuration (indirect via display output)', () => {
    test('formats millisecond duration for successful result', async ({ client, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: 'value', durationMs: 500, printOutput: '' },
      });

      mockReadFileSync.mockReturnValue('code');

      await runTest('my-script.py', '--remote');

      expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('500ms'));
    });

    test('formats second duration for result over 1000ms', async ({ client, processMocks }) => {
      mockExistsSync.mockReturnValue(true);

      client.testCode.mockResolvedValue({
        ok: true,
        data: { result: 'value', durationMs: 1500, printOutput: '' },
      });

      mockReadFileSync.mockReturnValue('code');

      await runTest('my-script.py', '--remote');

      expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('1.5s'));
    });
  });

  describe('missingPackageMessage', () => {
    test.for([
      {
        language: 'nodejs-js',
        message: "Cannot find package 'slugify' imported from /app/canup/actions/add-border.js",
        expected:
          "Package 'slugify' isn't installed. Add it with `npx @canup/cli deps add slugify -l javascript`.",
      },
      {
        language: 'nodejs-ts',
        message: "Cannot find package '@scope/pkg' imported from /app/canup/actions/a.ts",
        expected:
          "Package '@scope/pkg' isn't installed. Add it with `npx @canup/cli deps add @scope/pkg -l typescript`.",
      },
      {
        language: 'python',
        message: "No module named 'requests.adapters'",
        expected:
          "Package 'requests' isn't installed. Add it with `npx @canup/cli deps add requests -l python`.",
      },
      {
        language: 'nodejs-js',
        message: "Cannot find module '/app/canup/actions/helper.js' imported from /app/a.js",
        expected: null,
      },
      { language: 'python', message: "name 'x' is not defined", expected: null },
    ] as const)('$message', async ({ language, message, expected }) => {
      const { missingPackageMessage } = await import('../../commands/actions/test.js');

      expect(missingPackageMessage(message, language)).toBe(expected);
    });
  });
});
