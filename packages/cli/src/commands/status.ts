import type { Command } from 'commander';
import { requireClient } from '../config/require-project.js';
import { getActionsDir } from '../config/project-config.js';
import { discoverActions } from '../config/actions-discovery.js';
import { error, dim } from '../ui/output.js';
import { JSON_OPTION_DESCRIPTION, printJson } from '../ui/json.js';
import { reportApiError } from '../ui/api-errors.js';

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
  language: string | null;
  state: ActionState;
  updatedAt?: string;
}

/**
 * - `deployed`: its code runs on CanUp.
 * - `not_deployed`: CanUp knows it, its code is not up yet.
 * - `local_only`: a file in this project CanUp has not seen.
 * - `track_only`: CanUp counts its runs; the app runs the code itself.
 */
type ActionState = 'deployed' | 'not_deployed' | 'local_only' | 'track_only';

const STATE_LABELS: Record<Exclude<ActionState, 'deployed'>, string> = {
  not_deployed: 'not deployed',
  local_only: 'local only',
  track_only: 'track only',
};

const LANGUAGE_LABELS: Record<string, string> = { python: 'Python', nodejs: 'Node.js' };

function languageLabel(language: string | null): string {
  return language === null ? '—' : (LANGUAGE_LABELS[language] ?? language);
}

function mergeActionState(
  localActions: { name: string; language: string }[],
  remoteActions: { slug: string; language: string | null; deployed: boolean; updatedAt: string }[],
): MergedAction[] {
  const localLanguages = new Map(localActions.map((a) => [a.name, a.language]));
  const seen = new Set<string>();
  const result: MergedAction[] = [];

  // Remote actions first (deployed state is authoritative)
  for (const remote of remoteActions) {
    seen.add(remote.slug);
    const language = remote.language ?? localLanguages.get(remote.slug) ?? null;
    const undeployedState = language === null ? 'track_only' : 'not_deployed';
    result.push({
      name: remote.slug,
      language,
      state: remote.deployed ? 'deployed' : undeployedState,
      updatedAt: remote.updatedAt,
    });
  }

  // Local-only actions
  for (const local of localActions) {
    if (!seen.has(local.name)) {
      result.push({
        name: local.name,
        language: local.language,
        state: 'local_only',
      });
    }
  }

  return result;
}

export function registerStatusCommand(program: Command): void {
  program
    .command('status')
    .description('Show project status dashboard')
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
        const merged = mergeActionState(localActions, remoteActions);

        if (options.json) {
          printJson({
            app: { id: appInfo.id, name: appInfo.name },
            actions: merged,
            secrets: secrets.map((s) => s.name),
            packages: {
              python: pythonDepsResult?.packages ?? null,
              nodejs: nodejsDepsResult?.packages ?? null,
            },
            stripe: stripe?.state ?? null,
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
            } else {
              console.log(`    ${name}${lang}${dim(`\u25CB ${STATE_LABELS[action.state]}`)}`);
            }
          }
        } else {
          console.log('  Actions: none');
          console.log(dim('    Create one with: canup actions new <name>'));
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
          depParts.push(`python (${pythonCount} package${pythonCount > 1 ? 's' : ''})`);
        if (nodeCount > 0)
          depParts.push(`nodejs (${nodeCount} package${nodeCount > 1 ? 's' : ''})`);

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
