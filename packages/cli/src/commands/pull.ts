import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Command } from 'commander';
import { requireClient } from '../config/require-project.js';
import { getActionsDir } from '../config/project-config.js';
import { resolveActionByName } from '../config/actions-discovery.js';
import { contentHash, recordSynced } from '../config/sync-record.js';
import { languageLabel } from '../lib/format.js';
import { error, info, success, warn } from '../ui/output.js';
import { reportApiError } from '../ui/api-errors.js';
import { withSpinner } from '../ui/spinner.js';

/**
 * The file extension of a new action file for a language, as `canup actions new` creates it.
 */
function extensionForLanguage(language: string | null): string {
  return language === 'python' ? '.py' : '.js';
}

/**
 * Register the `pull` command.
 *
 * Downloads deployed action scripts from the server to the local
 * canup/actions/ directory, into the action's existing file whatever its
 * extension. Detects conflicts and supports --force to overwrite differing
 * local files. Every action whose local file ends up matching CanUp is
 * recorded in canup/sync.json, so a later deploy can tell a dashboard edit
 * from a local one.
 */
export function registerPullCommand(program: Command): void {
  program
    .command('pull [slug]')
    .description('Download deployed action scripts from the server')
    .option('--force', 'Overwrite local files that differ from remote')
    .action(async (slug?: string, opts?: { force?: boolean }) => {
      try {
        const { config, canupDir, client } = requireClient();
        const actionsDir = getActionsDir(canupDir, config);

        // Ensure actions directory exists
        mkdirSync(actionsDir, { recursive: true });

        // Fetch remote actions with script content
        const remoteActions = await withSpinner(
          'Fetching actions...',
          () => client.listActionsWithScript(config.appId),
          'Fetched actions',
        );

        // Filter to specific slug if provided
        let actions = remoteActions;
        if (slug) {
          actions = remoteActions.filter((a) => a.slug === slug);
          if (actions.length === 0) {
            error(`Action '${slug}' not found`);
            process.exit(1);
          }
        }

        // Filter to actions with scripts (deployed). Track-only actions omit
        // `script` entirely, so guard against both null and undefined.
        const deployedActions = actions.filter((a) => a.script != null);
        if (deployedActions.length === 0) {
          info('No deployed actions to pull');
          return;
        }

        let pulled = 0;
        let upToDate = 0;
        let skipped = 0;

        for (const action of deployedActions) {
          const existing = resolveActionByName(actionsDir, action.slug);
          const remoteHash = contentHash(action.script!);

          if (!existing) {
            // No local file -- write directly
            const fileName = `${action.slug}${extensionForLanguage(action.language)}`;
            writeFileSync(join(actionsDir, fileName), action.script!);
            recordSynced(canupDir, action.slug, remoteHash);
            info(`Pulled ${fileName}`);
            pulled++;
          } else {
            const fileName = basename(existing.filePath);
            const remoteLanguage = action.language === 'python' ? 'python' : 'nodejs';
            if (existing.language !== remoteLanguage) {
              warn(
                `${fileName} is ${languageLabel(existing.language)} but the deployed action is ${languageLabel(remoteLanguage)}; not pulled.`,
              );
              skipped++;
              continue;
            }

            const localContent = readFileSync(existing.filePath, 'utf-8');
            const localHash = contentHash(localContent);

            if (localHash === remoteHash) {
              recordSynced(canupDir, action.slug, remoteHash);
              upToDate++;
            } else if (opts?.force) {
              writeFileSync(existing.filePath, action.script!);
              recordSynced(canupDir, action.slug, remoteHash);
              info(`Pulled ${fileName} (overwritten)`);
              pulled++;
            } else {
              warn(`${fileName} — local file differs (use --force to overwrite)`);
              skipped++;
            }
          }
        }

        // Print summary
        success(
          `Pulled ${pulled} action${pulled !== 1 ? 's' : ''}${upToDate > 0 ? `, ${upToDate} up to date` : ''}${skipped > 0 ? `, ${skipped} skipped` : ''}`,
        );
      } catch (err) {
        if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
