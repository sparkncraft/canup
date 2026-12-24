import chalk from 'chalk';
import type { Command } from 'commander';
import { isCanupError } from '@canup/contracts';
import type { InvocationDetail, InvocationSummary } from '@canup/contracts';
import { requireClient } from '../../config/require-project.js';
import { error, hint, info, label, dim, formatTable } from '../../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../../ui/json.js';
import { reportApiError } from '../../ui/api-errors.js';
import { parsePositiveInteger } from '../../lib/options.js';
import { formatDuration } from '../../lib/format.js';
import { CLI_COMMAND, helpExamples } from '../../lib/command.js';
import { USAGE_ERROR_EXIT_CODE } from '../../lib/exit-codes.js';

/**
 * Simple relative time formatting.
 * Returns strings like "2s ago", "5m ago", "3h ago", "2d ago".
 */
function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffSec = Math.floor((now - then) / 1000);

  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}h ago`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay}d ago`;
}

/**
 * Colorize a run's status for terminal display.
 */
function colorStatus(status: string): string {
  if (status === 'success') return chalk.green(status);
  if (status === 'error') return chalk.red(status);
  return status;
}

interface LogsOptions {
  id?: string;
  limit?: number;
  search?: string;
  cursor?: string;
  json?: boolean;
}

/** One run in `--json`, in the words of the docs and an action's code. */
function runJson(run: InvocationSummary) {
  return {
    id: run.id,
    action: run.actionSlug,
    status: run.status,
    durationMs: run.durationMs,
    errorType: run.errorType,
    createdAt: run.createdAt,
    source: run.source,
    userId: run.canvaUserId,
    brandId: run.canvaBrandId,
  };
}

/** One run in full in `--json`: what it threw and what it printed. */
function runDetailJson(run: InvocationDetail) {
  return {
    ...runJson(run),
    errorMessage: run.detail?.errorMessage ?? null,
    stackTrace: run.detail?.stackTrace ?? null,
    output: run.detail?.printOutput ?? null,
  };
}

/** Lists past runs, or shows one in full. */
async function showLogs(slug: string | undefined, options: LogsOptions): Promise<void> {
  if (options.id && slug !== undefined) {
    error('--id shows one run by its ID, of any action: leave out the action name.');
    process.exit(USAGE_ERROR_EXIT_CODE);
    return;
  }
  const { config, client } = requireClient();

  try {
    if (options.id) {
      const run = await client.getInvocationDetail(config.appId, options.id);
      if (options.json) printJson(runDetailJson(run));
      else showRunDetail(run);
      return;
    }
    const page = await client.listInvocations(config.appId, slug, {
      limit: options.limit,
      search: options.search,
      cursor: options.cursor,
    });
    // CanUp lists no runs for a name the app has no action for: say so, so a
    // typo doesn't read as "no runs yet".
    if (slug !== undefined && page.items.length === 0) {
      const actions = await client.listActions(config.appId);
      if (!actions.some((action) => action.slug === slug)) {
        error(`Action not found: ${slug}`);
        hint(`Run \`${CLI_COMMAND} actions list\` to see your actions.`);
        process.exit(1);
        return;
      }
    }
    if (options.json) printJson({ runs: page.items.map(runJson), nextCursor: page.nextCursor });
    else showRunsList(page.items, page.nextCursor, slug, options);
  } catch (err) {
    if (reportApiError(err, 'app')) {
      process.exit(1);
    }
    if (isCanupError(err) && err.code === 'INVOCATION_NOT_FOUND') {
      error('Run not found.');
      hint(`Run \`${CLI_COMMAND} actions logs\` to see recent runs.`);
      process.exit(1);
    }
    error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

/** The options both names of the command take. */
function withLogsOptions(command: Command): Command {
  return command
    .option('--id <uuid>', 'Show one run in full')
    .option('--limit <n>', 'Number of results (default: 25)', parsePositiveInteger)
    .option('--search <term>', 'Show only runs that contain this text')
    .option('--cursor <cursor>', 'Show the next page, from the command a list ends with')
    .option('--json', JSON_OPTION_DESCRIPTION)
    .action(showLogs);
}

/**
 * `actions logs`: past runs and their output. `actions runs` does the same for
 * anyone who learned that name, hidden from help and from typo suggestions,
 * so a slip of one letter never leads to `actions run`, which runs the action.
 */
/** `text` as one shell word that a shell passes on as typed: no `$` expansion, no command in backticks. */
function shellQuote(text: string): string {
  return `'${text.replaceAll("'", `'\\''`)}'`;
}

export function registerActionsLogsAction(actionsCommand: Command): void {
  withLogsOptions(
    actionsCommand
      .command('logs [name]')
      .description('View past runs of your actions and what they printed')
      .addHelpText(
        'after',
        helpExamples([
          ['actions logs', 'The latest runs of every action'],
          ['actions logs resize --limit 10', 'The last 10 runs of resize'],
          ['actions logs --id <run id>', 'One run in full'],
        ]),
      ),
  );
  withLogsOptions(actionsCommand.command('runs [name]', { hidden: true }));
}

/** A run's duration, or a dash while it has none (still running). */
function durationCell(durationMs: number | null): string {
  return durationMs === null ? '—' : formatDuration(durationMs);
}

/**
 * Show one run in full (--id mode).
 */
function showRunDetail(entry: InvocationDetail): void {
  label('Run', entry.id);
  label('Action', entry.actionSlug ?? '—');
  label('Status', colorStatus(entry.status));
  label('Duration', durationCell(entry.durationMs));
  label('Source', entry.source);
  label('Timestamp', entry.createdAt);

  if (entry.errorType) {
    label('Error Type', entry.errorType);
  }
  if (entry.detail?.errorMessage) {
    label('Error', entry.detail.errorMessage);
  }
  if (entry.detail?.stackTrace) {
    console.log('\n' + dim('Stack Trace:'));
    console.log(entry.detail.stackTrace);
  }
  if (entry.detail?.printOutput) {
    console.log('\n' + dim('Output:'));
    console.log(entry.detail.printOutput);
  }
}

/**
 * Show the list of runs.
 */
function showRunsList(
  runs: InvocationSummary[],
  nextCursor: string | null,
  slug: string | undefined,
  options: LogsOptions,
): void {
  if (runs.length === 0) {
    info('No runs found.');
    if (slug) {
      hint('Try without an action name to see every run.');
    }
    return;
  }

  const table = formatTable(
    ['ID', 'Action', 'Status', 'Duration', 'Source', 'Time'],
    runs.map((e) => [
      e.id,
      e.actionSlug ?? '—',
      colorStatus(e.status),
      durationCell(e.durationMs),
      e.source,
      timeAgo(e.createdAt),
    ]),
  );
  console.log(table);
  if (nextCursor != null) {
    const command = [
      `${CLI_COMMAND} actions logs`,
      slug,
      options.limit === undefined ? undefined : `--limit ${options.limit}`,
      options.search === undefined ? undefined : `--search ${shellQuote(options.search)}`,
      `--cursor ${nextCursor}`,
    ].filter((part) => part !== undefined);
    hint(`More runs: \`${command.join(' ')}\``);
  }
}
