import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { expect, test as baseTest, vi } from 'vitest';
import { listCanvaApps } from './canva-cli.js';

/** What a run of Canva's CLI prints, and the code it exits with. */
interface Run {
  stdout: string;
  code?: number;
  /** Never ends, and ignores being told to stop. */
  hangs?: boolean;
}

/** Longer than Canva's CLI is waited for, short enough not to outlive the tests by much. */
const HANG_MS = 15_000;

const FROM_LATEST = '@canva/cli@latest';
const FROM_ANY = '@canva/cli';

const answer = (items: object[]) => JSON.stringify({ ok: true, data: { items } });

/**
 * Stand in for `npx` on the PATH: `runs` says what it prints for each way of
 * naming Canva's CLI, and one left out is not on the machine. Any other
 * command line fails, one that could install something above all.
 */
const test = baseTest.extend<{ npx: (runs: Record<string, Run>) => void }>({
  npx: async ({}, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'canup-npx-'));
    await use((runs) => {
      const file = join(dir, 'npx');
      writeFileSync(
        file,
        `#!/usr/bin/env node
const [no, offline, name, ...args] = process.argv.slice(2);
const run = ${JSON.stringify(runs)}[name];
const expected = no === '--no' && offline === '--offline' && args.join(' ') === 'api get /v1/apps';
if (!run || !expected || process.env.npm_config_package) process.exit(1);
process.stdout.write(run.stdout);
if (run.hangs) {
  process.on('SIGTERM', () => {});
  setTimeout(() => {}, ${HANG_MS});
}
process.exitCode = run.code ?? 0;
`,
      );
      chmodSync(file, 0o755);
      vi.stubEnv('PATH', `${dir}${delimiter}${process.env.PATH}`);
    });
    rmSync(dir, { recursive: true, force: true });
  },
});

test('reads the ID and name of every app', async ({ npx }) => {
  npx({
    [FROM_ANY]: {
      stdout: answer([
        { id: 'AAFpet', name: ' Pet Portrait Lab ', status: 'development' },
        { id: 'AAFnameless', name: '' },
      ]),
    },
  });

  expect(await listCanvaApps()).toEqual([{ id: 'AAFpet', name: 'Pet Portrait Lab' }]);
});

test('works when canup itself was started by npx with a package named', async ({ npx }) => {
  npx({ [FROM_ANY]: { stdout: answer([{ id: 'AAFpet', name: 'Pet Portrait Lab' }]) } });
  vi.stubEnv('npm_config_package', '@canup/cli');

  expect(await listCanvaApps()).toEqual([{ id: 'AAFpet', name: 'Pet Portrait Lab' }]);
});

test('an old CLI does not hide a newer one on the same machine', async ({ npx }) => {
  npx({
    [FROM_ANY]: { stdout: 'canva welcome' },
    [FROM_LATEST]: { stdout: answer([{ id: 'AAFpet', name: 'Pet Portrait Lab' }]) },
  });

  expect(await listCanvaApps()).toEqual([{ id: 'AAFpet', name: 'Pet Portrait Lab' }]);
});

test.for<[string, Record<string, Run>]>([
  ["Canva's CLI is not on the machine", {}],
  [
    'nobody is logged in',
    { [FROM_ANY]: { stdout: JSON.stringify({ ok: false, error: { code: 'NO_TOKEN' } }), code: 1 } },
  ],
  ['the answer has another shape', { [FROM_ANY]: { stdout: '{"ok":true,"data":[]}' } }],
])('cannot tell when %s', async ([, runs], { npx }) => {
  npx(runs);

  expect(await listCanvaApps()).toBeNull();
});

test('gives up on a run that never ends', async ({ npx }) => {
  npx({ [FROM_ANY]: { stdout: '', hangs: true } });
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });

  const apps = listCanvaApps();
  await vi.runAllTimersAsync();

  expect(await apps).toBeNull();
  vi.useRealTimers();
});
