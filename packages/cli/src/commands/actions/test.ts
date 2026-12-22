import type { Command } from 'commander';
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { resolve, parse as pathParse, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { requireProject } from '../../config/require-project.js';
import { getActionsDir, type ProjectConfig } from '../../config/project-config.js';
import { resolveActionByName } from '../../config/actions-discovery.js';
import { isCanupError } from '@canup/contracts';
import { CanupClient } from '../../api-client.js';
import { USAGE_ERROR_EXIT_CODE } from '../../lib/exit-codes.js';
import { success, error, hint } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import {
  parseParams,
  displayTestResult,
  printFailure,
  printReturned,
  runRemote,
} from './_shared.js';
import { CLI_COMMAND } from '../../lib/command.js';

/**
 * Detect language from file extension.
 */
function detectLanguage(filePath: string): 'python' | 'nodejs-js' | 'nodejs-ts' {
  const ext = extname(filePath).toLowerCase();
  switch (ext) {
    case '.py':
      return 'python';
    case '.js':
    case '.mjs':
      return 'nodejs-js';
    case '.ts':
    case '.mts':
      return 'nodejs-ts';
    default:
      error(`Unsupported file extension: ${ext}`);
      hint('Supported extensions: .py, .js, .mjs, .ts, .mts');
      process.exit(1);
  }
}

/**
 * Resolve an action file from the argument.
 *
 * Resolution order:
 * 1. Explicit file path with recognized extension -- use directly
 * 2. Contains path separator -- treat as file path
 * 3. Bare name -- try convention directory (canup/actions/) first
 * 4. Fallback -- search cwd for matching extensions (legacy behavior)
 */
function resolveActionFile(action: string, canupDir?: string, config?: ProjectConfig): string {
  const ext = extname(action).toLowerCase();

  // Case 1: Explicit file path with extension -- use directly
  if (['.py', '.js', '.mjs', '.ts', '.mts'].includes(ext)) {
    const resolved = resolve(action);
    if (!existsSync(resolved)) {
      error(`Action file not found: ${action}`);
      process.exit(1);
    }
    return resolved;
  }

  // Case 2: Contains path separator -- treat as file path
  if (action.includes('/') || action.includes('\\')) {
    const resolved = resolve(action);
    if (!existsSync(resolved)) {
      error(`Action file not found: ${action}`);
      process.exit(1);
    }
    return resolved;
  }

  // Case 3: Bare name -- try convention directory first
  if (canupDir && config) {
    const actionsDir = getActionsDir(canupDir, config);
    const found = resolveActionByName(actionsDir, action);
    if (found) return found.filePath;
  }

  // Case 4: Fallback -- search cwd for matching extensions (legacy behavior)
  const candidates = ['.py', '.js', '.ts', '.mjs', '.mts'];
  for (const candidate of candidates) {
    const resolved = resolve(`${action}${candidate}`);
    if (existsSync(resolved)) {
      return resolved;
    }
  }

  error(`Action not found: ${action}`);
  hint(
    `Check the name or create one with: ${CLI_COMMAND} actions new ${action} --language nodejs (or python)`,
  );
  process.exit(1);
}

/**
 * Deployed TypeScript runs on Node's own type stripping, so a local run uses it
 * too: syntax it cannot erase, such as an enum, fails here and not after a
 * deploy. Node versions that have it behind a flag get the flag.
 */
const NODE_ARGS = [
  ...(process.features.typescript ? [] : ['--experimental-strip-types']),
  '--disable-warning=ExperimentalWarning',
];

/** What a deployed action says about the same error, word for word. */
const TYPESCRIPT_SYNTAX_HINT =
  'TypeScript actions run with their type annotations removed, so write enums, namespaces and constructor parameter properties as plain JavaScript, and import types with `import type`';

/** Node's message for an import of a package that is not installed; the package name is captured. */
const NODE_MISSING_PACKAGE = /^Cannot find package '([^']+)' imported from /;

/** Python's message for an import of a module that is not installed; the top-level name is captured. */
const PYTHON_MISSING_MODULE = /^No module named '([^'.]+)/;

/**
 * When a local run failed because the action imports a package that is not
 * installed, the line that says how to add it, as a run on CanUp says it;
 * otherwise null.
 */
export function missingPackageMessage(
  message: string,
  language: 'python' | 'nodejs-js' | 'nodejs-ts',
): string | null {
  const pattern = language === 'python' ? PYTHON_MISSING_MODULE : NODE_MISSING_PACKAGE;
  const packageName = pattern.exec(message)?.[1];
  if (!packageName) return null;
  const flag = language === 'python' ? 'python' : 'nodejs';
  return `Package '${packageName}' isn't installed. Add it with \`${CLI_COMMAND} deps add ${packageName} -l ${flag}\`.`;
}

/** Local test result shape (extracted from subprocess __CANUP_RESULT__ marker) */
interface LocalTestResult {
  ok: boolean;
  data?: unknown;
  error?: { type: string; message: string; stack_trace?: string };
  duration_ms: number;
}

/** What the subprocess wrote to each stream, and how it ended. */
interface LocalTestOutput {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  signal: NodeJS.Signals | null;
}

/** The `context` keys a deployed action's handler receives. */
interface LocalTestContext {
  userId: string;
  brandId: string;
  appId: string;
  invocationId: string;
}

/** The `context` a local run passes to the handler, with `--context` values merged over it. */
function localTestContext(
  appId: string,
  overrides?: Record<string, unknown>,
): LocalTestContext & Record<string, unknown> {
  const defaults: LocalTestContext = {
    userId: 'test-user',
    brandId: 'test-brand',
    appId,
    invocationId: `test-${Date.now()}`,
  };
  return { ...defaults, ...overrides };
}

/** Parse the `--context` option, a JSON object. Exits with a plain message on malformed input. */
function parseContextOverrides(contextArg?: string): Record<string, unknown> | undefined {
  if (!contextArg) return undefined;
  try {
    return JSON.parse(contextArg) as Record<string, unknown>;
  } catch {
    error('Invalid --context: failed to parse JSON string.');
    process.exit(USAGE_ERROR_EXIT_CODE);
  }
}

/**
 * Generate a Python wrapper script that loads the action file and calls its handler.
 * The file is loaded by path because a slug may contain hyphens, which a Python
 * import statement cannot name.
 */
function buildPythonWrapper(
  scriptDir: string,
  scriptPath: string,
  context: Record<string, unknown>,
  params: unknown,
): string {
  return `import sys
sys.dont_write_bytecode = True
import importlib.util, json, time, traceback
sys.path.insert(0, ${JSON.stringify(scriptDir)})
context = json.loads(${JSON.stringify(JSON.stringify(context))})
params = json.loads(${JSON.stringify(JSON.stringify(params))})
start = time.time()
try:
    spec = importlib.util.spec_from_file_location("canup_action", ${JSON.stringify(scriptPath)})
    module = importlib.util.module_from_spec(spec)
    sys.modules["canup_action"] = module
    spec.loader.exec_module(module)
    handler = getattr(module, "handler", None)
    if handler is None:
        raise ImportError("No handler function found")
    start = time.time()
    result = handler(params, context)
    duration = round((time.time() - start) * 1000)
    print("\\n__CANUP_RESULT__" + json.dumps({"ok": True, "data": result, "duration_ms": duration}))
except Exception as e:
    duration = round((time.time() - start) * 1000)
    frames = [f for f in traceback.extract_tb(e.__traceback__) if f.filename != __file__ and not f.filename.startswith("<frozen ")]
    print("\\n__CANUP_RESULT__" + json.dumps({"ok": False, "error": {"type": type(e).__name__, "message": str(e), "stack_trace": "".join(traceback.format_list(frames)).rstrip()}, "duration_ms": duration}), file=sys.stderr)
    sys.exit(1)
`;
}

/**
 * Generate a Node.js wrapper script that imports and calls the handler. The
 * import sits inside the `try` so a module that fails to load is a failed test,
 * and the reported stack keeps only the action's own frames. Node reports where
 * a native ES module failed to parse outside `e.stack`, so an import failure
 * that does not name the action file gets its path in the message.
 *
 * A deployed action is always loaded as an ES module, so the wrapper gives Node
 * the file's format. Otherwise the "type" in the app's package.json would
 * decide. Node 22.15 and later have `registerHooks`; older ones only have
 * `register`.
 */
function buildNodeWrapper(
  absoluteScriptPath: string,
  format: 'module' | 'module-typescript',
  context: Record<string, unknown>,
  params: unknown,
): string {
  return `const { performance } = await import('node:perf_hooks');
const { pathToFileURL } = await import('node:url');
const nodeModule = await import('node:module');
const scriptPath = ${JSON.stringify(absoluteScriptPath)};
const scriptUrl = pathToFileURL(scriptPath).href;
const context = JSON.parse(${JSON.stringify(JSON.stringify(context))});
const params = JSON.parse(${JSON.stringify(JSON.stringify(params))});
const hiddenFrameParts = ['node:', 'node_modules', import.meta.url.split('/').pop()];
const isShownLine = (line) => !/^\\s+at /.test(line) || !hiddenFrameParts.some((part) => line.includes(part));
class ImportError extends Error {
  name = 'ImportError';
}
class ImportFailure {
  constructor(e) {
    let message = e.message;
    if (e.code === 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX' || message.includes('strip-only mode')) {
      message += '. ' + ${JSON.stringify(TYPESCRIPT_SYNTAX_HINT)} + '.';
    }
    if (!e.stack?.includes(scriptPath) && !e.stack?.includes(scriptUrl)) {
      message += ' (' + scriptPath + ')';
    }
    this.type = e.constructor.name;
    this.message = message;
    this.stack = e.stack?.replace(e.message, () => message);
  }
}
const action = { url: scriptUrl, format: ${JSON.stringify(format)}, shortCircuit: true };
if (nodeModule.registerHooks) {
  nodeModule.registerHooks({ resolve: (specifier, context, next) => (specifier === scriptUrl ? action : next(specifier, context)) });
} else {
  const hooks = 'const action = ' + JSON.stringify(action) + '; export const resolve = (specifier, context, next) => (specifier === action.url ? action : next(specifier, context));';
  nodeModule.register('data:text/javascript,' + encodeURIComponent(hooks));
}
let start = performance.now();
try {
  const mod = await import(scriptUrl).catch((e) => {
    throw e instanceof Error ? new ImportFailure(e) : e;
  });
  const handler = mod.handler || mod.default;
  if (typeof handler !== 'function') {
    throw new ImportError('No handler or default export found');
  }
  start = performance.now();
  const result = await handler(params, context);
  const duration = Math.round(performance.now() - start);
  console.log('\\n__CANUP_RESULT__' + JSON.stringify({ ok: true, data: result, duration_ms: duration }));
} catch (e) {
  const duration = Math.round(performance.now() - start);
  const stack = e.stack?.split('\\n').filter(isShownLine).join('\\n');
  console.error('\\n__CANUP_RESULT__' + JSON.stringify({ ok: false, error: { type: e instanceof ImportFailure ? e.type : e.constructor.name, message: e.message, stack_trace: stack }, duration_ms: duration }));
  process.exit(1);
}
`;
}

/**
 * Run local test via subprocess.
 *
 * Generates a temp wrapper script, spawns the correct runtime,
 * streams stdout/stderr live, and extracts the __CANUP_RESULT__ marker.
 *
 * Local test never touches the API -- purely subprocess.
 */
async function runLocalTest(
  scriptPath: string,
  language: 'python' | 'nodejs-js' | 'nodejs-ts',
  params: unknown,
  context: Record<string, unknown>,
): Promise<void> {
  const timestamp = Date.now();
  const scriptDir = resolve(scriptPath, '..');
  let wrapperPath: string;
  let command: string;
  let args: string[];
  let env: NodeJS.ProcessEnv;

  if (language === 'python') {
    const wrapper = buildPythonWrapper(scriptDir, scriptPath, context, params);
    wrapperPath = resolve(tmpdir(), `canup-test-${timestamp}.py`);
    writeFileSync(wrapperPath, wrapper);
    command = 'python3';
    args = [wrapperPath];
    env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
  } else {
    const wrapper = buildNodeWrapper(
      scriptPath,
      language === 'nodejs-ts' ? 'module-typescript' : 'module',
      context,
      params,
    );
    wrapperPath = resolve(tmpdir(), `canup-test-${timestamp}.mjs`);
    writeFileSync(wrapperPath, wrapper);
    command = process.execPath;
    args = [...NODE_ARGS, wrapperPath];
    env = process.env;
  }

  try {
    const output = await new Promise<LocalTestOutput>((resolvePromise, reject) => {
      const child = spawn(command, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
        cwd: scriptDir,
        env,
      });

      let stdout = '';
      let stderr = '';

      child.stdout.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        stdout += text;
        // Stream non-result lines to terminal in real time
        const lines = text.split('\n');
        for (const line of lines) {
          if (line && !line.includes('__CANUP_RESULT__')) {
            process.stdout.write(line + '\n');
          }
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        stderr += text;
        // Stream non-result lines to terminal in real time
        const lines = text.split('\n');
        for (const line of lines) {
          if (line && !line.includes('__CANUP_RESULT__')) {
            process.stderr.write(line + '\n');
          }
        }
      });

      child.on('error', (err: NodeJS.ErrnoException) => {
        reject(
          new Error(
            err.code === 'ENOENT' && language === 'python'
              ? `${command} isn't on this computer. Install Python 3, or test on CanUp with --remote.`
              : `Failed to start ${command}: ${err.message}`,
          ),
        );
      });

      child.on('close', (exitCode: number | null, signal: NodeJS.Signals | null) => {
        resolvePromise({ stdout, stderr, exitCode, signal });
      });
    });

    const result = readLocalTestResult(output.stdout + output.stderr);
    if (result) {
      displayLocalTestResult(result, language, pathParse(scriptPath).name);
    } else {
      error(`No test result received: the action exited${describeExit(output)} before returning.`);
      process.exit(1);
    }
  } finally {
    // Clean up temp wrapper
    try {
      unlinkSync(wrapperPath);
    } catch {
      // Ignore cleanup errors
    }
  }
}

/**
 * Run remote test via Lambda (--remote flag).
 *
 * Sends inline code to the app's test endpoint for Lambda execution.
 * Deployed code is never affected.
 */
async function runRemoteTest(
  scriptPath: string,
  slug: string,
  language: 'python' | 'nodejs-js' | 'nodejs-ts',
  params: unknown,
  appId: string,
  apiKey: string,
): Promise<void> {
  const code = readFileSync(scriptPath, 'utf-8');
  const client = new CanupClient({ token: apiKey });

  // Normalize fine-grained language ('nodejs-js'/'nodejs-ts') to the API's
  // coarse enum ('python' | 'nodejs'). The fine-grained types are only needed
  // by runLocalTest() for subprocess selection.
  const apiLanguage = language === 'python' ? 'python' : 'nodejs';

  const result = await runRemote(
    { running: `Testing ${slug} on CanUp...`, succeeded: 'Test passed', failed: 'Test failed' },
    () => client.testCode(appId, code, apiLanguage, params, slug),
  );

  displayTestResult(result);
}

/**
 * Extract the result the wrapper wrote after the __CANUP_RESULT__ marker, or
 * null when the subprocess ended without writing one. The result is one line:
 * the action's own output and Node's warnings may follow it.
 */
function readLocalTestResult(output: string): LocalTestResult | null {
  const marker = '__CANUP_RESULT__';
  const markerIdx = output.lastIndexOf(marker);
  if (markerIdx === -1) return null;

  try {
    const [line] = output.slice(markerIdx + marker.length).split('\n', 1);
    return JSON.parse(line) as LocalTestResult;
  } catch {
    throw new Error('Failed to parse test result.');
  }
}

/** How the subprocess ended, for the line printed when it wrote no result. */
function describeExit({ exitCode, signal }: LocalTestOutput): string {
  if (signal) return ` with signal ${signal}`;
  if (exitCode !== null) return ` with code ${exitCode}`;
  return '';
}

/**
 * Display local test result in the layout of a remote test: the outcome, then
 * what the handler returned or why it failed.
 */
function displayLocalTestResult(
  result: LocalTestResult,
  language: 'python' | 'nodejs-js' | 'nodejs-ts',
  slug: string,
): void {
  if (result.ok) {
    success('Test passed');
    printReturned(result.data, result.duration_ms);
  } else if (result.error) {
    const { type, message, stack_trace } = result.error;
    error('Test failed');
    const missingPackage = missingPackageMessage(message, language);
    if (missingPackage) {
      error(missingPackage);
      hint(
        `Then test it on CanUp with \`${CLI_COMMAND} actions test ${slug} --remote\`, or install it in this project too to test it here.`,
      );
    } else {
      printFailure({ type, message, stackTrace: stack_trace ?? null });
    }
    process.exit(1);
  }
}

/**
 * Register the `test` subcommand under `canup actions`.
 *
 * Two execution modes:
 * - Local (default): spawns a python3 or node subprocess, streams output live
 * - Remote (--remote): sends code to Lambda via test API endpoint
 *
 * Neither mode modifies deployed code.
 */
export function registerActionsTestAction(actionsCommand: Command): void {
  actionsCommand
    .command('test <action>')
    .description('Run an action on your computer, or on CanUp with --remote')
    .option('--params <json>', 'Parameters as JSON string or path to JSON file')
    .option('--context <json>', 'Override mock context values (JSON string)')
    .option('--remote', 'Run it on CanUp instead of your computer (deployed code is not changed)')
    .action(
      async (action: string, opts: { params?: string; context?: string; remote?: boolean }) => {
        try {
          const { config, apiKey, canupDir } = requireProject();

          // Resolve the action file
          const actionPath = resolveActionFile(action, canupDir, config);
          const language = detectLanguage(actionPath);
          const slug = pathParse(actionPath).name;
          const params = parseParams(opts.params);

          if (opts.remote) {
            await runRemoteTest(actionPath, slug, language, params, config.appId, apiKey);
          } else {
            const context = localTestContext(config.appId, parseContextOverrides(opts.context));
            await runLocalTest(actionPath, language, params, context);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);

          if (reportApiError(err, 'app')) {
            process.exit(1);
          }

          if (isCanupError(err) && err.code === 'APP_NOT_FOUND') {
            error('App not found on server.');
            hint('Check your project config or use local mode (without --remote).');
            process.exit(1);
          }

          error(`Test failed: ${message}`);
          process.exit(1);
        }
      },
    );
}
