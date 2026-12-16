import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { isActionFailureType, type TestErrorDetail, type TestResult } from '@canup/contracts';
import { USAGE_ERROR_EXIT_CODE } from '../../lib/exit-codes.js';
import { error, dim } from '../../ui/output.js';
import { createSpinner } from '../../ui/spinner.js';
import { formatDuration } from '../../lib/format.js';

/**
 * Parse the `--params` option: an inline JSON string, a path to a JSON file,
 * or empty (`{}`). Exits with a helpful message on malformed input.
 */
export function parseParams(paramsArg?: string): unknown {
  if (!paramsArg) return {};

  const trimmed = paramsArg.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      error('Invalid --params: failed to parse JSON string.');
      process.exit(USAGE_ERROR_EXIT_CODE);
    }
  }

  // Try as file path
  const filePath = resolve(trimmed);
  if (existsSync(filePath)) {
    try {
      const content = readFileSync(filePath, 'utf-8');
      return JSON.parse(content);
    } catch {
      error(`Invalid --params: failed to parse JSON from file ${trimmed}`);
      process.exit(USAGE_ERROR_EXIT_CODE);
    }
  }

  error('Invalid --params: must be a JSON string or path to a JSON file.');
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
