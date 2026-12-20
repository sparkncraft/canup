import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The sync record, canup/sync.json: for each action, the hash of the code
 * CanUp held when this project last pulled or deployed it. Committed with the
 * rest of canup/, so teammates share it. Comparing it with CanUp's current
 * hash tells an edit made in the dashboard apart from a local one.
 */

export const SYNC_FILE = 'sync.json';

export interface SyncRecord {
  actions: Record<string, { hash: string }>;
}

/** The hash CanUp keeps for an action's code: SHA-256 of the file's text, in hex. */
export function contentHash(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}

function syncFilePath(canupDir: string): string {
  return join(canupDir, SYNC_FILE);
}

/**
 * Read canup/sync.json. A project without one has an empty record. A file
 * that is not valid throws, naming the fix, rather than being read as empty:
 * an empty record would let a deploy overwrite a dashboard edit.
 */
export function readSyncRecord(canupDir: string): SyncRecord {
  const path = syncFilePath(canupDir);
  if (!existsSync(path)) return { actions: {} };

  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8')) as { actions?: unknown };
    const { actions } = parsed;
    if (typeof actions !== 'object' || actions === null || Array.isArray(actions)) {
      throw new Error('"actions" must be an object');
    }
    for (const [slug, entry] of Object.entries(actions)) {
      if (typeof (entry as { hash?: unknown } | null)?.hash !== 'string') {
        throw new Error(`"actions.${slug}" must have a "hash" string`);
      }
    }
    return { actions: actions as SyncRecord['actions'] };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(
      `${path} is not valid: ${reason}. Fix it, or delete it to deploy without checking for dashboard edits.`,
      { cause: err },
    );
  }
}

/** The hash recorded for an action, or undefined when this project has none. */
export function recordedHash(record: SyncRecord, slug: string): string | undefined {
  return record.actions[slug]?.hash;
}

function writeSyncRecord(canupDir: string, record: SyncRecord): void {
  const sorted = Object.fromEntries(
    Object.entries(record.actions).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(syncFilePath(canupDir), JSON.stringify({ actions: sorted }, null, 2) + '\n');
}

/** Record that CanUp now holds `hash` for the action, after a pull or a deploy. */
export function recordSynced(canupDir: string, slug: string, hash: string): void {
  const record = readSyncRecord(canupDir);
  if (recordedHash(record, slug) === hash) return;
  record.actions[slug] = { hash };
  writeSyncRecord(canupDir, record);
}

/** Drop an action from the record, once it is gone from CanUp or replaced by a new one. */
export function forgetSynced(canupDir: string, slug: string): void {
  const { actions } = readSyncRecord(canupDir);
  if (!(slug in actions)) return;
  writeSyncRecord(canupDir, {
    actions: Object.fromEntries(Object.entries(actions).filter(([name]) => name !== slug)),
  });
}

/**
 * How a local action file stands against CanUp:
 * - `unchanged`: CanUp already holds this code.
 * - `ahead`: only the local file changed since the last pull or deploy, or
 *   there is no record to tell, or the action is new; deploying is safe.
 * - `changed_remotely`: CanUp's code changed since the last pull or deploy,
 *   and differs from the local file.
 * - `deleted_remotely`: the action was pulled or deployed before and is gone
 *   from CanUp.
 * - `track_only_remotely`: the action had code when it was last pulled or
 *   deployed, and was made track only in the dashboard since.
 */
export type SyncState =
  | 'unchanged'
  | 'ahead'
  | 'changed_remotely'
  | 'deleted_remotely'
  | 'track_only_remotely';

/**
 * Compare a local file's hash with CanUp's and the recorded one. `remoteHash`
 * is undefined when CanUp has no such action, and null when it has one
 * without code (track only).
 */
export function compareWithRemote(
  localHash: string,
  remoteHash: string | null | undefined,
  recorded: string | undefined,
): SyncState {
  if (remoteHash === undefined) return recorded === undefined ? 'ahead' : 'deleted_remotely';
  if (remoteHash === null) return recorded === undefined ? 'ahead' : 'track_only_remotely';
  if (remoteHash === localHash) return 'unchanged';
  if (recorded === undefined || recorded === remoteHash) return 'ahead';
  return 'changed_remotely';
}
