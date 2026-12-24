import { readFileSync } from 'node:fs';
import { basename, relative } from 'node:path';
import type { Command } from 'commander';
import type { CreditInterval, DeployActionResult, PlanStartingQuota } from '@canup/contracts';
import { requireClient } from '../../config/require-project.js';
import { getActionsDir } from '../../config/project-config.js';
import {
  DuplicateActionFilesError,
  discoverActions,
  resolveActionByName,
  type DiscoveredAction,
} from '../../config/actions-discovery.js';
import {
  compareWithRemote,
  contentHash,
  readSyncRecord,
  recordedHash,
  recordSynced,
  type SyncState,
} from '../../config/sync-record.js';
import { projectImportProblems } from '../../config/project-imports.js';
import type { CanupClient } from '../../api-client.js';
import { languageLabel, plural } from '../../lib/format.js';
import { error, hint, label, success, info } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { withSpinner } from '../../ui/spinner.js';
import { CLI_COMMAND } from '../../lib/command.js';
import { installedPythonPackages } from './_shared.js';

/** How a quota reads after its number: "3 in total", "10 a month". */
const QUOTA_INTERVAL_WORDS: Record<CreditInterval, string> = {
  daily: 'a day',
  weekly: 'a week',
  monthly: 'a month',
  lifetime: 'in total',
};

const DEPLOY_DESCRIPTION = 'Deploy changed actions to CanUp (no name = every action)';
const FORCE_OPTION_DESCRIPTION =
  'Deploy even when the action was changed, deleted or made track only in the dashboard since your last pull or deploy';

function describeStartingQuota({ planName, quota, interval }: PlanStartingQuota): string {
  return quota === null
    ? `${planName} unlimited`
    : `${planName} ${quota} ${QUOTA_INTERVAL_WORDS[interval]}`;
}

/**
 * Tell the developer, on the deploy that published an action, which plans it
 * was added to with what quota, and where to change it.
 */
export function reportAddedToPlans(slug: string, result: DeployActionResult): void {
  if (!result.addedToPlans?.length) return;
  info(
    `Added to your plans: ${result.addedToPlans.map(describeStartingQuota).join(', ')}. ` +
      `Change it in the dashboard under Actions → ${slug} → Credits.`,
  );
}

/**
 * Detect if an argument looks like a legacy file path (contains / or \ or has a file extension).
 */
function isLegacyFilePath(arg: string): boolean {
  return arg.includes('/') || arg.includes('\\') || /\.\w+$/.test(arg);
}

/** The file names of every action name that more than one file defines. */
function duplicateActionFiles(actions: DiscoveredAction[]): Map<string, string[]> {
  const filesByName = new Map<string, string[]>();
  for (const { name, filePath } of actions) {
    filesByName.set(name, [...(filesByName.get(name) ?? []), basename(filePath)]);
  }
  return new Map([...filesByName].filter(([, files]) => files.length > 1));
}

/**
 * Say why each action that imports another file of the project can't be
 * deployed: on CanUp it would run without that file. True when one does.
 */
async function reportProjectImports(
  actions: DiscoveredAction[],
  ctx: DeployContext,
): Promise<boolean> {
  const pythonPackages = actions.some((action) => action.language === 'python')
    ? await installedPythonPackages(ctx.client, ctx.appId)
    : undefined;
  const problems: string[] = [];
  for (const { filePath } of actions) {
    const code = readFileSync(filePath, 'utf-8');
    problems.push(...(await projectImportProblems(filePath, code, pythonPackages)));
  }
  problems.forEach((problem) => {
    error(problem);
  });
  return problems.length > 0;
}

/**
 * Why an action is held back, with the commands that resolve it; undefined
 * when nothing in the dashboard stands in the way of deploying it.
 */
function dashboardEditMessage(
  state: SyncState,
  { name, filePath }: DiscoveredAction,
  projectRoot: string,
): string | undefined {
  const force = `\`${CLI_COMMAND} deploy ${name} --force\``;
  switch (state) {
    case 'changed_remotely':
      return (
        `${name} was changed in the dashboard since your last pull or deploy. ` +
        `Run \`${CLI_COMMAND} pull ${name} --force\` to take it (replaces your local file), or ${force} to replace it.`
      );
    case 'deleted_remotely':
      return (
        `${name} was deleted in the dashboard. ` +
        `Run \`${CLI_COMMAND} actions remove ${name}\` to delete your local file too, or ${force} to create it again.`
      );
    case 'track_only_remotely':
      return (
        `${name} is track only in the dashboard now. ` +
        `Run ${force} to give it this code again, or delete ${relative(projectRoot, filePath)} to keep it track only.`
      );
    default:
      return undefined;
  }
}

interface DeployContext {
  appId: string;
  client: CanupClient;
  projectRoot: string;
  canupDir: string;
  /** CanUp's code hash per action slug; null for an action without code. */
  remoteHashes: Map<string, string | null>;
  force: boolean;
}

/**
 * What happened to one action: deployed, already on CanUp, or held back
 * because CanUp changed since the last pull or deploy.
 */
type DeployOutcome = 'deployed' | 'unchanged' | 'held';

/**
 * Deploy one local action unless CanUp already holds its code, or CanUp's
 * copy was changed, deleted or made track only in the dashboard since this
 * project last pulled or deployed it (then it is held back with how to
 * resolve it, unless `force`). Records the hash CanUp holds afterwards.
 */
async function deployAction(
  action: DiscoveredAction,
  ctx: DeployContext,
): Promise<{ outcome: DeployOutcome; result?: DeployActionResult }> {
  const code = readFileSync(action.filePath, 'utf-8');
  const localHash = contentHash(code);
  const state = compareWithRemote(
    localHash,
    ctx.remoteHashes.get(action.name),
    recordedHash(readSyncRecord(ctx.canupDir), action.name),
  );

  if (state === 'unchanged') {
    recordSynced(ctx.canupDir, action.name, localHash);
    info(`${action.name} — unchanged, skipping`);
    return { outcome: 'unchanged' };
  }

  const heldMessage = ctx.force ? undefined : dashboardEditMessage(state, action, ctx.projectRoot);
  if (heldMessage) {
    error(heldMessage);
    return { outcome: 'held' };
  }

  const result = await withSpinner(
    `Deploying ${action.name}...`,
    () => ctx.client.deployAction(ctx.appId, action.name, code, action.language),
    `Deployed ${action.name}`,
  );
  recordSynced(ctx.canupDir, action.name, localHash);
  return { outcome: 'deployed', result };
}

/**
 * Deploy a single action by name from the convention directory.
 */
async function deploySingle(name: string, actionsDir: string, ctx: DeployContext): Promise<void> {
  const action = resolveActionByName(actionsDir, name);
  if (!action) {
    error(`Action not found in ${actionsDir}: ${name}`);
    hint('Available extensions: .py, .js, .ts, .mjs, .mts');
    hint(
      `Create one with: ${CLI_COMMAND} actions new ${name} --language typescript (or javascript, or python)`,
    );
    process.exit(1);
    return;
  }
  if (await reportProjectImports([action], ctx)) {
    process.exit(1);
    return;
  }

  const { outcome, result } = await deployAction(action, ctx);
  if (outcome === 'held') {
    process.exit(1);
    return;
  }
  if (!result) return;

  label('Action', action.name);
  label('Language', languageLabel(action.language));
  if (!result.lambdaReady) {
    hint("CanUp is still preparing this action's runtime, so its first run may take longer.");
  }
  reportAddedToPlans(action.name, result);
}

/**
 * Deploy all actions found in the convention directory. Skips unchanged
 * files, and holds back the ones changed or deleted in the dashboard; any
 * held back makes the command exit 1 once the others are deployed.
 */
async function deployAll(actionsDir: string, ctx: DeployContext): Promise<void> {
  const localActions = discoverActions(actionsDir);

  if (localActions.length === 0) {
    error('No action files found in ' + actionsDir);
    hint(
      `Create one with: ${CLI_COMMAND} actions new <name> --language typescript (or javascript, or python)`,
    );
    process.exit(1);
    return;
  }

  const duplicates = duplicateActionFiles(localActions);
  if (duplicates.size > 0) {
    for (const [name, files] of duplicates) {
      error(new DuplicateActionFilesError(name, files).message);
    }
    process.exit(1);
    return;
  }
  if (await reportProjectImports(localActions, ctx)) {
    process.exit(1);
    return;
  }

  const counts: Record<DeployOutcome, number> = { deployed: 0, unchanged: 0, held: 0 };
  for (const action of localActions) {
    const { outcome, result } = await deployAction(action, ctx);
    if (result) reportAddedToPlans(action.name, result);
    counts[outcome]++;
  }

  const rest = [
    counts.unchanged > 0 ? `${counts.unchanged} unchanged` : '',
    counts.held > 0 ? `${counts.held} not deployed` : '',
  ].filter(Boolean);

  if (counts.deployed > 0) {
    success([`Deployed ${plural(counts.deployed, 'action')}`, ...rest].join(', '));
  } else if (counts.held === 0) {
    info(`All ${plural(counts.unchanged, 'action')} unchanged`);
  } else {
    info(['Deployed nothing', ...rest].join(', '));
  }

  if (counts.held > 0) process.exit(1);
}

async function runDeploy(name: string | undefined, { force }: { force?: boolean }): Promise<void> {
  try {
    const { config, canupDir, projectRoot, client } = requireClient();
    const actionsDir = getActionsDir(canupDir, config);

    // Fetch remote actions with content hashes for skip-unchanged
    const remoteList = await client.listActions(config.appId);
    const ctx: DeployContext = {
      appId: config.appId,
      client,
      projectRoot,
      canupDir,
      remoteHashes: new Map(remoteList.map((a) => [a.slug, a.contentHash])),
      force: force ?? false,
    };

    if (!name) {
      await deployAll(actionsDir, ctx);
      return;
    }

    if (isLegacyFilePath(name)) {
      const bareName = name.replace(/\.\w+$/, '').replace(/.*[\\/]/, '');
      hint(`Tip: Use action names instead of file paths: ${CLI_COMMAND} deploy ${bareName}`);
      hint('Actions are now resolved from canup/actions/ by convention.');
      await deploySingle(bareName, actionsDir, ctx);
    } else {
      await deploySingle(name, actionsDir, ctx);
    }
  } catch (err) {
    if (!reportApiError(err, 'app')) {
      error(err instanceof Error ? err.message : String(err));
    }
    process.exit(1);
  }
}

/** Add `deploy [name]` to `parent`: `canup actions deploy`, and its shortcut `canup deploy`. */
export function addDeployCommand(parent: Command): void {
  parent
    .command('deploy [name]')
    .description(DEPLOY_DESCRIPTION)
    .option('--force', FORCE_OPTION_DESCRIPTION)
    .action(runDeploy);
}
