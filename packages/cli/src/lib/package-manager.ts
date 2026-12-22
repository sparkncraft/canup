import { exec } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { envForChildNpm } from './child-env.js';

/**
 * The package managers a project may use: the lockfiles that name each, how it
 * adds a package, and how it installs what package.json lists.
 */
const PACKAGE_MANAGERS = {
  pnpm: { lockfiles: ['pnpm-lock.yaml'], add: 'pnpm add', install: 'pnpm install' },
  yarn: { lockfiles: ['yarn.lock'], add: 'yarn add', install: 'yarn install' },
  bun: { lockfiles: ['bun.lock', 'bun.lockb'], add: 'bun add', install: 'bun install' },
  npm: { lockfiles: ['package-lock.json'], add: 'npm install', install: 'npm install' },
} as const;

export type PackageManager = keyof typeof PACKAGE_MANAGERS;

/** The longest an install may take before it is stopped and reported as failed. */
const INSTALL_TIMEOUT_MS = 5 * 60_000;

/** Room for everything an install prints; past it the install would be stopped. */
const INSTALL_OUTPUT_MAX_BYTES = 64 * 1024 * 1024;

/** How much of each output stream a failed install shows: its last lines, where the reason usually is. */
const FAILURE_OUTPUT_LINES = 8;

const isPackageManager = (name: string): name is PackageManager => name in PACKAGE_MANAGERS;

/** The package manager package.json's `packageManager` field in `dir` names, if CanUp knows it. */
function declaredPackageManager(dir: string): PackageManager | null {
  try {
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')) as {
      packageManager?: unknown;
    };
    const name = typeof pkg.packageManager === 'string' ? pkg.packageManager.split('@')[0] : '';
    return isPackageManager(name) ? name : null;
  } catch {
    // No package.json, or one that isn't JSON.
    return null;
  }
}

/**
 * The package manager of the project in `projectDir`: the one a lockfile or
 * package.json's `packageManager` field names, in this folder or the nearest
 * one above it, as in a workspace, up to the repository's root; else npm.
 */
export function packageManagerOf(projectDir: string): PackageManager {
  for (let dir = projectDir; ; dir = dirname(dir)) {
    for (const [name, { lockfiles }] of Object.entries(PACKAGE_MANAGERS)) {
      if (lockfiles.some((file) => existsSync(join(dir, file)))) return name as PackageManager;
    }
    const declared = declaredPackageManager(dir);
    if (declared) return declared;
    if (existsSync(join(dir, '.git')) || dirname(dir) === dir) return 'npm';
  }
}

/**
 * The command that adds `name` to a project with `manager`. With a `range`
 * the package is quoted, so that no shell reads the `^` in it.
 */
export function addCommand(manager: PackageManager, name: string, range?: string): string {
  const spec = range ? `"${name}@${range}"` : name;
  return `${PACKAGE_MANAGERS[manager].add} ${spec}`;
}

/** The command that installs what a project's package.json lists, with `manager`. */
export function installCommand(manager: PackageManager): string {
  return PACKAGE_MANAGERS[manager].install;
}

/** How an install ended: done, or failed with why. */
export type InstallResult = { ok: true } | { ok: false; output: string };

/** The last lines of `text`. */
const lastLines = (text: string) => text.trim().split('\n').slice(-FAILURE_OUTPUT_LINES).join('\n');

/**
 * Run an install `command` in `projectDir`. It never waits for an answer, and
 * is stopped after {@link INSTALL_TIMEOUT_MS}.
 */
export function runInstall(command: string, projectDir: string): Promise<InstallResult> {
  return new Promise((resolve) => {
    const child = exec(
      command,
      {
        cwd: projectDir,
        env: envForChildNpm(),
        timeout: INSTALL_TIMEOUT_MS,
        maxBuffer: INSTALL_OUTPUT_MAX_BYTES,
      },
      (err, stdout, stderr) => {
        if (!err) {
          resolve({ ok: true });
          return;
        }
        // Package managers print the reason on either stream, so each keeps its own last lines.
        const printed = [stdout, stderr].filter((text) => text.trim()).map(lastLines);
        if (err.killed) {
          printed.push(`Stopped after ${INSTALL_TIMEOUT_MS / 60_000} minutes without finishing.`);
        }
        resolve({ ok: false, output: printed.join('\n') || err.message });
      },
    );
    child.stdin?.end();
  });
}
