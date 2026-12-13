import type { Command } from 'commander';
import { loadCredentials } from '../auth/token-store.js';
import { CanupClient } from '../api-client.js';
import { formatDate } from '../lib/format.js';
import { reportApiError, UNAUTHENTICATED_HINTS } from '../ui/api-errors.js';
import { error, hint } from '../ui/output.js';

/**
 * Register the `whoami` command.
 *
 * Loads the stored credentials and calls GET /v1/me to display the current
 * user's identity.
 */
export function registerWhoamiCommand(program: Command): void {
  program
    .command('whoami')
    .description('Show the currently logged-in user')
    .action(async () => {
      const credentials = loadCredentials();

      if (!credentials) {
        error('Not logged in.');
        hint(UNAUTHENTICATED_HINTS.user);
        process.exit(1);
      }

      try {
        const client = new CanupClient({ token: credentials.userKey });
        const me = await client.getMe();

        console.log(`Name:         ${me.name ?? '(not set)'}`);
        console.log(`Email:        ${me.email}`);
        console.log(`Member since: ${formatDate(me.createdAt)}`);
      } catch (err) {
        if (reportApiError(err, 'user')) {
          process.exit(1);
        }

        const message = err instanceof Error ? err.message : String(err);
        error(`Failed to get user info: ${message}`);
        process.exit(1);
      }
    });
}
