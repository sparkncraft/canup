import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { Option, type Command } from 'commander';
import { assertLanguage } from '../../lib/options.js';
import { requireClient, requireProject } from '../../config/require-project.js';
import { getActionsDir } from '../../config/project-config.js';
import { resolveActionByName } from '../../config/actions-discovery.js';
import { forgetSynced } from '../../config/sync-record.js';
import { USAGE_ERROR_EXIT_CODE } from '../../lib/exit-codes.js';
import { success, error, hint, label } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { createSpinner } from '../../ui/spinner.js';
import { reportAddedToPlans } from './deploy.js';
import { CLI_COMMAND } from '../../lib/command.js';

const ACTION_SLUG_MIN_LENGTH = 2;
const ACTION_SLUG_MAX_LENGTH = 64;

// Lowercase letters, numbers and hyphens; must start and end with a letter or
// number. The character classes already bound length to 2..64.
const ACTION_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/;

// A key every JavaScript object inherits, so the platform refuses it.
const RESERVED_ACTION_SLUGS: readonly string[] = ['constructor'];

function isValidActionSlug(name: string): boolean {
  return (
    name.length >= ACTION_SLUG_MIN_LENGTH &&
    name.length <= ACTION_SLUG_MAX_LENGTH &&
    ACTION_SLUG_PATTERN.test(name)
  );
}

const PYTHON_TEMPLATE = (name: string) => `def handler(params, context):
    """
    Process request from Canva App.

    Args:
        params: JSON data from your app
        context: Platform context (userId, brandId, appId, invocationId)

    Returns:
        Any JSON-serializable value
    """
    return {"message": "Hello from ${name}!"}
`;

const NODEJS_TEMPLATE = (name: string) => `export async function handler(params, context) {
  /**
   * Process request from Canva App.
   *
   * @param {Object} params - JSON data from your app
   * @param {Object} context - Platform context (userId, brandId, appId, invocationId)
   * @returns {any} JSON-serializable value
   */
  return { message: "Hello from ${name}!" };
}
`;

/**
 * Create a track-only action on CanUp: it has no file here, the Canva app runs
 * the feature itself and CanUp counts each run. Refused when CanUp already has
 * an action of that name, or this project has a file for it.
 */
async function createTrackOnly(name: string): Promise<void> {
  const { config, client, canupDir, projectRoot } = requireClient();

  const localFile = resolveActionByName(getActionsDir(canupDir, config), name);
  if (localFile) {
    error(`${relative(projectRoot, localFile.filePath)} already exists.`);
    hint(
      `Deploy it with \`${CLI_COMMAND} deploy ${name}\`, or delete it to make ${name} track only.`,
    );
    process.exit(1);
    return;
  }

  const creating = `Creating ${name}...`;
  const spin = createSpinner(creating);
  try {
    const remote = await client.listActions(config.appId);
    if (remote.some((a) => a.slug === name)) {
      spin.fail(creating);
      error(`CanUp already has an action named ${name}.`);
      hint(`Run \`${CLI_COMMAND} actions list\` to see your actions.`);
      process.exit(1);
      return;
    }

    const result = await client.createTrackOnlyAction(config.appId, name);
    spin.succeed(`Created ${name} on CanUp (track only)`);
    reportAddedToPlans(name, result);
    hint(`Add <ActionButton action="${name}"> to your app; each click uses one credit.`);
    hint(
      `To run its code on CanUp instead: \`${CLI_COMMAND} actions new ${name} --language nodejs\` (or python), then deploy it.`,
    );
  } catch (err) {
    spin.fail(creating);
    if (!reportApiError(err, 'app')) {
      error(err instanceof Error ? err.message : String(err));
    }
    process.exit(1);
  }
}

export function registerActionsNewAction(actionsCommand: Command): void {
  actionsCommand
    .command('new <name>')
    .description(
      'Create an action: track only on CanUp (your app runs the feature), or with --language a code file to deploy',
    )
    .option(
      '-l, --language <language>',
      'Give it code on CanUp: a file to deploy, in nodejs or python',
    )
    // Track only is the default; the option stays for scripts written when it wasn't.
    .addOption(new Option('--track-only').conflicts('language').hideHelp())
    .action(async (name: string, { language }: { language?: string }) => {
      if (!isValidActionSlug(name)) {
        error(`Invalid action name: ${name}`);
        hint(
          'Name must be 2-64 chars, lowercase letters, numbers, and hyphens. Must start and end with a letter or number.',
        );
        process.exit(USAGE_ERROR_EXIT_CODE);
      }

      if (RESERVED_ACTION_SLUGS.includes(name)) {
        error(`Action name "${name}" is reserved. Choose another name.`);
        process.exit(USAGE_ERROR_EXIT_CODE);
      }

      if (language === undefined) {
        await createTrackOnly(name);
        return;
      }

      assertLanguage(language);

      const { canupDir, config } = requireProject();
      const actionsDir = getActionsDir(canupDir, config);

      mkdirSync(actionsDir, { recursive: true });

      const extension = language === 'python' ? '.py' : '.js';
      const filePath = join(actionsDir, name + extension);

      if (existsSync(filePath)) {
        error(`Action file already exists: ${filePath}`);
        hint('Edit it directly or choose a different name.');
        process.exit(1);
      }

      const template = language === 'python' ? PYTHON_TEMPLATE(name) : NODEJS_TEMPLATE(name);
      writeFileSync(filePath, template);
      // A new file starts a new action, whatever an earlier one of that name was.
      forgetSynced(canupDir, name);

      success(`Created ${name}`);
      label('File', filePath);
      hint(`Edit the handler, then run: ${CLI_COMMAND} actions test ${name}`);
    });
}
