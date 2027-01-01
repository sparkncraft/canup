import { Option, type Command } from 'commander';
import { canAsk } from '../lib/terminal.js';
import { CLI_COMMAND } from '../lib/command.js';
import {
  backgroundLoginLink,
  runBackgroundLogin,
  SignInNeededError,
} from '../auth/background-login.js';
import { LoginStoppedError } from '../auth/oauth-server.js';
import { performLogin } from '../auth/perform-login.js';

/**
 * Register the `login` command.
 *
 * Drives the loopback OAuth flow against the platform's `/cli/login` route.
 * `performLogin` prints its own success message — this wrapper only handles
 * the failure surface. Without a terminal it gives a link that outlives the
 * command instead of waiting: see {@link SignInNeededError}.
 */
export function registerLoginCommand(program: Command): void {
  program
    .command('login')
    .description('Log in to CanUp in your browser')
    .addOption(new Option('--background').hideHelp())
    .action(async ({ background }: { background?: boolean }) => {
      if (background) return runBackgroundLogin();
      try {
        if (!canAsk()) {
          throw new SignInNeededError(
            await backgroundLoginLink(),
            `Once the page says you're signed in, check it with \`${CLI_COMMAND} whoami\`.`,
          );
        }
        await performLogin();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);

        if (err instanceof LoginStoppedError) {
          console.error(message);
        } else if (message.includes('timed out')) {
          console.error('Login timed out. Please try again.');
        } else {
          console.error(`Login failed: ${message}`);
        }

        process.exit(1);
      }
    });
}
