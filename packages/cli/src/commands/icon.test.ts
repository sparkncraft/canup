import { expect, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { CanupError } from '@canup/contracts';
import { test as baseTest, client, output, project, spinner } from '#test/fixtures.js';
import { registerIconCommand } from './icon.js';

vi.mock('../config/require-project.js', () => ({
  requireClient: vi.fn(() => ({ ...project, client })),
}));
vi.mock('../ui/output.js', () => output);
vi.mock('../ui/spinner.js', () => spinner);

const PICTURE = Buffer.from('a picture');
const TOO_LARGE_BYTES = 4 * 1024 * 1024 + 1;

const test = baseTest.extend('dir', async ({}, { onCleanup }) => {
  const dir = mkdtempSync(join(tmpdir(), 'canup-icon-'));
  onCleanup(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
});

async function runIcon(...args: string[]): Promise<void> {
  const program = new Command();
  registerIconCommand(program);
  await program.parseAsync(['icon', ...args], { from: 'user' });
}

test('uploads the file and says the color taken from it', async ({ client, dir, output }) => {
  const file = join(dir, 'icon.png');
  await writeFile(file, PICTURE);

  await runIcon(file);

  expect(client.setAppIcon).toHaveBeenCalledExactlyOnceWith(project.config.appId, PICTURE);
  expect(output.label).toHaveBeenCalledWith('Color', '#0b7a75');
});

test('an icon with no color of its own says where to set one', async ({ client, dir, output }) => {
  const file = join(dir, 'icon.png');
  await writeFile(file, PICTURE);
  client.setAppIcon.mockResolvedValue({ iconUrl: 'https://canup.link/icons/a/b.png', color: null });

  await runIcon(file);

  expect(output.label).not.toHaveBeenCalled();
  expect(output.hint).toHaveBeenCalledWith(
    'The icon has no strong color of its own. Set one in the dashboard, under Config.',
  );
});

test('a file that is not there is a usage error, and nothing is sent', async ({
  client,
  dir,
  output,
  processMocks,
}) => {
  const file = join(dir, 'missing.png');

  await expect(runIcon(file)).rejects.toThrow();

  expect(output.error).toHaveBeenCalledExactlyOnceWith(`No such file: ${file}`);
  expect(processMocks.exit).toHaveBeenCalledWith(2);
  expect(client.setAppIcon).not.toHaveBeenCalled();
});

test('a file over the limit is refused before it is sent', async ({
  client,
  dir,
  output,
  processMocks,
}) => {
  const file = join(dir, 'huge.png');
  await writeFile(file, Buffer.alloc(TOO_LARGE_BYTES));
  processMocks.exit.mockImplementation(() => {
    throw new Error('exit');
  });

  await expect(runIcon(file)).rejects.toThrow('exit');

  expect(output.error).toHaveBeenCalledExactlyOnceWith('The icon can be at most 4 MB.');
  expect(client.setAppIcon).not.toHaveBeenCalled();
});

test('a picture the API refuses is explained in its own words', async ({
  client,
  dir,
  output,
  processMocks,
}) => {
  const file = join(dir, 'wide.png');
  await writeFile(file, PICTURE);
  const message = 'The icon must be square. This one is 300 × 200 pixels.';
  client.setAppIcon.mockRejectedValue(new CanupError('INVALID_ICON', message, 422));

  await runIcon(file);

  expect(output.error).toHaveBeenCalledExactlyOnceWith(message);
  expect(processMocks.exit).toHaveBeenCalledWith(1);
});
