import type { Command } from 'commander';
import { hostname } from 'node:os';
import { revokeStoredUserKey, USER_KEYS_PAGE } from '../auth/revoke.js';
import {
  clearApiKeys,
  clearCredentials,
  loadCredentials,
  type UserCredentials,
} from '../auth/token-store.js';
import { hint, success, warn } from '../ui/output.js';

/** `YYYY-MM-DD`, the date part of an ISO 8601 timestamp. */
const ISO_DATE_LENGTH = 10;

/**
 * The name CanUp gave this machine's key when the login was approved: the
 * host, and the approval day (UTC) for keys saved with a date.
 */
function cliKeyName({ savedAt }: UserCredentials): string {
  const name = `CanUp CLI on ${hostname()}`;
  return savedAt ? `${name} (${savedAt.slice(0, ISO_DATE_LENGTH)})` : name;
}

function logoutMessage(removedProjectKeys: number): string {
  if (removedProjectKeys === 0) return 'Logged out.';
  const apps = `${removedProjectKeys} app${removedProjectKeys === 1 ? '' : 's'}`;
  return `Logged out. Removed project keys for ${apps} from this machine; they stay valid until revoked in the dashboard (Config, API keys).`;
}

/**
 * Register the `logout` command.
 *
 * Revokes this machine's user key on the server (bounded, never blocking the
 * logout), then deletes the stored credentials and every project key. Logout
 * always succeeds locally; a revoke that failed is reported with the key's
 * name so the user can revoke it in the dashboard.
 */
export function registerLogoutCommand(program: Command): void {
  program
    .command('logout')
    .description("Log out: revoke this machine's key and remove the project keys stored on it")
    .action(async () => {
      const credentials = loadCredentials();
      const outcome = credentials ? await revokeStoredUserKey(credentials) : undefined;
      clearCredentials();
      const removed = clearApiKeys();

      success(logoutMessage(removed.length));
      if (credentials && outcome?.revoked === false) {
        warn(`Could not revoke this machine's key on the server: ${outcome.reason}.`);
        hint(`Revoke "${cliKeyName(credentials)}" in ${USER_KEYS_PAGE}.`);
      }
    });
}
