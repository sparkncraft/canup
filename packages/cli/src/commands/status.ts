import { readFileSync } from 'node:fs';
import type { Command } from 'commander';
import type { Language } from '@canup/contracts';
import { requireClient } from '../config/require-project.js';
import { getActionsDir } from '../config/project-config.js';
import { discoverActions, type DiscoveredAction } from '../config/actions-discovery.js';
import {
  compareWithRemote,
  contentHash,
  readSyncRecord,
  recordedHash,
  type SyncRecord,
} from '../config/sync-record.js';
import { languageLabel } from '../lib/format.js';
import { error, dim, hint } from '../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../ui/json.js';
import { reportApiError } from '../ui/api-errors.js';
import { CLI_COMMAND } from '../lib/command.js';
import { paymentsOf, paymentsReport } from '../lib/payments.js';

/**
 * Relative timestamp helper for status dashboard.
 *
 * Converts an ISO date string into a human-friendly relative time
 * like "just now", "2m ago", "1h ago", "3d ago".
 */
function timeAgo(dateStr: string): string {
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const seconds = Math.floor((now - then) / 1000);

  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return `${Math.floor(seconds / 86400)}d ago`;
}

/**
 * Merged action state: combines local file discovery with remote API state.
 */
interface MergedAction {
  name: string;
  /** Null for a track-only action, which has no code on CanUp. */
  language: Language | null;
  state: ActionState;
  updatedAt?: string;
}

/**
 * - `deployed`: its code runs on CanUp.
 * - `not_deployed`: CanUp knows it, its code is not up yet.
 * - `local_only`: a file in this project CanUp has not seen.
 * - `track_only`: CanUp counts its runs; the app runs the code itself.
 * - `changed_remotely`: its code on CanUp was changed in the dashboard since
 *   this project last pulled or deployed it.
 * - `deleted_remotely`: pulled or deployed before, now gone from CanUp.
 * - `track_only_remotely`: had code when last pulled or deployed, made track
 *   only in the dashboard since.
 */
type ActionState =
  | 'deployed'
  | 'not_deployed'
  | 'local_only'
  | 'track_only'
  | 'changed_remotely'
  | 'deleted_remotely'
  | 'track_only_remotely';

const STATE_LABELS: Record<Exclude<ActionState, 'deployed'>, string> = {
  not_deployed: 'not deployed',
  local_only: 'local only',
  track_only: 'track only',
  changed_remotely: 'changed in dashboard',
  deleted_remotely: 'deleted in dashboard',
  track_only_remotely: 'made track only in dashboard',
};

/** States that need the developer's decision before the next deploy. */
const ATTENTION_STATES: ReadonlySet<ActionState> = new Set([
  'changed_remotely',
  'deleted_remotely',
  'track_only_remotely',
]);

function mergeActionState(
  localActions: DiscoveredAction[],
  remoteActions: {
    slug: string;
    language: Language | null;
    deployed: boolean;
    contentHash: string | null;
    updatedAt: string;
  }[],
  record: SyncRecord,
): MergedAction[] {
  const localByName = new Map(localActions.map((a) => [a.name, a]));
  const seen = new Set<string>();
  const result: MergedAction[] = [];
  const syncState = (local: DiscoveredAction, remoteHash: string | null | undefined) =>
    compareWithRemote(
      contentHash(readFileSync(local.filePath, 'utf-8')),
      remoteHash,
      recordedHash(record, local.name),
    );

  // Remote actions first (deployed state is authoritative)
  for (const remote of remoteActions) {
    seen.add(remote.slug);
    const local = localByName.get(remote.slug);
    const language = remote.language ?? local?.language ?? null;
    const undeployedState = language === null ? 'track_only' : 'not_deployed';
    const dashboardEdit = local === undefined ? undefined : syncState(local, remote.contentHash);
    let state: ActionState = remote.deployed ? 'deployed' : undeployedState;
    if (dashboardEdit === 'changed_remotely' || dashboardEdit === 'track_only_remotely') {
      state = dashboardEdit;
    }
    result.push({ name: remote.slug, language, state, updatedAt: remote.updatedAt });
  }

  // Actions only in this project: new, or deleted on CanUp since the last pull or deploy
  for (const local of localActions) {
    if (!seen.has(local.name)) {
      const deleted = syncState(local, undefined) === 'deleted_remotely';
      result.push({
        name: local.name,
        language: local.language,
        state: deleted ? 'deleted_remotely' : 'local_only',
      });
    }
  }

  return result;
}

export function registerStatusCommand(program: Command): void {
  program
    .command('status')
    .description("Show your app's actions, secrets, packages and payments")
    .option('--json', JSON_OPTION_DESCRIPTION)
    .action(async (options: { json?: boolean }) => {
      try {
        const { config, canupDir, client } = requireClient();
        const actionsDir = getActionsDir(canupDir, config);

        // Fetch all remote state in parallel.
        const [appInfo, remoteActions, secrets, pythonDepsResult, nodejsDepsResult, stripe] =
          await Promise.all([
            client.getAppInfo(config.appId),
            client.listActions(config.appId),
            client.listSecrets(config.appId),
            client.listDeps(config.appId, 'python').catch(() => null),
            client.listDeps(config.appId, 'nodejs').catch(() => null),
            client.stripeStatus(config.appId).catch(() => null),
          ]);

        // Get local actions
        const localActions = discoverActions(actionsDir);

        // Merge action state
        const merged = mergeActionState(localActions, remoteActions, readSyncRecord(canupDir));

        if (options.json) {
          printJson({
            app: { id: appInfo.id, name: appInfo.name },
            // CanUp stores one runtime for JavaScript and TypeScript: `nodejs`.
            actions: merged.map(({ name, language, state, updatedAt }) => ({
              name,
              runtime: language,
              state,
              updatedAt,
            })),
            secrets: secrets.map((s) => s.name),
            packages: {
              python: pythonDepsResult?.packages ?? null,
              nodejs: nodejsDepsResult?.packages ?? null,
            },
            stripe: stripe?.state ?? null,
            payments: paymentsOf(stripe),
          });
          return;
        }

        // ─── Output ───

        // Header
        console.log();
        console.log(`  ${appInfo.name ?? 'CanUp App'} (${appInfo.id})`);
        console.log();

        // Actions section
        if (merged.length > 0) {
          console.log('  Actions:');

          // Calculate column widths for alignment
          const maxName = Math.max(...merged.map((a) => a.name.length));
          const maxLang = Math.max(...merged.map((a) => languageLabel(a.language).length));

          for (const action of merged) {
            const name = action.name.padEnd(maxName + 2);
            const lang = languageLabel(action.language).padEnd(maxLang + 2);

            if (action.state === 'deployed') {
              const time = action.updatedAt ? timeAgo(action.updatedAt) : '';
              console.log(`    ${name}${lang}\u2713 deployed   ${dim(time)}`);
            } else if (ATTENTION_STATES.has(action.state)) {
              console.log(`    ${name}${lang}\u26A0 ${STATE_LABELS[action.state]}`);
            } else {
              console.log(`    ${name}${lang}${dim(`\u25CB ${STATE_LABELS[action.state]}`)}`);
            }
          }
        } else {
          console.log('  Actions: none');
          console.log(dim(`    Create one with: ${CLI_COMMAND} actions new <name>`));
        }

        console.log();

        // Secrets section
        const secretCount = Array.isArray(secrets) ? secrets.length : 0;
        console.log(`  Secrets: ${secretCount > 0 ? `${secretCount} configured` : dim('none')}`);

        // Deps section -- listDeps returns { packages, layerSize, layerArn }, extract packages array
        const pythonPackages = pythonDepsResult?.packages ?? [];
        const nodePackages = nodejsDepsResult?.packages ?? [];
        const pythonCount = pythonPackages.length;
        const nodeCount = nodePackages.length;
        const depParts: string[] = [];
        if (pythonCount > 0)
          depParts.push(
            `${languageLabel('python')} (${pythonCount} package${pythonCount > 1 ? 's' : ''})`,
          );
        if (nodeCount > 0)
          depParts.push(
            `${languageLabel('nodejs')} (${nodeCount} package${nodeCount > 1 ? 's' : ''})`,
          );

        if (depParts.length > 0) {
          console.log(`  Deps: ${depParts.join(', ')}`);
        } else {
          console.log(`  Deps: ${dim('none')}`);
        }

        let stripeLine = 'connected';
        if (!stripe) {
          stripeLine = dim('unknown');
        } else if (stripe.state === 'not_connected') {
          stripeLine = dim('not connected');
        }
        console.log(`  Stripe: ${stripeLine}`);
        const payments = paymentsReport(stripe, config.appId);
        if (payments) console.log(`  ${payments.line}`);
        if (payments?.hint) hint(payments.hint);

        console.log();
      } catch (err) {
        if (reportApiError(err, 'app')) {
          process.exit(1);
        }
        error(`Status failed: ${err instanceof Error ? err.message : String(err)}`);
        process.exit(1);
      }
    });
}
