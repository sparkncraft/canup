import type { Command } from 'commander';
import { hostname } from 'node:os';
import { forgetBackgroundLogin } from '../auth/background-login.js';
import {
  revokeStoredProjectKey,
  revokeStoredUserKey,
  PROJECT_KEYS_PAGE,
  USER_KEYS_PAGE,
} from '../auth/revoke.js';
import {
  clearApiKeys,
  clearCredentials,
  loadCredentials,
  loadProjectKeys,
  type UserCredentials,
} from '../auth/token-store.js';
import { plural } from '../lib/format.js';
import { hint, success, warn } from '../ui/output.js';
import { createSpinner } from '../ui/spinner.js';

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

const REVOKING_MESSAGE = 'Revoking the keys stored on this machine...';

function logoutMessage(projectKeys: number, revokedProjectKeys: number): string {
  if (projectKeys === 0) return 'Logged out.';
  const apps = plural(projectKeys, 'app');
  if (revokedProjectKeys === projectKeys) {
    return `Logged out. Revoked the app keys for ${apps} and removed them from this machine.`;
  }
  return `Logged out. Removed the app keys for ${apps} from this machine.`;
}

/**
 * Register the `logout` command.
 *
 * Revokes this machine's user key and every project key stored on it on the
 * server (bounded, never blocking the logout), then deletes them all locally,
 * with any sign-in still waiting in the browser.
 * Logout always succeeds locally; a key that could not be revoked, or whose
 * file could not be read, is named with where to revoke it in the dashboard.
 */
export function registerLogoutCommand(program: Command): void {
  program
    .command('logout')
    .description('Log out: revoke the keys stored on this machine and remove them')
    .action(async () => {
      const credentials = loadCredentials();
      const { keys: projectKeys, unreadableAppIds } = loadProjectKeys();
      const spin =
        credentials || projectKeys.length > 0 ? createSpinner(REVOKING_MESSAGE) : undefined;
      const [userOutcome, projectOutcomes] = await Promise.all([
        credentials ? revokeStoredUserKey(credentials) : undefined,
        Promise.all(projectKeys.map(revokeStoredProjectKey)),
      ]);
      forgetBackgroundLogin();
      clearCredentials();
      clearApiKeys();

      const revoked = projectOutcomes.filter((outcome) => outcome.revoked).length;
      const message = logoutMessage(projectKeys.length + unreadableAppIds.length, revoked);
      if (spin) spin.succeed(message);
      else success(message);
      if (credentials && userOutcome?.revoked === false) {
        warn(`Could not revoke this machine's key on the server: ${userOutcome.reason}.`);
        hint(`Revoke "${cliKeyName(credentials)}" in ${USER_KEYS_PAGE}.`);
      }
      projectOutcomes.forEach((outcome, index) => {
        if (outcome.revoked) return;
        warn(`Could not revoke the key for app ${projectKeys[index].appId}: ${outcome.reason}.`);
        hint(`Revoke it in the dashboard under ${PROJECT_KEYS_PAGE}.`);
      });
      for (const appId of unreadableAppIds) {
        warn(`Could not read the key stored for app ${appId}, so it was not revoked.`);
        hint(`Revoke it in the dashboard under ${PROJECT_KEYS_PAGE}.`);
      }
    });
}
