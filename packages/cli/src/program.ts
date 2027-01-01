import { statSync } from 'node:fs';
import { resolve } from 'node:path';
import { Command } from 'commander';
import { registerLoginCommand } from './commands/login.js';
import { registerLogoutCommand } from './commands/logout.js';
import { registerWhoamiCommand } from './commands/whoami.js';
import { registerIconCommand } from './commands/icon.js';
import { registerInitCommand } from './commands/init.js';
import { registerNextCommand } from './commands/next.js';
import { registerPullCommand } from './commands/pull.js';
import { registerStatusCommand } from './commands/status.js';
import { registerActionsCommand } from './commands/actions/index.js';
import { addDeployCommand } from './commands/actions/deploy.js';
import { registerSecretsCommand } from './commands/secrets/index.js';
import { registerDepsCommand } from './commands/deps/index.js';
import { registerStripeCommand } from './commands/stripe/index.js';
import { USAGE_ERROR_EXIT_CODE } from './lib/exit-codes.js';
import { error } from './ui/output.js';
import { CLI_VERSION } from './version.js';
import { CLI_COMMAND } from './lib/command.js';

/** The `canup` program with every command registered, ready to parse. */
export function createProgram(): Command {
  const program = new Command();

  program
    .name(CLI_COMMAND)
    .description('Credits, payments, backend code and analytics for Canva apps')
    .version(CLI_VERSION)
    .option('--cwd <path>', 'Run as if the CLI was started in <path>')
    .addHelpText(
      'after',
      `
Examples:
  $ ${CLI_COMMAND} init                                      Link this folder to your Canva app
  $ ${CLI_COMMAND} actions new add-caption                   Create an action your app runs
  $ ${CLI_COMMAND} actions new resize --language typescript  Create one with code on CanUp
  $ ${CLI_COMMAND} actions test resize                       Run its code on your machine
  $ ${CLI_COMMAND} deploy                                    Deploy every changed action

Exit codes: 0 success, 1 the command failed, 2 the command was called the wrong way.`,
    )
    .hook('preAction', () => {
      const { cwd } = program.opts<{ cwd?: string }>();
      if (!cwd) return;
      const dir = resolve(cwd);
      if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
        error(`--cwd: no such directory: ${dir}`);
        process.exit(USAGE_ERROR_EXIT_CODE);
      }
      process.chdir(dir);
    });

  registerLoginCommand(program);
  registerLogoutCommand(program);
  registerWhoamiCommand(program);
  registerInitCommand(program);
  registerNextCommand(program);
  registerIconCommand(program);
  registerPullCommand(program);
  registerStatusCommand(program);
  addDeployCommand(program);
  registerActionsCommand(program);
  registerSecretsCommand(program);
  registerDepsCommand(program);
  registerStripeCommand(program);

  exitWithUsageCode(program, CLI_COMMAND);
  return program;
}

/**
 * Commander exits 1 on a command line it cannot parse. Give those their own
 * code on every command, and say where that command's help is; help and
 * version still exit 0. `path` is the command as typed, `npx @canup/cli actions`.
 */
function exitWithUsageCode(command: Command, path: string): void {
  command.showHelpAfterError(`Run \`${path} --help\` for help.`);
  command.exitOverride(({ exitCode }) => {
    process.exit(exitCode === 0 ? 0 : USAGE_ERROR_EXIT_CODE);
  });
  command.commands.forEach((sub) => {
    exitWithUsageCode(sub, `${path} ${sub.name()}`);
  });
}

/**
 * Parse `argv` and run the command. Commands report their own errors; anything
 * that still escapes one is printed as a single line, without a stack, and
 * exits 1.
 */
export async function runProgram(argv: readonly string[]): Promise<void> {
  try {
    await createProgram().parseAsync(argv);
  } catch (err) {
    error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
