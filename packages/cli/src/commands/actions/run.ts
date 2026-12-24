import type { Command } from 'commander';
import { isCanupError } from '@canup/contracts';
import { requireClient } from '../../config/require-project.js';
import { error, hint } from '../../ui/output.js';
import { reportApiError } from '../../ui/api-errors.js';
import { parseParams, displayTestResult, runRemote } from './_shared.js';
import { CLI_COMMAND, helpExamples } from '../../lib/command.js';

export function registerActionsRunAction(actionsCommand: Command): void {
  actionsCommand
    .command('run <name>')
    .description('Run a deployed action on CanUp; uses no credits and is listed as a test run')
    .addHelpText(
      'after',
      helpExamples([[`actions run resize --params '{"width":800}'`, 'Run the deployed resize']]),
    )
    .option('--params <json>', 'Parameters as JSON string or path to JSON file')
    .action(async (name: string, opts: { params?: string }) => {
      try {
        const { config, client } = requireClient();
        const params = parseParams(opts.params);

        // Fetch the deployed action's code, then invoke it through the app's
        // test endpoint. Actions without deployed code (e.g. track-only) carry
        // no script and cannot be executed from the CLI.
        const actions = await client.listActionsWithScript(config.appId);
        const action = actions.find((a) => a.slug === name);

        if (!action) {
          error(`Action not found: ${name}`);
          hint(`Deploy the action first with \`${CLI_COMMAND} deploy ${name}\`.`);
          process.exit(1);
          return;
        }

        if (action.language === null) {
          error(`${name} is track only: your Canva app runs it, so it has no code to run.`);
          hint(
            `To run its code on CanUp instead: \`${CLI_COMMAND} actions new ${name} --language typescript\` (or javascript, or python), then deploy it.`,
          );
          process.exit(1);
          return;
        }

        if (action.script == null) {
          error(`Action '${name}' has no deployed code to run.`);
          hint(`Deploy code for this action with \`${CLI_COMMAND} deploy ${name}\`.`);
          process.exit(1);
          return;
        }

        const code = action.script;
        const language = action.language === 'python' ? 'python' : 'nodejs';

        const result = await runRemote(
          { running: `Running ${name}...`, succeeded: 'Run succeeded', failed: 'Run failed' },
          () => client.testCode(config.appId, code, language, params, name),
        );

        displayTestResult(result);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);

        if (reportApiError(err, 'app')) {
          process.exit(1);
        }

        if (isCanupError(err) && err.code === 'ACTION_NOT_FOUND') {
          error(`Action not found: ${name}`);
          hint(`Deploy the action first with \`${CLI_COMMAND} deploy ${name}\`.`);
          process.exit(1);
        }

        error(`Run failed: ${message}`);
        process.exit(1);
      }
    });
}
