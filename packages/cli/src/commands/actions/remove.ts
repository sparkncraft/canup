import { unlinkSync } from 'node:fs';
import { relative } from 'node:path';
import type { Command } from 'commander';
import { isCanupError } from '@canup/contracts';
import { requireClient } from '../../config/require-project.js';
import { getActionsDir } from '../../config/project-config.js';
import { resolveActionByName } from '../../config/actions-discovery.js';
import { forgetSynced, readSyncRecord, recordedHash } from '../../config/sync-record.js';
import { success, error, hint } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { confirmDestructive, YES_OPTION_DESCRIPTION } from '../../ui/prompts.js';
import { CLI_COMMAND } from '../../lib/command.js';

/**
 * Register `actions remove`: deletes the action on CanUp, then its local file
 * and its line in canup/sync.json, so the next deploy does not bring it back.
 * When CanUp no longer has it (deleted in the dashboard), the local file and
 * the record are still cleaned up.
 */
export function registerActionsRemoveAction(actionsCommand: Command): void {
  actionsCommand
    .command('remove <name>')
    .aliases(['rm', 'delete'])
    .description('Remove an action from CanUp and delete its local file')
    .option('-y, --yes', YES_OPTION_DESCRIPTION)
    .action(async (name: string, options: { yes?: boolean }) => {
      const { config, client, canupDir, projectRoot } = requireClient();
      const localFile = resolveActionByName(getActionsDir(canupDir, config), name)?.filePath;
      const shownFile = localFile && relative(projectRoot, localFile);

      const question = shownFile
        ? `Remove the action "${name}" and delete ${shownFile}?`
        : `Remove the action "${name}"?`;
      if (!(await confirmDestructive(question, options))) return;

      const removeLocal = (): void => {
        if (localFile) unlinkSync(localFile);
        forgetSynced(canupDir, name);
      };

      try {
        await client.deleteAction(config.appId, name);
        removeLocal();
        success(shownFile ? `Removed ${name} and deleted ${shownFile}` : `Removed ${name}`);
      } catch (err) {
        if (isCanupError(err) && err.code === 'ACTION_NOT_FOUND') {
          const known = recordedHash(readSyncRecord(canupDir), name) !== undefined;
          if (shownFile || known) {
            removeLocal();
            success(
              shownFile
                ? `${name} was already gone from CanUp. Deleted ${shownFile}.`
                : `${name} was already gone from CanUp.`,
            );
            return;
          }
          error(`Action not found: ${name}`);
          hint(`Run \`${CLI_COMMAND} actions list\` to see deployed actions.`);
        } else if (!reportApiError(err, 'app')) {
          error(err instanceof Error ? err.message : String(err));
        }
        process.exit(1);
      }
    });
}
