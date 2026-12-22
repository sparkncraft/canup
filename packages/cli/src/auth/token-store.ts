import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  unlinkSync,
  existsSync,
  readdirSync,
} from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

export const CONFIG_HOME_DIR = '.canup';
const CREDENTIALS_FILE = 'credentials';
const KEYS_DIR = 'keys';
const DIR_PERMISSION = 0o700;
const FILE_PERMISSION = 0o600;

export interface UserCredentials {
  userKey: string;
  keyId: string;
  /** When this machine saved the key (ISO 8601); absent before it was written. */
  savedAt?: string;
}

/**
 * Path to the CanUp credentials directory (~/.canup/)
 */
function getCanupDir(): string {
  return join(homedir(), CONFIG_HOME_DIR);
}

/**
 * Path to the credentials file (~/.canup/credentials)
 */
function getCredentialsPath(): string {
  return join(getCanupDir(), CREDENTIALS_FILE);
}

/**
 * Save user-level credentials to ~/.canup/credentials.
 *
 * Creates the ~/.canup/ directory (mode 0o700) if it does not exist.
 * Writes the credentials file with mode 0o600 (owner read/write only).
 *
 * `userKey` is the secret bearer; `keyId` is its server-side identifier and
 * is used by `canup logout` to revoke the specific key without touching the
 * user's other CLI keys on other devices.
 */
export function saveCredentials(credentials: UserCredentials): void {
  const dir = getCanupDir();
  const filePath = getCredentialsPath();

  mkdirSync(dir, { recursive: true, mode: DIR_PERMISSION });

  const data = JSON.stringify(
    {
      userKey: credentials.userKey,
      keyId: credentials.keyId,
      savedAt: new Date().toISOString(),
    },
    null,
    2,
  );
  writeFileSync(filePath, data, { mode: FILE_PERMISSION });
}

/**
 * Load user-level credentials from ~/.canup/credentials.
 *
 * Returns `{ userKey, keyId, savedAt }`, or null if the file does not exist
 * or is missing the key or its id.
 */
export function loadCredentials(): UserCredentials | null {
  const filePath = getCredentialsPath();

  try {
    const raw = readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<UserCredentials>;
    if (!parsed.userKey || !parsed.keyId) return null;
    return { userKey: parsed.userKey, keyId: parsed.keyId, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

/**
 * Clear the stored credentials by deleting the credentials file.
 */
export function clearCredentials(): void {
  const filePath = getCredentialsPath();

  try {
    if (existsSync(filePath)) {
      unlinkSync(filePath);
    }
  } catch {
    // Silently ignore errors (file may not exist)
  }
}

// ──────────────────────────────────────────────
// API Key storage (per-app, in ~/.canup/keys/)
// ──────────────────────────────────────────────

/**
 * Path to the API keys directory (~/.canup/keys/)
 */
function getKeysDir(): string {
  return join(getCanupDir(), KEYS_DIR);
}

/** A project key stored on this machine. */
export interface StoredProjectKey {
  appId: string;
  apiKey: string;
  /** The key's server-side id, used to revoke it; absent in keys saved before it was stored. */
  keyId?: string;
}

/**
 * Save an API key for a specific app, with its server-side id so `canup
 * logout` can revoke it.
 *
 * Stores at ~/.canup/keys/{appId} with restrictive permissions.
 * The API key is never stored in canup.json -- only here.
 */
export function saveApiKey(appId: string, apiKey: string, keyId: string): void {
  const dir = getKeysDir();
  mkdirSync(dir, { recursive: true, mode: DIR_PERMISSION });

  const filePath = join(dir, appId);
  const data = JSON.stringify({ apiKey, keyId, savedAt: new Date().toISOString() }, null, 2);
  writeFileSync(filePath, data, { mode: FILE_PERMISSION });
}

function readProjectKey(appId: string): StoredProjectKey | null {
  try {
    const raw = readFileSync(join(getKeysDir(), appId), 'utf-8');
    const parsed = JSON.parse(raw) as { apiKey?: string; keyId?: string };
    if (!parsed.apiKey) return null;
    return { appId, apiKey: parsed.apiKey, ...(parsed.keyId && { keyId: parsed.keyId }) };
  } catch {
    return null;
  }
}

/**
 * Load the API key for a specific app.
 *
 * Returns the API key string, or null if not found.
 */
export function loadApiKey(appId: string): string | null {
  return readProjectKey(appId)?.apiKey ?? null;
}

/** The project key files on this machine: the keys read, and the apps whose file can't be read. */
export interface StoredProjectKeys {
  keys: StoredProjectKey[];
  unreadableAppIds: string[];
}

/** Every project key stored on this machine, and the app ids of key files that can't be read. */
export function loadProjectKeys(): StoredProjectKeys {
  const stored: StoredProjectKeys = { keys: [], unreadableAppIds: [] };
  const dir = getKeysDir();
  if (!existsSync(dir)) return stored;
  for (const appId of readdirSync(dir)) {
    const key = readProjectKey(appId);
    if (key) stored.keys.push(key);
    else stored.unreadableAppIds.push(appId);
  }
  return stored;
}

/**
 * Delete every project key stored on this machine.
 *
 * Returns the ids of the apps whose keys were removed; a key file that cannot
 * be read is deleted too but not returned. Returns [] when there is no keys
 * directory.
 */
export function clearApiKeys(): string[] {
  const dir = getKeysDir();
  if (!existsSync(dir)) return [];

  const removed: string[] = [];
  for (const appId of readdirSync(dir)) {
    if (loadApiKey(appId)) removed.push(appId);
    unlinkSync(join(dir, appId));
  }
  return removed;
}
