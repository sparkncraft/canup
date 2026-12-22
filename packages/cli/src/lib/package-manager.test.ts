import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test as baseTest, vi } from 'vitest';
import { addCommand, installCommand, packageManagerOf, runInstall } from './package-manager.js';

/** An empty project directory, removed after the test. */
const test = baseTest.extend('projectDir', async ({}, { onCleanup }) => {
  const dir = mkdtempSync(join(tmpdir(), 'canup-pm-'));
  onCleanup(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
});

describe('packageManagerOf', () => {
  test.for([
    ['package-lock.json', 'npm'],
    ['pnpm-lock.yaml', 'pnpm'],
    ['yarn.lock', 'yarn'],
    ['bun.lock', 'bun'],
    ['bun.lockb', 'bun'],
  ] as const)('%s names %s', ([lockfile, manager], { projectDir }) => {
    writeFileSync(join(projectDir, lockfile), '');

    expect(packageManagerOf(projectDir)).toBe(manager);
  });

  test("the lockfile wins over package.json's packageManager field", ({ projectDir }) => {
    writeFileSync(
      join(projectDir, 'package.json'),
      JSON.stringify({ packageManager: 'yarn@4.5.0' }),
    );
    writeFileSync(join(projectDir, 'package-lock.json'), '');

    expect(packageManagerOf(projectDir)).toBe('npm');
  });

  test('in a workspace member, the lockfile in the folder above names it', ({ projectDir }) => {
    writeFileSync(join(projectDir, 'pnpm-lock.yaml'), '');
    const member = join(projectDir, 'apps', 'canva-app');
    mkdirSync(member, { recursive: true });
    writeFileSync(join(member, 'package.json'), JSON.stringify({ name: 'canva-app' }));

    expect(packageManagerOf(member)).toBe('pnpm');
  });

  test("a lockfile above the repository's root folder is not the project's", ({ projectDir }) => {
    writeFileSync(join(projectDir, 'yarn.lock'), '');
    const repo = join(projectDir, 'my-canva-app');
    mkdirSync(join(repo, '.git'), { recursive: true });

    expect(packageManagerOf(repo)).toBe('npm');
  });

  test('without a lockfile, the packageManager field names it', ({ projectDir }) => {
    writeFileSync(
      join(projectDir, 'package.json'),
      JSON.stringify({ packageManager: 'pnpm@9.12.0' }),
    );

    expect(packageManagerOf(projectDir)).toBe('pnpm');
  });

  test.for([
    ['no package.json', null],
    ['no packageManager field', JSON.stringify({ name: 'my-app' })],
    ['a package manager CanUp does not know', JSON.stringify({ packageManager: 'deno@2.0.0' })],
    ['a package.json that is not JSON', '{ name: '],
  ] as const)('with %s, it is npm', ([, manifest], { projectDir }) => {
    if (manifest !== null) writeFileSync(join(projectDir, 'package.json'), manifest);

    expect(packageManagerOf(projectDir)).toBe('npm');
  });
});

describe('addCommand', () => {
  test.for([
    ['npm', 'npm install @canup/ui'],
    ['pnpm', 'pnpm add @canup/ui'],
    ['yarn', 'yarn add @canup/ui'],
    ['bun', 'bun add @canup/ui'],
  ] as const)('%s adds a package with `%s`', ([manager, command]) => {
    expect(addCommand(manager, '@canup/ui')).toBe(command);
  });

  test('a range is quoted, so no shell reads its ^', () => {
    expect(addCommand('npm', '@canup/ui', '^0.3.0')).toBe('npm install "@canup/ui@^0.3.0"');
  });
});

describe('installCommand', () => {
  test.for([
    ['npm', 'npm install'],
    ['pnpm', 'pnpm install'],
    ['yarn', 'yarn install'],
    ['bun', 'bun install'],
  ] as const)('%s installs what package.json lists with `%s`', ([manager, command]) => {
    expect(installCommand(manager)).toBe(command);
  });
});

describe('runInstall', () => {
  test('a command that succeeds is done', async ({ projectDir }) => {
    await expect(runInstall(`node -e "process.exit(0)"`, projectDir)).resolves.toEqual({
      ok: true,
    });
  });

  test('runs in the project directory', async ({ projectDir }) => {
    const marker = 'ran-here';

    await runInstall(`node -e "require('node:fs').writeFileSync('${marker}', '')"`, projectDir);

    expect(() => rmSync(join(projectDir, marker))).not.toThrow();
  });

  test('a command that fails gives the last lines it printed', async ({ projectDir }) => {
    const lines = Array.from({ length: 12 }, (_, index) => `line ${index + 1}`);

    const result = await runInstall(
      `node -e "console.error(${JSON.stringify(lines.join('\n')).replaceAll('"', '\\"')}); process.exit(1)"`,
      projectDir,
    );

    expect(result).toEqual({ ok: false, output: lines.slice(-8).join('\n') });
  });

  test('a failure printed on both streams keeps the last lines of each', async ({ projectDir }) => {
    const result = await runInstall(
      `node -e "console.log('progress 1\\nprogress 2'); console.error('ERR_PNPM_FETCH_404'); process.exit(1)"`,
      projectDir,
    );

    expect(result).toEqual({ ok: false, output: 'progress 1\nprogress 2\nERR_PNPM_FETCH_404' });
  });

  test('leaves out what the npx that started the CLI left in the environment', async ({
    projectDir,
  }) => {
    vi.stubEnv('npm_config_package', '@canup/cli');

    const result = await runInstall(
      `node -e "process.exit(process.env.npm_config_package ? 1 : 0)"`,
      projectDir,
    );

    expect(result).toEqual({ ok: true });
  });
});
