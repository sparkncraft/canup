import { describe, vi } from 'vitest';
import { test as baseTest, expect } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const mockOutput = vi.hoisted(() => ({
  success: vi.fn(),
  error: vi.fn(),
  hint: vi.fn(),
  info: vi.fn(),
  label: vi.fn(),
  dim: vi.fn((msg: string) => msg),
  formatTable: vi.fn((_headers: string[], _rows: string[][]) => ''),
}));

vi.mock('../ui/output.js', () => mockOutput);

import {
  loadProjectConfig,
  saveProjectConfig,
  getActionsDir,
  CANUP_DIR,
  CONFIG_FILE,
  DEFAULT_ACTIONS_DIR,
  InvalidProjectConfigError,
  type ProjectConfig,
} from '../config/project-config.js';

let configCounter = 0;
function validConfig(overrides: Partial<ProjectConfig> = {}): ProjectConfig {
  return { appId: `AAFtest${++configCounter}`, ...overrides };
}

function writeCanupConfig(projectRoot: string, content: string): void {
  const canupDir = join(projectRoot, CANUP_DIR);
  mkdirSync(canupDir, { recursive: true });
  writeFileSync(join(canupDir, CONFIG_FILE), content);
}

const test = baseTest.extend('tmpRoot', async ({}, { onCleanup }) => {
  const dir = mkdtempSync(join(tmpdir(), 'canup-project-config-test-'));
  onCleanup(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
});

describe('loadProjectConfig', () => {
  test('returns config when canup/canup.json exists in cwd', ({ tmpRoot }) => {
    const config = validConfig();
    writeCanupConfig(tmpRoot, JSON.stringify(config));
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

    const result = loadProjectConfig();

    expect(result).not.toBeNull();
    expect(result!.config.appId).toBe(config.appId);
  });

  test('returns null when no config exists', ({ tmpRoot }) => {
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

    const result = loadProjectConfig();

    expect(result).toBeNull();
  });

  test('walks up directory tree to find config in parent', ({ tmpRoot }) => {
    const config = validConfig();
    writeCanupConfig(tmpRoot, JSON.stringify(config));

    const childDir = join(tmpRoot, 'deep', 'nested', 'dir');
    mkdirSync(childDir, { recursive: true });
    vi.spyOn(process, 'cwd').mockReturnValue(childDir);

    const result = loadProjectConfig();

    expect(result).not.toBeNull();
    expect(result!.config.appId).toBe(config.appId);
  });

  test('keeps a custom actions dir', ({ tmpRoot }) => {
    const config = validConfig({ actions: { dir: 'custom' } });
    writeCanupConfig(tmpRoot, JSON.stringify(config));
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

    expect(loadProjectConfig()?.config).toEqual(config);
  });

  test('a canup.json that is not JSON throws an error naming the file', ({ tmpRoot }) => {
    writeCanupConfig(tmpRoot, '{ not valid json !!!');
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

    const configPath = join(tmpRoot, CANUP_DIR, CONFIG_FILE);
    expect(() => loadProjectConfig()).toThrow(InvalidProjectConfigError);
    expect(() => loadProjectConfig()).toThrow(`${configPath} is not valid: `);
    expect(() => loadProjectConfig()).toThrow(/JSON/);
  });

  test.for([
    ['appId is missing', { actions: { dir: 'custom' } }, '"appId" must be a non-empty string'],
    ['appId is an empty string', { appId: '' }, '"appId" must be a non-empty string'],
    [
      'actions.dir is not a string',
      { appId: 'AAF1', actions: { dir: 1 } },
      '"actions.dir" must be a string',
    ],
    [
      'actions is not an object',
      { appId: 'AAF1', actions: 'custom' },
      '"actions.dir" must be a string',
    ],
    ['the file is not an object', ['AAF1'], 'expected a JSON object'],
  ] as const)(
    'a canup.json that fails validation names the reason (%s)',
    ([, content, reason], { tmpRoot }) => {
      writeCanupConfig(tmpRoot, JSON.stringify(content));
      vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

      const configPath = join(tmpRoot, CANUP_DIR, CONFIG_FILE);
      expect(() => loadProjectConfig()).toThrow(InvalidProjectConfigError);
      expect(() => loadProjectConfig()).toThrow(`${configPath} is not valid: ${reason}.`);
    },
  );

  test('accepts non-UUID appId strings (Canva App ID format)', ({ tmpRoot }) => {
    writeCanupConfig(tmpRoot, JSON.stringify({ appId: 'AAFtest12345' }));
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

    const result = loadProjectConfig();

    expect(result).not.toBeNull();
    expect(result!.config.appId).toBe('AAFtest12345');
  });

  // CanUp only ever writes canup/canup.json: a canup.json beside it is some
  // other file, and init can't act on it, so nothing is said about it.
  test('a canup.json outside canup/ is not a project and is not mentioned', ({ tmpRoot }) => {
    writeFileSync(join(tmpRoot, CONFIG_FILE), JSON.stringify(validConfig()));
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

    const result = loadProjectConfig();

    expect(result).toBeNull();
    expect(mockOutput.hint).not.toHaveBeenCalled();
  });

  test('sets projectRoot to the directory containing canup/, not the canup/ dir itself', ({
    tmpRoot,
  }) => {
    const config = validConfig();
    writeCanupConfig(tmpRoot, JSON.stringify(config));
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

    const result = loadProjectConfig();

    expect(result).not.toBeNull();
    expect(result!.projectRoot).toBe(tmpRoot);
  });

  test('sets canupDir to the full path of the canup/ directory', ({ tmpRoot }) => {
    const config = validConfig();
    writeCanupConfig(tmpRoot, JSON.stringify(config));
    vi.spyOn(process, 'cwd').mockReturnValue(tmpRoot);

    const result = loadProjectConfig();

    expect(result).not.toBeNull();
    expect(result!.canupDir).toBe(join(tmpRoot, CANUP_DIR));
  });
});

describe('saveProjectConfig', () => {
  test('creates canup/canup.json with formatted JSON + trailing newline', ({ tmpRoot }) => {
    const config = validConfig();

    saveProjectConfig(tmpRoot, config);

    const configPath = join(tmpRoot, CANUP_DIR, CONFIG_FILE);
    const raw = readFileSync(configPath, 'utf-8');
    expect(raw).toBe(JSON.stringify(config, null, 2) + '\n');
  });

  test('creates canup/ directory if it does not exist', ({ tmpRoot }) => {
    const config = validConfig();
    const canupDir = join(tmpRoot, CANUP_DIR);
    expect(existsSync(canupDir)).toBe(false);

    saveProjectConfig(tmpRoot, config);

    expect(existsSync(canupDir)).toBe(true);
  });

  test('overwrites existing config file', ({ tmpRoot }) => {
    const firstConfig = validConfig();
    const secondConfig = validConfig();

    saveProjectConfig(tmpRoot, firstConfig);
    saveProjectConfig(tmpRoot, secondConfig);

    const configPath = join(tmpRoot, CANUP_DIR, CONFIG_FILE);
    const raw = readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw);
    expect(parsed.appId).toBe(secondConfig.appId);
  });
});

describe('getActionsDir', () => {
  test('returns canupDir + "actions" when config has no actions override', () => {
    const canupDir = '/project/canup';
    const config = validConfig();

    const result = getActionsDir(canupDir, config);

    expect(result).toBe(join(canupDir, DEFAULT_ACTIONS_DIR));
  });

  test('returns canupDir + custom dir when config.actions.dir is set', () => {
    const canupDir = '/project/canup';
    const config = validConfig({ actions: { dir: 'my-actions' } });

    const result = getActionsDir(canupDir, config);

    expect(result).toBe(join(canupDir, 'my-actions'));
  });
});
