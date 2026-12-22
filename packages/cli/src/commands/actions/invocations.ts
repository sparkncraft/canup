import chalk from 'chalk';
import type { Command } from 'commander';
import { isCanupError } from '@canup/contracts';
import type { CanupClient } from '../../api-client.js';
import { requireClient } from '../../config/require-project.js';
import { error, hint, info, label, dim, formatTable } from '../../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../../ui/json.js';
import { reportApiError } from '../../ui/api-errors.js';
import { parsePositiveInteger } from '../../lib/options.js';
import { formatDuration } from '../../lib/format.js';
import { CLI_COMMAND } from '../../lib/command.js';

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
 * Colorize execution status for terminal display.
 */
function colorStatus(status: string): string {
  if (status === 'success') return chalk.green(status);
  if (status === 'error') return chalk.red(status);
  return status;
}

export function registerActionsInvocationsAction(actionsCommand: Command): void {
  actionsCommand
    .command('invocations [slug]')
    .description('View execution history')
    .option('--id <uuid>', 'Show single execution detail')
    .option('--limit <n>', 'Number of results (default: 25)', parsePositiveInteger)
    .option('--search <term>', 'Filter invocations by text search')
    .option('--json', JSON_OPTION_DESCRIPTION)
    .action(
      async (
        slug: string | undefined,
        options: { id?: string; limit?: number; search?: string; json?: boolean },
      ) => {
        const { config, client } = requireClient();

        try {
          if (options.json) {
            printJson(
              options.id
                ? await client.getInvocationDetail(config.appId, options.id)
                : await client.listInvocations(config.appId, slug, {
                    limit: options.limit,
                    search: options.search,
                  }),
            );
          } else if (options.id) {
            // Detail mode
            await showInvocationDetail(client, config.appId, options.id);
          } else {
            // List mode
            await showInvocationsList(client, config.appId, slug, options.limit, options.search);
          }
        } catch (err) {
          if (reportApiError(err, 'app')) {
            process.exit(1);
          }
          if (isCanupError(err) && err.code === 'INVOCATION_NOT_FOUND') {
            error('Execution not found.');
            hint(`Run \`${CLI_COMMAND} actions invocations\` to see recent executions.`);
            process.exit(1);
          }
          error(err instanceof Error ? err.message : String(err));
          process.exit(1);
        }
      },
    );
}

/** A run's duration, or a dash while it has none (still running). */
function durationCell(durationMs: number | null): string {
  return durationMs === null ? '—' : formatDuration(durationMs);
}

/**
 * Show full detail for a single log entry (--id mode).
 */
async function showInvocationDetail(client: CanupClient, appId: string, id: string): Promise<void> {
  const entry = await client.getInvocationDetail(appId, id);

  label('Execution', entry.id);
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
 * Show invocation log list.
 */
async function showInvocationsList(
  client: CanupClient,
  appId: string,
  slug?: string,
  limit?: number,
  search?: string,
): Promise<void> {
  const result = await client.listInvocations(appId, slug, { limit, search });

  if (result.items.length === 0) {
    info('No executions found.');
    if (slug) {
      hint('Try without a slug filter to see all executions.');
    }
    return;
  }

  const table = formatTable(
    ['ID', 'Action', 'Status', 'Duration', 'Source', 'Time'],
    result.items.map((e) => [
      e.id,
      e.actionSlug ?? '—',
      colorStatus(e.status),
      durationCell(e.durationMs),
      e.source,
      timeAgo(e.createdAt),
    ]),
  );
  console.log(table);
}
