import { describe, expect, vi } from 'vitest';
import type { Mock } from 'vitest';
import { EventEmitter } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  test,
  output,
  client,
  spinner,
  project,
  projectConfig,
  actionsDiscovery,
  type MockSpinner,
} from '#test/fixtures.js';
import { CanupError } from '@canup/contracts';

const { mockReadFileSync, mockWriteFileSync, mockUnlinkSync, mockExistsSync } = vi.hoisted(() => ({
  mockReadFileSync: vi.fn(),
  mockWriteFileSync: vi.fn(),
  mockUnlinkSync: vi.fn(),
  mockExistsSync: vi.fn(),
}));

const { mockSpawn } = vi.hoisted(() => ({ mockSpawn: vi.fn() }));

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
}));

vi.mock('../../config/project-config.js', () => projectConfig);

vi.mock('../../config/actions-discovery.js', () => actionsDiscovery);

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
    unlinkSync: mockUnlinkSync,
    existsSync: mockExistsSync,
  };
});

vi.mock('node:child_process', () => ({
  spawn: mockSpawn,
}));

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
  mockWriteFileSync.mockImplementation(fs.writeFileSync);
  mockUnlinkSync.mockImplementation(fs.unlinkSync);
  mockSpawn.mockImplementation(childProcess.spawn);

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

      expect(output.error).toHaveBeenCalledWith(
        "Test failed: python3 isn't on this computer. Install Python 3, or test on CanUp with --remote.",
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
          expect.stringMatching(/canup-test-\d+\.mjs$/),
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

      expect(mockUnlinkSync).toHaveBeenCalled();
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
      mockUnlinkSync.mockImplementation(() => {
        throw new Error('EACCES');
      });

      const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
      mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

      await runTest('my-script.py');

      expect(mockUnlinkSync).toHaveBeenCalled();
      expect(output.success).toHaveBeenCalledWith('Test passed');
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
      'the local context has userId, brandId, appId and invocationId and no snake_case key (%s)',
      async (file, { processMocks }) => {
        mockExistsSync.mockReturnValue(true);
        const resultJson = JSON.stringify({ ok: true, data: null, duration_ms: 5 });
        mockSpawn.mockReturnValue(createMockProcess(`\n__CANUP_RESULT__${resultJson}`, ''));

        await runTest(file);

        expect(wrapperContext(writtenWrapper())).toEqual({
          userId: 'test-user',
          brandId: 'test-brand',
          appId: 'test-app-id',
          invocationId: expect.stringMatching(/^test-\d+$/),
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
            "Package 'not-installed' isn't installed. Add it with `npx @canup/cli deps add not-installed -l nodejs`.",
          ],
        ]);
        expect(output.hint).toHaveBeenCalledExactlyOnceWith(
          'Then test it on CanUp with `npx @canup/cli actions test missing --remote`, or install it in this project too to test it here.',
        );
        expect(processMocks.error).not.toHaveBeenCalled();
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
        'Run `npx @canup/cli init` to create a new key for this project.',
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

    test('exits when action file is not found', async ({ output, processMocks }) => {
      mockExistsSync.mockReturnValue(false);
      actionsDiscovery.resolveActionByName.mockReturnValue(null);

      await runTest('nonexistent');

      expect(output.error).toHaveBeenCalledWith(expect.stringContaining('Action not found'));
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
          "Package 'slugify' isn't installed. Add it with `npx @canup/cli deps add slugify -l nodejs`.",
      },
      {
        language: 'nodejs-ts',
        message: "Cannot find package '@scope/pkg' imported from /app/canup/actions/a.ts",
        expected:
          "Package '@scope/pkg' isn't installed. Add it with `npx @canup/cli deps add @scope/pkg -l nodejs`.",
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
