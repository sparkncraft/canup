import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Command } from 'commander';
import { CLI_COMMAND, helpExamples } from '../lib/command.js';
import { requireClient } from '../config/require-project.js';
import { getActionsDir } from '../config/project-config.js';
import { resolveActionByName } from '../config/actions-discovery.js';
import { contentHash, recordSynced } from '../config/sync-record.js';
import { languageLabel } from '../lib/format.js';
import { error, info, success, warn } from '../ui/output.js';
import { reportApiError } from '../ui/api-errors.js';
import { withSpinner } from '../ui/spinner.js';

/**
 * The extension for a new file of a deployed action. CanUp keeps a Node
 * action's code as it was written, with no file name, so the code says whether
 * it is TypeScript: Node's own type stripper, which CanUp runs it with,
 * changes it or refuses TypeScript it can't strip, such as an enum.
 */
async function extensionFor(language: string | null, script: string): Promise<string> {
  if (language === 'python') return '.py';
  return (await isTypeScript(script)) ? '.ts' : '.js';
}

/**
 * Whether Node's type stripper finds TypeScript in `code`. A runtime without
 * one, such as Bun, gets true: JavaScript saved as `.ts` still runs, while
 * TypeScript saved as `.js` does not. Loaded here, not when the CLI starts,
 * so its absence stops nothing else.
 */
async function isTypeScript(code: string): Promise<boolean> {
  const { stripTypeScriptTypes } = (await import('node:module')) as {
    stripTypeScriptTypes?: (code: string) => string;
  };
  if (!stripTypeScriptTypes) return true;
  // Node warns once that its stripper is experimental; nobody here can act on it.
  // eslint-disable-next-line @typescript-eslint/unbound-method -- put back as is, never called here
  const emitWarning = process.emitWarning;
  process.emitWarning = () => undefined;
  try {
    return stripTypeScriptTypes(code) !== code;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX';
  } finally {
    process.emitWarning = emitWarning;
  }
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
    .command('pull [name]')
    .description("Download your actions' deployed code into canup/actions/")
    .addHelpText(
      'after',
      helpExamples([
        ['pull', 'Download every deployed action'],
        ['pull resize --force', 'Replace your local resize with the deployed one'],
      ]),
    )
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
        if (slug && deployedActions.length === 0) {
          // The one action asked for has no code: say why, and what to do.
          info(
            actions[0]?.language == null
              ? `${slug} is track only: your app runs it, so CanUp has no code to download.`
              : `${slug} has no code on CanUp yet: add it in the dashboard, or write it in canup/actions/ and deploy it.`,
          );
          return;
        }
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
            const fileName = `${action.slug}${await extensionFor(action.language, action.script!)}`;
            writeFileSync(join(actionsDir, fileName), action.script!);
            recordSynced(canupDir, action.slug, remoteHash);
            info(`Pulled ${fileName}`);
            pulled++;
          } else {
            const fileName = basename(existing.filePath);
            const remoteLanguage = action.language === 'python' ? 'python' : 'nodejs';
            if (existing.language !== remoteLanguage) {
              warn(
                `${fileName} is ${languageLabel(existing.language)} but the deployed ${action.slug} is ${languageLabel(remoteLanguage)}; not pulled. ` +
                  `To take the deployed one, delete ${fileName} and pull again; to replace it with yours, run \`${CLI_COMMAND} deploy ${action.slug} --force\`.`,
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
