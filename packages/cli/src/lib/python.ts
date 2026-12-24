import { spawnSync } from 'node:child_process';

/** A command that starts Python 3, with the arguments that come before the script. */
export interface PythonCommand {
  command: string;
  args: string[];
}

/**
 * Where to look for Python 3 on Windows, in order: the `py` launcher that
 * python.org's installer adds, then `python`, then `python3`, which is often
 * Microsoft Store's stand-in that only says to install Python.
 */
const WINDOWS_PYTHONS: readonly PythonCommand[] = [
  { command: 'py', args: ['-3'] },
  { command: 'python', args: [] },
  { command: 'python3', args: [] },
];

/** Exits 0 only on Python 3: `python` may be an old Python 2. */
export const PYTHON_3_PROBE = 'import sys; sys.exit(sys.version_info[0] != 3)';

/** Longest one probe may take before that command counts as missing. */
const PROBE_TIMEOUT_MS = 10_000;

/**
 * The command that starts Python 3 here, or null when Windows has none.
 * Elsewhere `python3` is the name, and a missing one is reported when it fails
 * to start.
 */
export function detectPython(platform: NodeJS.Platform = process.platform): PythonCommand | null {
  if (platform !== 'win32') return { command: 'python3', args: [] };
  return (
    WINDOWS_PYTHONS.find(
      ({ command, args }) =>
        spawnSync(command, [...args, '-c', PYTHON_3_PROBE], {
          stdio: 'ignore',
          timeout: PROBE_TIMEOUT_MS,
        }).status === 0,
    ) ?? null
  );
}

const found = new Map<NodeJS.Platform, PythonCommand | null>();

/** {@link detectPython}, looked for once: a deploy asks for each Python action. */
export function findPython(platform: NodeJS.Platform = process.platform): PythonCommand | null {
  if (!found.has(platform)) found.set(platform, detectPython(platform));
  return found.get(platform) ?? null;
}
