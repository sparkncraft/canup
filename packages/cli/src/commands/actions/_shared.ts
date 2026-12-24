import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isActionFailureType, type TestErrorDetail, type TestResult } from '@canup/contracts';
import type { CanupClient } from '../../api-client.js';
import { USAGE_ERROR_EXIT_CODE } from '../../lib/exit-codes.js';
import { error, dim, hint } from '../../ui/output.js';
import { CLI_COMMAND } from '../../lib/command.js';
import { createSpinner } from '../../ui/spinner.js';
import { formatDuration } from '../../lib/format.js';

/** The params the messages about `--params` show as an example. */
const EXAMPLE_PARAMS = '{"prompt":"hello"}';

/**
 * Parse the `--params` option: an inline JSON object, a path to a file holding
 * one, or empty (`{}`). A run's params reach the action as an object, and CanUp
 * refuses anything else, so any other JSON is refused here too. Exits with a
 * usage error on malformed input.
 */
export function parseParams(paramsArg?: string): Record<string, unknown> {
  if (!paramsArg) return {};

  const trimmed = paramsArg.trim();
  const looksLikeJson = trimmed.startsWith('{') || trimmed.startsWith('[');
  const filePath = resolve(trimmed);
  const fromFile = !looksLikeJson && existsSync(filePath);
  let value: unknown;
  try {
    value = JSON.parse(fromFile ? readFileSync(filePath, 'utf-8') : trimmed);
  } catch {
    if (fromFile) return refuseParams(`failed to parse JSON from file ${trimmed}`);
    if (looksLikeJson) return refuseParams('failed to parse JSON string.');
    return refuseParams(
      `there is no file ${trimmed}. Give a JSON object, such as '${EXAMPLE_PARAMS}', or the path of a file holding one.`,
    );
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return refuseParams(`must be a JSON object, like '${EXAMPLE_PARAMS}'.`);
  }
  return value as Record<string, unknown>;
}

function refuseParams(problem: string): never {
  error(`Invalid --params: ${problem}`);
  process.exit(USAGE_ERROR_EXIT_CODE);
}

export interface RunLabels {
  running: string;
  succeeded: string;
  failed: string;
}

/**
 * Run an action on the server behind a spinner that ends with the run's outcome:
 * `succeeded` or `failed` from the result. A request that throws fails the
 * spinner with its `running` text and rethrows for the command to report.
 */
export async function runRemote(
  labels: RunLabels,
  run: () => Promise<TestResult>,
): Promise<TestResult> {
  const spin = createSpinner(labels.running);
  let result: TestResult;
  try {
    result = await run();
  } catch (err) {
    spin.fail(labels.running);
    throw err;
  }

  if (result.ok) {
    spin.succeed(labels.succeeded);
  } else {
    spin.fail(labels.failed);
  }
  return result;
}

/** Print what a run returned; a handler that returns nothing reports `null`. */
export function printReturned(value: unknown, durationMs: number): void {
  console.log(
    `Returned: ${JSON.stringify(value ?? null, null, 2)} ${dim(`(${formatDuration(durationMs)})`)}`,
  );
}

/**
 * Print the detail of a {@link TestResult} after {@link runRemote} has reported
 * the outcome: the captured output, then what the run returned or why it
 * failed. Exits the process on failure.
 */
export function displayTestResult(result: TestResult): void {
  const { printOutput } = result.ok ? result.data : result.error;
  if (printOutput) {
    console.log(dim('Output:'));
    console.log(printOutput);
  }

  if (result.ok) {
    printReturned(result.data.result, result.data.durationMs);
    return;
  }

  printFailure(result.error);
  process.exit(1);
}

/**
 * Print why a run failed: the message alone for a fixed action failure type,
 * `Type: message` for an error the script raised, then the stack frames.
 */
export function printFailure({
  type,
  message,
  stackTrace,
}: Pick<TestErrorDetail, 'type' | 'message' | 'stackTrace'>): void {
  const scriptErrorLine = `${type}: ${message}`;
  error(isActionFailureType(type) ? message : scriptErrorLine);
  const frames = stackTrace ? stackWithoutHeader(stackTrace, scriptErrorLine) : '';
  if (frames) {
    console.error(dim(frames));
  }
}

/**
 * The stack without the `Type: message` header already printed above it: a Node
 * stack starts with it, a Python traceback ends with it. The message may span lines.
 */
function stackWithoutHeader(stackTrace: string, header: string): string {
  const stack = stackTrace.trimEnd();
  if (stack === header) return '';
  if (stack.startsWith(`${header}\n`)) return stack.slice(header.length + 1);
  if (stack.endsWith(`\n${header}`)) return stack.slice(0, -(header.length + 1));
  return stack;
}

/**
 * The Python packages the app installs on CanUp, which an action's
 * `import` gets even when another action has the same name; none when they
 * can't be read.
 */
export async function installedPythonPackages(
  client: CanupClient,
  appId: string,
): Promise<Set<string>> {
  try {
    const { packages } = await client.listDeps(appId, 'python');
    return new Set(packages.map((pkg) => pkg.name));
  } catch {
    return new Set();
  }
}

/**
 * Say why canup/actions/ has no file for `name`, from what CanUp knows of it:
 * a track-only action has no code to test or deploy, code on CanUp can be
 * pulled, and any other name gets a file with `actions new`. When CanUp can't
 * be asked, only that the file is missing.
 */
export async function reportNoActionFile(
  client: CanupClient,
  appId: string,
  name: string,
  task: 'test' | 'deploy',
): Promise<void> {
  const remote = await client.listActions(appId).then(
    (actions) => actions.find((action) => action.slug === name),
    () => undefined,
  );
  const writeCode = `\`${CLI_COMMAND} actions new ${name} --language typescript\` (or javascript, or python)`;
  if (remote?.language === null) {
    error(`${name} is track only: your Canva app runs it, so it has no code to ${task}.`);
    hint(`To run its code on CanUp instead: ${writeCode}, then deploy it.`);
  } else if (remote?.contentHash) {
    error(`${name} has code on CanUp but no file in canup/actions/.`);
    hint(`Download it with \`${CLI_COMMAND} pull ${name}\`.`);
  } else {
    error(`No file for ${name} in canup/actions/.`);
    hint(`Check the name, or create one with: ${writeCode}.`);
  }
}
