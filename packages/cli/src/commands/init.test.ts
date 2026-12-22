import { describe, expect, vi, type Mock } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { CanupError } from '@canup/contracts';
import {
  test as baseTest,
  output,
  client,
  spinner,
  tokenStore,
  projectConfig,
  type MockSpinner,
} from '#test/fixtures.js';
import { createPromptExitError, mockIsTTY } from '#test/mocks/cli.js';
import { REPO_ROOT } from '#test/workspace.js';
import { CanupClient } from '../api-client.js';
import { LoginCancelledError } from '../auth/oauth-server.js';
import { CLI_VERSION } from '../version.js';

const NO_APP_ID_MESSAGE =
  'No Canva App ID found. Pass --app-id or set CANVA_APP_ID in .env when not running in a terminal.';
const CTRL_C_EXIT_CODE = 130;
const EXAMPLE_ENV_TEMPLATE = join(REPO_ROOT, 'examples/canva-app/.env.template');
const READS_ONLY_THE_PROJECT_MANIFEST =
  "init reads only the project's package.json: a path relative to its own files lands outside the package once built";

/** The question init asks in a terminal before it registers a new app. */
const REGISTER_QUESTION = /^Register \S+ as ".+" in .+'s CanUp account\?$/;

const isRegisterQuestion = ({ message }: { message: string }) => REGISTER_QUESTION.test(message);

/**
 * Answer the question about the CanUp note for coding agents; the
 * registration question is answered yes.
 */
function answerAgentsQuestion(answer: boolean | Error): void {
  mockConfirm.mockImplementation(async (question: { message: string }) => {
    if (isRegisterQuestion(question)) return true;
    if (answer instanceof Error) throw answer;
    return answer;
  });
}

/** The yes/no questions init asked other than the registration one. */
function agentsQuestions(): unknown[][] {
  return mockConfirm.mock.calls.filter(([question]) => !isRegisterQuestion(question));
}

/**
 * Every test starts from the client's default answers, as init calls more of
 * them than each test names, and with yes to registering a new app.
 */
const test = baseTest.extend('defaults', { auto: true }, ({ client }) => {
  answerAgentsQuestion(false);
  mockRunInstall.mockResolvedValue({ ok: true });
  return client;
});

const LINKED_PROJECT = {
  config: { appId: 'existing-app-id' },
  projectRoot: '/fake/project',
  canupDir: '/fake/project/canup',
};

// Local mocks referenced in vi.mock() factories -- must be hoisted
const {
  mockPerformLogin,
  mockSaveProjectConfig,
  mockMkdirSync,
  mockExistsSync,
  mockReadFileSync,
  mockWriteFileSync,
  mockSelect,
  mockInput,
  mockConfirm,
  mockListCanvaApps,
  mockRunInstall,
} = vi.hoisted(() => ({
  mockPerformLogin: vi.fn(),
  mockSaveProjectConfig: vi.fn(),
  mockMkdirSync: vi.fn(),
  mockExistsSync: vi.fn().mockReturnValue(false),
  mockReadFileSync: vi.fn(),
  mockWriteFileSync: vi.fn(),
  mockSelect: vi.fn(),
  mockInput: vi.fn(),
  mockConfirm: vi.fn(),
  mockListCanvaApps: vi.fn(
    (): Promise<{ id: string; name: string }[] | null> => Promise.resolve(null),
  ),
  mockRunInstall: vi.fn(),
}));

vi.mock('../auth/token-store.js', () => tokenStore);

vi.mock('../auth/perform-login.js', () => ({
  performLogin: mockPerformLogin,
}));

vi.mock('../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../config/project-config.js', async (importOriginal) => ({
  ...projectConfig,
  InvalidProjectConfigError: (await importOriginal<typeof import('../config/project-config.js')>())
    .InvalidProjectConfigError,
  saveProjectConfig: mockSaveProjectConfig,
}));

vi.mock('../lib/canva-cli.js', () => ({
  listCanvaApps: mockListCanvaApps,
}));

vi.mock('../lib/package-manager.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/package-manager.js')>()),
  runInstall: mockRunInstall,
}));

vi.mock('../ui/output.js', () => output);
vi.mock('../ui/spinner.js', () => spinner);

vi.mock('@inquirer/prompts', () => ({
  select: mockSelect,
  input: mockInput,
  confirm: mockConfirm,
  Separator: class Separator {
    isSeparator = true;
  },
}));

vi.mock('node:fs', async () => {
  const actual = await vi.importActual<typeof import('node:fs')>('node:fs');
  return {
    ...actual,
    mkdirSync: mockMkdirSync,
    existsSync: mockExistsSync,
    readFileSync: mockReadFileSync,
    writeFileSync: mockWriteFileSync,
  };
});

async function runInit(args: string[]): Promise<void> {
  const { Command } = await import('commander');
  const { registerInitCommand } = await import('../commands/init.js');

  const program = new Command();
  registerInitCommand(program);

  await program.parseAsync(['init', ...args], { from: 'user' });
}

/**
 * A real, empty project directory as the working directory, with the file
 * system calls `init` makes going to disk instead of the mocks.
 */
const testInProjectDir = test.extend('projectDir', async ({}, { onCleanup }) => {
  const dir = mkdtempSync(join(tmpdir(), 'canup-init-'));
  const cwd = vi.spyOn(process, 'cwd').mockReturnValue(dir);
  onCleanup(() => {
    cwd.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  });

  const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
  mockExistsSync.mockImplementation(fs.existsSync);
  mockReadFileSync.mockImplementation(fs.readFileSync);
  mockWriteFileSync.mockImplementation(fs.writeFileSync);

  return dir;
});

describe('init command', () => {
  test('initializes project with --app-id flag (fresh init happy path)', async ({
    output,
    processMocks,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({
      id: 'AAFtest',
      name: 'My App',
    });
    client.createApiKey.mockResolvedValue({
      id: 'apikey_full',
      key: 'cnup_full_key_123',
      prefix: 'cnup_full',
    });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(client.registerApp).toHaveBeenCalledWith('AAFtest', 'Test App');
    expect(client.createApiKey).toHaveBeenCalledWith('AAFtest', 'canup-cli');
    expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
      'AAFtest',
      'cnup_full_key_123',
      'apikey_full',
    );
    expect(mockMkdirSync).toHaveBeenCalledWith(expect.stringContaining('canup/actions'), {
      recursive: true,
    });
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'AAFtest' });
    expect(output.success).toHaveBeenCalledWith('Project initialized');
    expect(output.label).toHaveBeenCalledWith('App ID', 'AAFtest');
  });

  describe('in an already linked project', () => {
    test('keeps an accepted project key and reports the project as initialized', async ({
      output,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue('cnup_project_key');

      await runInit([]);

      expect(vi.mocked(CanupClient)).toHaveBeenCalledWith({ token: 'cnup_project_key' });
      expect(client.getAppInfo).toHaveBeenCalledWith('existing-app-id');
      expect(output.info).toHaveBeenCalledWith('Project already initialized.');
      expect(output.label).toHaveBeenCalledWith('App ID', 'existing-app-id');
      expect(output.label).toHaveBeenCalledWith('Config', '/fake/project/canup/canup.json');
      expect(client.createApiKey).not.toHaveBeenCalled();
      expect(tokenStore.saveApiKey).not.toHaveBeenCalled();
    });

    test('creates a key when this machine has none', async ({ output, processMocks }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
      client.createApiKey.mockResolvedValue({
        id: 'apikey_new',
        key: 'cnup_new_key',
        prefix: 'cnup_new',
      });

      await runInit([]);

      expect(client.getAppInfo).not.toHaveBeenCalled();
      expect(vi.mocked(CanupClient)).toHaveBeenCalledWith({ token: 'cnup_user' });
      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', 'canup-cli');
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
        'existing-app-id',
        'cnup_new_key',
        'apikey_new',
      );
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this project.');
      expect(output.label).toHaveBeenCalledWith('API Key', 'cnup_new... (saved in ~/.canup)');
      expect(client.registerApp).not.toHaveBeenCalled();
      expect(mockSaveProjectConfig).not.toHaveBeenCalled();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('replaces a key the API rejects', async ({ output, processMocks }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue('cnup_revoked_key');
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
      client.getAppInfo.mockRejectedValue(new CanupError('UNAUTHENTICATED', 'Unauthorized', 401));
      client.createApiKey.mockResolvedValue({
        id: 'apikey_new',
        key: 'cnup_new_key',
        prefix: 'cnup_new',
      });

      await runInit([]);

      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', 'canup-cli');
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
        'existing-app-id',
        'cnup_new_key',
        'apikey_new',
      );
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this project.');
      expect(output.info).not.toHaveBeenCalledWith('Project already initialized.');
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('logs in first when a key is needed and there is no login', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue(null);
      mockPerformLogin.mockResolvedValue({ userKey: 'cnup_fresh', keyId: 'apikey_fresh' });
      client.createApiKey.mockResolvedValue({
        id: 'apikey_new',
        key: 'cnup_new_key',
        prefix: 'cnup_new',
      });

      await runInit([]);

      expect(output.info).toHaveBeenCalledWith('Not logged in. Starting login...');
      expect(mockPerformLogin).toHaveBeenCalledTimes(1);
      expect(vi.mocked(CanupClient)).toHaveBeenCalledWith({ token: 'cnup_fresh' });
      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', 'canup-cli');
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
        'existing-app-id',
        'cnup_new_key',
        'apikey_new',
      );
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this project.');
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('creates nothing when the login fails', async ({ output, processMocks }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue(null);
      mockPerformLogin.mockRejectedValue(new Error('Login timed out'));

      await runInit([]);

      expect(output.error).toHaveBeenCalledWith('Init failed: Login timed out');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(client.createApiKey).not.toHaveBeenCalled();
      expect(tokenStore.saveApiKey).not.toHaveBeenCalled();
    });

    test('prints exactly "Login cancelled." when the login is cancelled', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue(null);
      mockPerformLogin.mockRejectedValue(new LoginCancelledError());

      await runInit([]);

      expect(output.error).toHaveBeenNthCalledWith(1, 'Login cancelled.');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(client.createApiKey).not.toHaveBeenCalled();
    });

    test.for([
      {
        name: 'a network error',
        err: new CanupError('TRANSPORT_ERROR', 'fetch failed'),
        expectedError: 'Init failed: fetch failed',
      },
      {
        name: 'a 5xx',
        err: new CanupError('INTERNAL_ERROR', 'Server error', 500),
        expectedError: 'Init failed: Server error',
      },
      {
        name: 'a 404',
        err: new CanupError('APP_NOT_FOUND', 'App not found', 404),
        expectedError: 'Init failed: App not found',
      },
      {
        name: 'rate limiting',
        err: new CanupError('RATE_LIMITED', 'Too many requests. Try again in 30 s.', 429),
        expectedError: 'Too many requests.',
      },
    ])(
      'does not create a key when the check fails with $name',
      async ({ err, expectedError }, { output, processMocks }) => {
        projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
        tokenStore.loadApiKey.mockReturnValue('cnup_project_key');
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
        client.getAppInfo.mockRejectedValue(err);

        await runInit([]);

        expect(output.error).toHaveBeenCalledWith(expectedError);
        expect(processMocks.exit).toHaveBeenCalledWith(1);
        expect(client.createApiKey).not.toHaveBeenCalled();
        expect(tokenStore.saveApiKey).not.toHaveBeenCalled();
      },
    );

    test('registers the linked app when CanUp does not know it, then creates the key', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
      client.createApiKey
        .mockRejectedValueOnce(
          new CanupError('APP_NOT_FOUND', "App 'existing-app-id' not found", 404),
        )
        .mockResolvedValueOnce({ id: 'apikey_new', key: 'cnup_new_key', prefix: 'cnup_new' });

      await runInit(['--name', 'Linked App']);

      expect(client.registerApp).toHaveBeenCalledExactlyOnceWith('existing-app-id', 'Linked App');
      expect(client.createApiKey).toHaveBeenCalledTimes(2);
      expect(client.createApiKey).toHaveBeenLastCalledWith('existing-app-id', 'canup-cli');
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
        'existing-app-id',
        'cnup_new_key',
        'apikey_new',
      );
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this project.');
      expect(mockSaveProjectConfig).not.toHaveBeenCalled();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('registers the linked app only once', async ({ output, processMocks }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
      client.createApiKey.mockRejectedValue(
        new CanupError('APP_NOT_FOUND', "App 'existing-app-id' not found", 404),
      );

      await runInit(['--name', 'Linked App']);

      expect(client.registerApp).toHaveBeenCalledTimes(1);
      expect(output.error).toHaveBeenCalledWith("Init failed: App 'existing-app-id' not found");
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(tokenStore.saveApiKey).not.toHaveBeenCalled();
    });

    test('refuses an --app-id that differs from the linked app and calls nothing', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);

      await runInit(['--app-id', 'other-app-id']);

      expect(output.error).toHaveBeenCalledWith(
        'This directory is linked to app existing-app-id. Remove /fake/project/canup/canup.json to link a different app.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(vi.mocked(CanupClient)).not.toHaveBeenCalled();
      expect(mockPerformLogin).not.toHaveBeenCalled();
    });

    test('checks the project key when --app-id matches the linked app', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue('cnup_project_key');

      await runInit(['--app-id', 'existing-app-id']);

      expect(client.getAppInfo).toHaveBeenCalledWith('existing-app-id');
      expect(output.info).toHaveBeenCalledWith('Project already initialized.');
      expect(output.error).not.toHaveBeenCalled();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('a broken canup.json names the file and how to fix it, and calls nothing', async ({
      output,
      processMocks,
    }) => {
      const { InvalidProjectConfigError } = await import('../config/project-config.js');
      projectConfig.loadProjectConfig.mockImplementation(() => {
        throw new InvalidProjectConfigError(
          '/fake/project/canup/canup.json',
          '"appId" must be a non-empty string',
        );
      });
      processMocks.exit.mockImplementation(() => {
        throw new Error('process.exit');
      });

      await expect(runInit([])).rejects.toThrow('process.exit');

      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        '/fake/project/canup/canup.json is not valid: "appId" must be a non-empty string.',
      );
      expect(output.hint).toHaveBeenCalledExactlyOnceWith(
        'Fix the file, or delete it and run `npx @canup/cli init`.',
      );
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
      expect(vi.mocked(CanupClient)).not.toHaveBeenCalled();
      expect(mockPerformLogin).not.toHaveBeenCalled();
    });
  });

  test.for([
    { name: 'an empty --name', args: ['--app-id', 'AAFtest', '--name', ''], project: null },
    { name: 'a blank --name', args: ['--app-id', 'AAFtest', '--name', '   '], project: null },
    { name: 'an empty --name in a linked project', args: ['--name', ''], project: LINKED_PROJECT },
    {
      name: 'a blank --name in a linked project',
      args: ['--name', '   '],
      project: LINKED_PROJECT,
    },
  ])(
    'refuses $name before logging in or calling CanUp',
    async ({ args, project }, { output, processMocks }) => {
      projectConfig.loadProjectConfig.mockReturnValue(project);
      tokenStore.loadCredentials.mockReturnValue(null);

      await runInit(args);

      expect(output.error).toHaveBeenCalledExactlyOnceWith('--name cannot be empty.');
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
      expect(mockPerformLogin).not.toHaveBeenCalled();
      expect(vi.mocked(CanupClient)).not.toHaveBeenCalled();
    },
  );

  describe('CANVA_APP_ID in .env', () => {
    test.for([
      {
        name: 'a blank value with a comment, as in the example template',
        env: 'CANVA_APP_ID=                # Your app ID from Developer Portal -> Settings\n',
      },
      {
        name: 'a blank value followed by another variable',
        env: 'CANVA_APP_ID=\nCANVA_APP_ORIGIN=https://app-aafexample.canva-apps.com\n',
      },
    ])('is not taken from $name', async ({ env }, { output, processMocks }) => {
      using _tty = mockIsTTY(false);
      tokenStore.loadCredentials.mockReturnValue(null);
      projectConfig.loadProjectConfig.mockReturnValue(null);
      mockExistsSync.mockReturnValueOnce(true);
      mockReadFileSync.mockReturnValue(env);

      await runInit([]);

      expect(output.info).not.toHaveBeenCalledWith(
        expect.stringContaining('Detected Canva App ID from .env'),
      );
      expect(output.error).toHaveBeenCalledWith(NO_APP_ID_MESSAGE);
      expect(processMocks.exit).toHaveBeenCalledWith(2);
      expect(mockPerformLogin).not.toHaveBeenCalled();
    });

    test.for([
      {
        name: 'a value with a trailing comment',
        env: 'CANVA_APP_ID=AAFdetected   # from the Developer Portal\n',
      },
      { name: 'a double-quoted value', env: 'CANVA_APP_ID="AAFdetected"\n' },
      { name: 'a single-quoted value', env: "CANVA_APP_ID='AAFdetected'\n" },
    ])('is taken from $name', async ({ env }, { client, output }) => {
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      mockExistsSync.mockReturnValueOnce(true);
      mockReadFileSync.mockReturnValue(env);

      await runInit(['--name', 'Test App']);

      expect(output.info).toHaveBeenCalledWith('Detected Canva App ID from .env: AAFdetected');
      expect(client.registerApp).toHaveBeenCalledWith('AAFdetected', 'Test App');
    });

    testInProjectDir(
      'is not taken from the example template copied as is; without a terminal init fails before logging in',
      async ({ projectDir, output, processMocks }) => {
        using _tty = mockIsTTY(false);
        await copyFile(EXAMPLE_ENV_TEMPLATE, join(projectDir, '.env'));
        tokenStore.loadCredentials.mockReturnValue(null);
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit([]);

        expect(output.error).toHaveBeenCalledWith(NO_APP_ID_MESSAGE);
        expect(processMocks.exit).toHaveBeenCalledWith(2);
        expect(mockPerformLogin).not.toHaveBeenCalled();
        expect(vi.mocked(CanupClient)).not.toHaveBeenCalled();
      },
    );

    testInProjectDir(
      'is not taken from the example template copied as is; in a terminal init offers the app picker',
      async ({ projectDir, client, output, processMocks }) => {
        using _tty = mockIsTTY(true);
        await copyFile(EXAMPLE_ENV_TEMPLATE, join(projectDir, '.env'));
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);
        client.listApps.mockResolvedValue([
          { id: 'AAFexist1', name: 'My App', createdAt: '2026-01-01T00:00:00Z' },
        ]);
        mockSelect.mockResolvedValue('AAFexist1');

        await runInit([]);

        expect(mockSelect).toHaveBeenCalledWith(
          expect.objectContaining({ message: 'Select an app' }),
        );
        expect(client.registerApp).not.toHaveBeenCalled();
        expect(mockSaveProjectConfig).toHaveBeenCalledWith(projectDir, { appId: 'AAFexist1' });
        expect(processMocks.exit).not.toHaveBeenCalled();
      },
    );
  });

  describe('the CanUp note for coding agents', () => {
    const NOTE_START = '<!-- BEGIN:canup -->\n## CanUp\n';
    const OLD_NOTE = '<!-- BEGIN:canup -->\n## CanUp\n\nAn older note.\n<!-- END:canup -->\n';

    /** Link a new app in `projectDir`, whose agent files hold `files`. */
    async function linkWith(
      projectDir: string,
      files: Record<string, string>,
      args: string[] = [],
    ) {
      for (const [file, text] of Object.entries(files)) {
        await writeFile(join(projectDir, file), text);
      }
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      client.registerApp.mockResolvedValue({ id: 'AAFtest', name: 'Test App' });
      client.createApiKey.mockResolvedValue({ key: 'cnup_key', prefix: 'cnup_k' });
      await runInit(['--app-id', 'AAFtest', '--name', 'Test App', ...args]);
    }

    const readIn = (projectDir: string, file: string) => readFile(join(projectDir, file), 'utf-8');

    testInProjectDir.for([
      { name: 'creates AGENTS.md', files: {}, added: { 'AGENTS.md': '' }, kept: {} },
      {
        name: 'adds it to AGENTS.md, keeping what it holds',
        files: { 'AGENTS.md': '# Mine\n' },
        added: { 'AGENTS.md': '# Mine\n\n' },
        kept: {},
      },
      {
        name: 'uses CLAUDE.md when there is no AGENTS.md',
        files: { 'CLAUDE.md': '# Mine\n' },
        added: { 'CLAUDE.md': '# Mine\n\n' },
        kept: {},
      },
      {
        name: "adds it to both files when CLAUDE.md doesn't import AGENTS.md",
        files: { 'AGENTS.md': '# Mine\n', 'CLAUDE.md': '# Other\n' },
        added: { 'AGENTS.md': '# Mine\n\n', 'CLAUDE.md': '# Other\n\n' },
        kept: {},
      },
      {
        name: 'leaves a CLAUDE.md that imports AGENTS.md alone',
        files: { 'AGENTS.md': '# Mine\n', 'CLAUDE.md': '@AGENTS.md\n' },
        added: { 'AGENTS.md': '# Mine\n\n' },
        kept: { 'CLAUDE.md': '@AGENTS.md\n' },
      },
      {
        name: 'leaves a CLAUDE.md that imports AGENTS.md within a line alone',
        files: { 'AGENTS.md': '# Mine\n', 'CLAUDE.md': 'Read @AGENTS.md first.\n' },
        added: { 'AGENTS.md': '# Mine\n\n' },
        kept: { 'CLAUDE.md': 'Read @AGENTS.md first.\n' },
      },
    ])('on yes, $name', async ({ files, added, kept }, { projectDir }) => {
      using _tty = mockIsTTY(true);
      answerAgentsQuestion(true);

      await linkWith(projectDir, files);

      for (const [file, before] of Object.entries(added)) {
        const text = await readIn(projectDir, file);
        expect(text.startsWith(`${before}${NOTE_START}`)).toBe(true);
        expect(text).toContain('https://canup.link/llms.txt');
        expect(text.endsWith('<!-- END:canup -->\n')).toBe(true);
      }
      for (const [file, text] of Object.entries(kept)) {
        expect(await readIn(projectDir, file)).toBe(text);
      }
    });

    testInProjectDir(
      'adds it once when CLAUDE.md is a link to AGENTS.md',
      async ({ projectDir }) => {
        using _tty = mockIsTTY(true);
        answerAgentsQuestion(true);
        await symlink('AGENTS.md', join(projectDir, 'CLAUDE.md'));

        await linkWith(projectDir, { 'AGENTS.md': '# Mine\n' });

        const text = await readIn(projectDir, 'AGENTS.md');
        expect(text.split('<!-- BEGIN:canup -->')).toHaveLength(2);
        expect(agentsQuestions()[0]?.[0]).toMatchObject({
          message: 'Add a short CanUp note to AGENTS.md, so coding agents read the current docs?',
        });
      },
    );

    testInProjectDir('keeps the line endings of a CRLF file', async ({ projectDir }) => {
      using _tty = mockIsTTY(true);
      answerAgentsQuestion(true);

      await linkWith(projectDir, { 'AGENTS.md': '# Mine\r\n' });

      const text = await readIn(projectDir, 'AGENTS.md');
      expect(text.startsWith(`# Mine\r\n\r\n${NOTE_START.replaceAll('\n', '\r\n')}`)).toBe(true);
      expect(text.replaceAll('\r\n', '')).not.toContain('\n');
    });

    testInProjectDir('asks once, naming every file it would change', async ({ projectDir }) => {
      using _tty = mockIsTTY(true);

      await linkWith(projectDir, { 'AGENTS.md': '# Mine\n', 'CLAUDE.md': '# Other\n' });

      expect(agentsQuestions()).toEqual([
        [
          {
            message:
              'Add a short CanUp note to AGENTS.md and CLAUDE.md, so coding agents read the current docs?',
          },
        ],
      ]);
    });

    testInProjectDir('on no, writes nothing', async ({ projectDir }) => {
      using _tty = mockIsTTY(true);
      answerAgentsQuestion(false);

      await linkWith(projectDir, {});

      expect(agentsQuestions()).toHaveLength(1);
      expect(await readdir(projectDir)).not.toContain('AGENTS.md');
    });

    testInProjectDir('Ctrl-C declines it and init still finishes', async ({ projectDir }) => {
      using _tty = mockIsTTY(true);
      answerAgentsQuestion(Object.assign(new Error('closed'), { name: 'ExitPromptError' }));

      await linkWith(projectDir, {});

      expect(await readdir(projectDir)).not.toContain('AGENTS.md');
      expect(output.info).toHaveBeenLastCalledWith('Before you go live:');
    });

    testInProjectDir(
      'does not ask, nor change the file, when it already points to the CanUp docs',
      async ({ projectDir }) => {
        using _tty = mockIsTTY(true);
        const mine = 'Docs: https://canup.link/llms.txt\n';

        await linkWith(projectDir, { 'CLAUDE.md': mine });

        expect(agentsQuestions()).toEqual([]);
        expect(await readIn(projectDir, 'CLAUDE.md')).toBe(mine);
      },
    );

    testInProjectDir(
      'brings an older note up to date without asking, keeping the rest of the file',
      async ({ projectDir }) => {
        using _tty = mockIsTTY(true);

        await linkWith(projectDir, { 'AGENTS.md': `# Mine\n\n${OLD_NOTE}\n## After\n` });

        const text = await readIn(projectDir, 'AGENTS.md');
        expect(agentsQuestions()).toEqual([]);
        expect(text.startsWith(`# Mine\n\n${NOTE_START}`)).toBe(true);
        expect(text).not.toContain('An older note.');
        expect(text.endsWith('<!-- END:canup -->\n\n## After\n')).toBe(true);
        expect(output.info).toHaveBeenCalledWith('Updated the CanUp note in AGENTS.md');
      },
    );

    testInProjectDir(
      'keeps what comes before a note, even a mention of its marker',
      async ({ projectDir }) => {
        using _tty = mockIsTTY(true);
        const before = 'Keep `<!-- BEGIN:canup -->` as it is.\n\n## Important\n\n';

        await linkWith(projectDir, { 'AGENTS.md': `${before}${OLD_NOTE}` });

        const text = await readIn(projectDir, 'AGENTS.md');
        expect(text.startsWith(`${before}${NOTE_START}`)).toBe(true);
        expect(text).not.toContain('An older note.');
      },
    );

    testInProjectDir(
      'brings an older CRLF note up to date once, in CRLF',
      async ({ projectDir }) => {
        using _tty = mockIsTTY(true);
        const crlf = (text: string) => text.replaceAll('\n', '\r\n');

        await linkWith(projectDir, { 'AGENTS.md': crlf(`# Mine\n\n${OLD_NOTE}\n## After\n`) });
        const text = await readIn(projectDir, 'AGENTS.md');
        output.info.mockClear();
        await linkWith(projectDir, {});

        expect(text.startsWith(crlf(`# Mine\n\n${NOTE_START}`))).toBe(true);
        expect(text).not.toContain('An older note.');
        expect(text.endsWith(crlf('<!-- END:canup -->\n\n## After\n'))).toBe(true);
        expect(text.replaceAll('\r\n', '')).not.toContain('\n');
        expect(output.info).not.toHaveBeenCalledWith('Updated the CanUp note in AGENTS.md');
      },
    );

    testInProjectDir('--no-agents-md leaves the agent files alone', async ({ projectDir }) => {
      using _tty = mockIsTTY(true);

      await linkWith(projectDir, { 'CLAUDE.md': `# Mine\n\n${OLD_NOTE}` }, ['--no-agents-md']);

      expect(agentsQuestions()).toEqual([]);
      expect(await readdir(projectDir)).not.toContain('AGENTS.md');
      expect(await readIn(projectDir, 'CLAUDE.md')).toBe(`# Mine\n\n${OLD_NOTE}`);
    });

    testInProjectDir(
      'in an already linked project, only brings an older note up to date',
      async ({ projectDir }) => {
        using _tty = mockIsTTY(true);
        await writeFile(join(projectDir, 'CLAUDE.md'), `# Mine\n\n${OLD_NOTE}`);
        projectConfig.loadProjectConfig.mockReturnValue({
          ...LINKED_PROJECT,
          projectRoot: projectDir,
          canupDir: join(projectDir, 'canup'),
        });
        tokenStore.loadApiKey.mockReturnValue('cnup_project_key');

        await runInit([]);

        expect(agentsQuestions()).toEqual([]);
        expect(await readdir(projectDir)).not.toContain('AGENTS.md');
        expect(await readIn(projectDir, 'CLAUDE.md')).not.toContain('An older note.');
      },
    );

    testInProjectDir(
      'in an already linked project, --no-agents-md leaves an older note alone',
      async ({ projectDir }) => {
        await writeFile(join(projectDir, 'CLAUDE.md'), OLD_NOTE);
        projectConfig.loadProjectConfig.mockReturnValue({
          ...LINKED_PROJECT,
          projectRoot: projectDir,
          canupDir: join(projectDir, 'canup'),
        });
        tokenStore.loadApiKey.mockReturnValue('cnup_project_key');

        await runInit(['--no-agents-md']);

        expect(await readIn(projectDir, 'CLAUDE.md')).toBe(OLD_NOTE);
      },
    );
  });

  describe('without a terminal', () => {
    test('refuses to name the app after the folder, before logging in', async ({
      output,
      processMocks,
    }) => {
      using _tty = mockIsTTY(false);
      tokenStore.loadCredentials.mockReturnValue(null);
      projectConfig.loadProjectConfig.mockReturnValue(null);

      await runInit(['--app-id', 'AAFtest']);

      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        "Your Canva app's name is missing. Pass it with --name when not running in a terminal; users see it in credit and subscription messages.",
      );
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
      expect(mockPerformLogin).not.toHaveBeenCalled();
      expect(client.registerApp).not.toHaveBeenCalled();
    });

    testInProjectDir(
      'adds the CanUp note for coding agents without asking, and says how to skip it',
      async ({ output, projectDir }) => {
        using _tty = mockIsTTY(false);
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);
        client.registerApp.mockResolvedValue({ id: 'AAFtest', name: 'Test App' });
        client.createApiKey.mockResolvedValue({ key: 'cnup_key', prefix: 'cnup_k' });

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

        expect(agentsQuestions()).toEqual([]);
        expect(await readFile(join(projectDir, 'AGENTS.md'), 'utf-8')).toContain(
          'https://canup.link/llms.txt',
        );
        expect(output.info).toHaveBeenCalledWith(
          'Added a CanUp note to AGENTS.md for coding agents',
        );
        expect(output.hint).toHaveBeenCalledWith(
          'To leave agent files alone, run init with --no-agents-md.',
        );
      },
    );

    test.for([
      {
        name: 'the account has apps',
        apps: [{ id: 'AAFexist1', name: 'My App', createdAt: '2026-01-01T00:00:00Z' }],
      },
      { name: 'the account has no apps', apps: [] },
    ])(
      'fails naming the flag, before logging in, when nothing says which app to link and $name',
      async ({ apps }, { output, processMocks }) => {
        using _tty = mockIsTTY(false);
        tokenStore.loadCredentials.mockReturnValue(null);
        projectConfig.loadProjectConfig.mockReturnValue(null);
        client.listApps.mockResolvedValue(apps);

        await runInit([]);

        expect(output.error).toHaveBeenCalledWith(NO_APP_ID_MESSAGE);
        expect(processMocks.exit).toHaveBeenCalledWith(2);
        expect(mockPerformLogin).not.toHaveBeenCalled();
        expect(mockSelect).not.toHaveBeenCalled();
        expect(mockInput).not.toHaveBeenCalled();
        expect(client.registerApp).not.toHaveBeenCalled();
        expect(client.createApiKey).not.toHaveBeenCalled();
      },
    );
  });

  test.for([
    {
      prompt: 'the app picker',
      args: [],
      closePrompt: () => {
        client.listApps.mockResolvedValue([
          { id: 'AAFexist1', name: 'My App', createdAt: '2026-01-01T00:00:00Z' },
        ]);
        mockSelect.mockRejectedValue(createPromptExitError());
      },
    },
    {
      prompt: 'the Canva App ID question',
      args: [],
      closePrompt: () => {
        client.listApps.mockResolvedValue([]);
        mockInput.mockRejectedValue(createPromptExitError());
      },
    },
    {
      prompt: 'the app name question',
      args: ['--app-id', 'AAFtest'],
      closePrompt: () => {
        mockInput.mockRejectedValue(createPromptExitError());
      },
    },
  ])(
    'Ctrl-C at $prompt prints "Cancelled." and exits 130',
    async ({ args, closePrompt }, { output, processMocks }) => {
      using _tty = mockIsTTY(true);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      closePrompt();

      await runInit(args);

      expect(output.error).toHaveBeenCalledExactlyOnceWith('Cancelled.');
      expect(processMocks.exit).toHaveBeenCalledWith(CTRL_C_EXIT_CODE);
      expect(client.createApiKey).not.toHaveBeenCalled();
    },
  );

  describe('the @canup/ui install', () => {
    testInProjectDir(
      'installs it with the package manager the lockfile names, at the range matching this CLI',
      async ({ projectDir, client: _client, output, spinner, processMocks }) => {
        const { uiDependencyRange } = await import('../commands/init.js');
        const packageJsonPath = join(projectDir, 'package.json');
        await writeFile(packageJsonPath, JSON.stringify({ name: 'my-app' }));
        await writeFile(join(projectDir, 'pnpm-lock.yaml'), '');
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

        expect(mockRunInstall).toHaveBeenCalledExactlyOnceWith(
          `pnpm add "@canup/ui@${uiDependencyRange(CLI_VERSION)}"`,
          projectDir,
        );
        expect(spinner.createSpinner).toHaveBeenCalledWith('Installing @canup/ui with pnpm...');
        expect(
          startedSpinner(spinner, 'Installing @canup/ui with pnpm...').succeed,
        ).toHaveBeenCalledWith('Installed @canup/ui');
        expect(hintsStartingWith(output, '1. Install')).toEqual([]);
        expect(processMocks.exit).not.toHaveBeenCalled();
        expect(
          mockReadFileSync.mock.calls
            .map(([path]) => path)
            .filter((path) => path !== packageJsonPath),
          READS_ONLY_THE_PROJECT_MANIFEST,
        ).toEqual([]);
      },
    );

    testInProjectDir(
      'is left alone when the project already has it installed',
      async ({ projectDir, client: _client, output, processMocks: _processMocks }) => {
        await writeFile(join(projectDir, 'package.json'), JSON.stringify({ name: 'my-app' }));
        await mkdir(join(projectDir, 'node_modules', '@canup', 'ui'), { recursive: true });
        await writeFile(join(projectDir, 'node_modules', '@canup', 'ui', 'package.json'), '{}');
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

        expect(mockRunInstall).not.toHaveBeenCalled();
        expect(output.info).toHaveBeenCalledWith('@canup/ui is already installed.');
        expect(hintsStartingWith(output, '1. Install')).toEqual([]);
      },
    );

    testInProjectDir(
      'listed in package.json but not installed, its range is left alone and the next step installs what package.json lists',
      async ({ projectDir, client: _client, output, processMocks: _processMocks }) => {
        const packageJsonPath = join(projectDir, 'package.json');
        const original = JSON.stringify({
          name: 'my-app',
          dependencies: { '@canup/ui': '^0.2.4' },
        });
        await writeFile(packageJsonPath, original);
        await writeFile(join(projectDir, 'pnpm-lock.yaml'), '');
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

        expect(mockRunInstall).not.toHaveBeenCalled();
        expect(await readFile(packageJsonPath, 'utf-8')).toBe(original);
        expect(output.hint).toHaveBeenCalledWith('1. Install @canup/ui: `pnpm install`');
      },
    );

    testInProjectDir(
      'a failed install shows why and leaves the install as the first next step; init still succeeds',
      async ({ projectDir, client: _client, output, spinner, processMocks }) => {
        await writeFile(join(projectDir, 'package.json'), JSON.stringify({ name: 'my-app' }));
        await writeFile(join(projectDir, 'package-lock.json'), '{}');
        mockRunInstall.mockResolvedValue({ ok: false, output: 'npm error code ENOTFOUND' });
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

        expect(
          startedSpinner(spinner, 'Installing @canup/ui with npm...').fail,
        ).toHaveBeenCalledWith("Couldn't install @canup/ui");
        expect(output.error).toHaveBeenCalledWith('npm error code ENOTFOUND');
        expect(output.hint).toHaveBeenCalledWith('1. Install @canup/ui: `npm install @canup/ui`');
        expect(output.success).toHaveBeenCalledWith('Project initialized');
        expect(processMocks.exit).not.toHaveBeenCalled();
      },
    );

    testInProjectDir(
      '--no-install leaves it to you, as the first next step',
      async ({ projectDir, client: _client, output, processMocks: _processMocks }) => {
        await writeFile(
          join(projectDir, 'package.json'),
          JSON.stringify({ name: 'my-app', packageManager: 'yarn@4.5.0' }),
        );
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App', '--no-install']);

        expect(mockRunInstall).not.toHaveBeenCalled();
        expect(output.hint).toHaveBeenCalledWith('1. Install @canup/ui: `yarn add @canup/ui`');
      },
    );

    testInProjectDir(
      'a package.json that is not JSON is left alone, and init says so',
      async ({ projectDir, client: _client, output, processMocks: _processMocks }) => {
        await writeFile(join(projectDir, 'package.json'), '{ "name": ');
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

        expect(mockRunInstall).not.toHaveBeenCalled();
        expect(output.hint).toHaveBeenCalledWith(
          "package.json couldn't be read, so @canup/ui isn't installed.",
        );
      },
    );

    testInProjectDir(
      'outside an app folder, says why nothing was installed',
      async ({ projectDir: _projectDir, client: _client, output, processMocks: _processMocks }) => {
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

        expect(mockRunInstall).not.toHaveBeenCalled();
        expect(output.hint).toHaveBeenCalledWith(
          "No package.json here, so @canup/ui isn't installed. Install it in your app's folder.",
        );
        expect(output.hint).toHaveBeenCalledWith('1. Install @canup/ui: `npm install @canup/ui`');
      },
    );

    test.for([
      ['0.2.0', '^0.2.0'],
      ['0.2.7', '^0.2.0'],
      ['1.4.3', '^1.4.0'],
    ] as const)('a CLI at %s asks for @canup/ui %s', async ([cliVersion, range]) => {
      const { uiDependencyRange } = await import('../commands/init.js');

      expect(uiDependencyRange(cliVersion)).toBe(range);
    });
  });

  test('auto-triggers login when no session token exists', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue(null);
    mockPerformLogin.mockResolvedValue({ userKey: 'cnup_auto', keyId: 'apikey_auto' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({
      id: 'AAFauto',
      name: 'Auto App',
    });
    client.createApiKey.mockResolvedValue({ key: 'cnup_auto_key', prefix: 'cnup_auto' });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFauto', '--name', 'Test App'], {
      from: 'user',
    });

    expect(mockPerformLogin).toHaveBeenCalled();
    expect(output.info).toHaveBeenCalledWith('Not logged in. Starting login...');
    // performLogin now prints its own "Logged in as <email>." line, so the
    // wrapper command should NOT also print a "Login successful!" line.
    expect(output.info).not.toHaveBeenCalledWith('Login successful!');
    expect(client.registerApp).toHaveBeenCalledWith('AAFauto', 'Test App');
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'AAFauto' });
  });

  test('detects CANVA_APP_ID from .env file', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    mockExistsSync.mockReturnValueOnce(true);
    mockReadFileSync.mockReturnValue('CANVA_APP_ID=AAFdetected\nOTHER_VAR=foo\n');
    client.registerApp.mockResolvedValue({
      id: 'AAFdetected',
      name: 'Detected App',
    });
    client.createApiKey.mockResolvedValue({ key: 'cnup_det_key', prefix: 'cnup_det' });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--name', 'Test App'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith('Detected Canva App ID from .env: AAFdetected');
    expect(client.registerApp).toHaveBeenCalledWith('AAFdetected', 'Test App');
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'AAFdetected' });
  });

  test('handles API failure at registerApp step', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    const apiError = new CanupError('INTERNAL_ERROR', 'Server error', 500);
    client.registerApp.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFfail', '--name', 'Test App'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Init failed: Server error');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles API failure at createApiKey step', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({
      id: 'AAFtest',
      name: 'App',
    });

    const apiError = new CanupError('INTERNAL_ERROR', 'Key creation failed', 500);
    client.createApiKey.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Init failed: Key creation failed');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('creates canup/ and canup/actions/ directories', async ({ processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({ id: 'app-1' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(mockMkdirSync).toHaveBeenCalledWith(expect.stringContaining('canup/actions'), {
      recursive: true,
    });
  });

  test('writes config with only appId', async ({ processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({ id: 'AAFtest100' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_key', prefix: 'cnup' });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'AAFtest100' });
  });

  test('prints the server message when another account owns the Canva App ID', async ({
    output,
    processMocks,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    const serverMessage =
      "Canva app 'AAFconflict' is already registered to another CanUp account. If you own this app, contact us to have it transferred to you: https://canup.link/contact";
    const apiError = new CanupError('APP_OWNERSHIP_CONFLICT', serverMessage, 409);
    client.registerApp.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFconflict', '--name', 'Test App'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenNthCalledWith(1, serverMessage);
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles 401 during init', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({
      userKey: 'cnup_expired',
      keyId: 'apikey_expired',
    });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.registerApp.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith('Run `npx @canup/cli login`.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('displays API key prefix with ellipsis on success', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({ id: 'app-1' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_mykey_full', prefix: 'cnup_mykey' });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(output.label).toHaveBeenCalledWith('API Key', 'cnup_mykey... (saved in ~/.canup)');
    expect(output.hint).toHaveBeenCalledWith('Add the canup/ folder to your git repository.');
  });

  test('shows app picker when user has existing apps and selects one', async ({
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    client.listApps.mockResolvedValue([
      {
        id: 'AAFexist1',
        name: 'My App',
        createdAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'AAFexist2',
        name: 'Other App',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ]);
    client.listActions.mockResolvedValue([{ id: 'act-1', slug: 'hello', deployed: true }]);
    client.createApiKey.mockResolvedValue({ key: 'cnup_pick_key', prefix: 'cnup_pick' });

    // User selects the first existing app
    mockSelect.mockResolvedValue('AAFexist1');

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init'], { from: 'user' });

    expect(client.listApps).toHaveBeenCalled();
    expect(mockSelect).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Select an app',
      }),
    );
    expect(client.createApiKey).toHaveBeenCalledWith('AAFexist1', 'canup-cli');
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'AAFexist1' });
    expect(output.success).toHaveBeenCalledWith('Project initialized');
    // Should suggest pull since app has deployed actions
    expect(output.hint).toHaveBeenCalledWith(expect.stringContaining('npx @canup/cli pull'));
  });

  test('skips picker when user has no existing apps', async ({ output, processMocks }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    client.listApps.mockResolvedValue([]);
    client.registerApp.mockResolvedValue({ id: 'app-new-1' });
    client.createApiKey.mockResolvedValue({
      id: 'apikey_new',
      key: 'cnup_new_key',
      prefix: 'cnup_new',
    });

    mockInput.mockResolvedValue('AAFnewapp');

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--name', 'Test App'], { from: 'user' });

    expect(client.listApps).toHaveBeenCalled();
    expect(mockSelect).not.toHaveBeenCalled();
    expect(client.registerApp).toHaveBeenCalledWith('AAFnewapp', 'Test App');
  });

  test('the app picker offers to enter the ID of an app it does not list', async ({
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    client.listApps.mockResolvedValue([
      { id: 'AAFold', name: 'Old App', createdAt: '2026-01-01T00:00:00Z' },
    ]);
    client.registerApp.mockResolvedValue({ id: 'app-brand-new' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    mockSelect.mockImplementation(
      async ({ choices }: { choices: { name?: string; value?: string }[] }) =>
        choices.find(({ name }) => name === 'Another app: enter its Canva App ID')?.value,
    );

    mockInput.mockResolvedValue('AAFbrandnew');

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--name', 'Test App'], { from: 'user' });

    expect(mockSelect).toHaveBeenCalled();
    expect(client.registerApp).toHaveBeenCalledWith('AAFbrandnew', 'Test App');
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'app-brand-new' });
  });

  test('an existing app with deployed actions ends with the pull hint, not the new-action step', async ({
    output,
    processMocks: _processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([
      { id: 'AAFexist1', name: 'My App', createdAt: '2026-01-01T00:00:00Z' },
    ]);
    client.listActions.mockResolvedValue([{ id: 'act-1', slug: 'hello', deployed: true }]);
    client.createApiKey.mockResolvedValue({ key: 'cnup_pick_key', prefix: 'cnup_pick' });
    mockSelect.mockResolvedValue('AAFexist1');

    await runInit([]);

    expect(output.hint).toHaveBeenCalledWith(
      '3. This app has 1 deployed action. Run `npx @canup/cli pull` to download them.',
    );
    expect(output.hint).not.toHaveBeenCalledWith(
      expect.stringContaining('npx @canup/cli actions new'),
    );
  });

  test('an existing app with Stripe connected is not told to connect it or to create a paid plan', async ({
    output,
    processMocks: _processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([
      {
        id: 'AAFexist1',
        name: 'My App',
        createdAt: '2026-01-01T00:00:00Z',
        stripeConnected: true,
      },
    ]);
    client.createApiKey.mockResolvedValue({ key: 'cnup_pick_key', prefix: 'cnup_pick' });
    mockSelect.mockResolvedValue('AAFexist1');

    await runInit([]);

    expect(output.hint).not.toHaveBeenCalledWith(
      expect.stringContaining('npx @canup/cli stripe connect'),
    );
    expect(output.hint).not.toHaveBeenCalledWith(expect.stringContaining('Create a paid plan'));
    expect(output.hint).toHaveBeenCalledWith(expect.stringMatching(/^3\. Create an action/));
    expect(output.hint).not.toHaveBeenCalledWith(expect.stringMatching(/^4\. /));
  });

  test('does not suggest pull when existing app has no deployed actions', async ({
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    client.listApps.mockResolvedValue([
      {
        id: 'AAFempty',
        name: 'Empty App',
        createdAt: '2026-01-01T00:00:00Z',
      },
    ]);
    client.listActions.mockResolvedValue([]);
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    mockSelect.mockResolvedValue('AAFempty');

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init'], { from: 'user' });

    // Should NOT suggest pull since no deployed actions
    const hintCalls = output.hint.mock.calls.map((c: string[]) => c[0]);
    expect(hintCalls).not.toEqual(
      expect.arrayContaining([expect.stringContaining('npx @canup/cli pull')]),
    );
  });

  test('handles .env read error gracefully', async ({ output, processMocks }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([]);
    client.registerApp.mockResolvedValue({ id: 'app-new-1' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    mockExistsSync.mockReturnValueOnce(true).mockReturnValue(false);
    mockReadFileSync.mockImplementation(() => {
      throw new Error('EACCES');
    });

    mockInput.mockResolvedValue('AAFnew');

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init', '--name', 'Test App'], { from: 'user' });

    expect(client.registerApp).toHaveBeenCalledWith('AAFnew', 'Test App');
  });

  test('exits when user enters empty Canva App ID', async ({ output, processMocks }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([]);

    mockInput.mockResolvedValue('   ');

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Canva App ID is required.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  testInProjectDir(
    'prints Project initialized first, then the hints, ending with the numbered next steps',
    async ({ projectDir, client: _client, output, processMocks: _processMocks }) => {
      await writeFile(join(projectDir, 'package.json'), JSON.stringify({ name: 'my-canva-app' }));
      await writeFile(join(projectDir, 'pnpm-lock.yaml'), '');
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);

      await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

      const printed = (['success', 'info', 'hint'] as const)
        .flatMap((kind) =>
          output[kind].mock.calls.map(([text], index) => ({
            order: output[kind].mock.invocationCallOrder[index],
            line: `${kind}: ${String(text)}`,
          })),
        )
        .sort((a, b) => a.order - b.order)
        .map(({ line }) => line);
      expect(printed).toEqual([
        'success: Project initialized',
        'info: Added a CanUp note to AGENTS.md for coding agents',
        'hint: To leave agent files alone, run init with --no-agents-md.',
        'hint: Add the canup/ folder to your git repository.',
        'info: Next steps:',
        'hint: 1. Add <ActionButton> and <SubscriptionStatus> from @canup/ui to your app.',
        'hint: 2. Create an action: `npx @canup/cli actions new <name>`. Add `--language nodejs` or `--language python` when its code should run on CanUp.',
        'hint: 3. Connect Stripe: `npx @canup/cli stripe connect`',
        'hint: 4. Create a paid plan in the dashboard: https://canup.link/apps/AAFtest12345/plans',
        'info: Before you go live:',
        "hint: 1. Set your app's icon, shown when your users pay: `npx @canup/cli icon <file>`",
        "hint: 2. In Canva's Developer Portal, set your app's uninstall endpoint to https://canup.link/canva/uninstall",
      ]);
    },
  );

  test('prompts for name when --name flag is omitted', async ({ output, processMocks }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({ id: 'AAFprompt', name: 'Prompted Name' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_p_key', prefix: 'cnup_p' });
    mockInput.mockResolvedValue('Prompted Name');

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init', '--app-id', 'AAFprompt'], { from: 'user' });

    expect(mockInput).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("Canva app's name") }),
    );
    expect(client.registerApp).toHaveBeenCalledWith('AAFprompt', 'Prompted Name');
  });

  test('exits when --name flag is whitespace', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', '   '], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('--name cannot be empty.');
    expect(processMocks.exit).toHaveBeenCalledWith(2);
  });
  describe('registering an app', () => {
    test('in a terminal, asks before registering a new app in the logged-in account', async ({
      client,
      output,
    }) => {
      using _tty = mockIsTTY(true);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);

      await runInit(['--app-id', 'AAFnew', '--name', 'Caption Studio']);

      expect(mockConfirm).toHaveBeenCalledWith({
        message: `Register AAFnew as "Caption Studio" in test@example.com's CanUp account?`,
        default: true,
      });
      expect(client.registerApp).toHaveBeenCalledWith('AAFnew', 'Caption Studio');
      expect(output.success).toHaveBeenCalledWith('Project initialized');
    });

    test('looks the account up behind a spinner that names it, before asking', async ({
      spinner,
    }) => {
      using _tty = mockIsTTY(true);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);

      await runInit(['--app-id', 'AAFnew', '--name', 'Caption Studio']);

      expect(spinner.createSpinner).toHaveBeenCalledExactlyOnceWith(
        'Checking your CanUp account...',
      );
      const started = spinner.createSpinner.mock.results[0].value as { succeed: Mock };
      expect(started.succeed).toHaveBeenCalledExactlyOnceWith('Logged in as test@example.com');
      expect(started.succeed.mock.invocationCallOrder[0]).toBeLessThan(
        mockConfirm.mock.invocationCallOrder[0],
      );
    });

    test('a failed account lookup ends the spinner with fail and registers nothing', async ({
      client,
      spinner,
      processMocks,
    }) => {
      using _tty = mockIsTTY(true);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      client.getMe.mockRejectedValue(new CanupError('INTERNAL_ERROR', 'Server error', 500));

      await runInit(['--app-id', 'AAFnew', '--name', 'Caption Studio']);

      const started = spinner.createSpinner.mock.results[0].value as { fail: Mock };
      expect(started.fail).toHaveBeenCalledExactlyOnceWith('Checking your CanUp account...');
      expect(client.registerApp).not.toHaveBeenCalled();
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('declining registers nothing, writes nothing and says so', async ({
      client,
      output,
      processMocks,
    }) => {
      using _tty = mockIsTTY(true);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      mockConfirm.mockResolvedValue(false);

      await runInit(['--app-id', 'AAFnew', '--name', 'Caption Studio']);

      expect(client.registerApp).not.toHaveBeenCalled();
      expect(client.createApiKey).not.toHaveBeenCalled();
      expect(tokenStore.saveApiKey).not.toHaveBeenCalled();
      expect(mockSaveProjectConfig).not.toHaveBeenCalled();
      expect(output.info).toHaveBeenCalledWith('Nothing changed.');
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('declining in a linked project whose app CanUp does not know creates no key', async ({
      client,
      output,
    }) => {
      using _tty = mockIsTTY(true);
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
      client.createApiKey.mockRejectedValueOnce(
        new CanupError('APP_NOT_FOUND', "App 'existing-app-id' not found", 404),
      );
      mockConfirm.mockResolvedValue(false);

      await runInit(['--name', 'Linked App']);

      expect(client.registerApp).not.toHaveBeenCalled();
      expect(tokenStore.saveApiKey).not.toHaveBeenCalled();
      expect(output.info).toHaveBeenCalledWith('Nothing changed.');
    });

    test('an app already in the account is linked as it is, without asking', async ({
      client,
      output,
    }) => {
      using _tty = mockIsTTY(true);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      client.listApps.mockResolvedValue([
        { id: 'AAFmine', name: 'Caption Studio', createdAt: '2026-01-01T00:00:00Z' },
      ]);

      await runInit(['--app-id', 'AAFmine', '--name', 'Caption Studio']);

      expect(client.registerApp).not.toHaveBeenCalled();
      expect(agentsQuestions()).toHaveLength(mockConfirm.mock.calls.length);
      expect(client.createApiKey).toHaveBeenCalledWith('AAFmine', 'canup-cli');
      expect(output.info).toHaveBeenCalledWith(
        'Linked to Caption Studio, already in your CanUp account.',
      );
      expect(output.info).not.toHaveBeenCalledWith(expect.stringContaining('Kept the name'));
    });

    test('a --name that differs from an existing app is reported, not applied', async ({
      client,
      output,
    }) => {
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      client.listApps.mockResolvedValue([
        { id: 'AAFmine', name: 'Caption Studio', createdAt: '2026-01-01T00:00:00Z' },
      ]);

      await runInit(['--app-id', 'AAFmine', '--name', 'Captions']);

      expect(client.registerApp).not.toHaveBeenCalled();
      expect(output.info).toHaveBeenCalledWith(
        'Linked to Caption Studio, already in your CanUp account.',
      );
      expect(output.info).toHaveBeenCalledWith(
        'Kept the name "Caption Studio"; rename it in the dashboard.',
      );
    });

    test('a --name that differs in an initialized project is reported, not applied', async ({
      client,
      output,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue('cnup_project_key');
      client.getAppInfo.mockResolvedValue({
        id: 'existing-app-id',
        name: 'Caption Studio',
        createdAt: '2026-01-01T00:00:00Z',
      });

      await runInit(['--name', 'Captions']);

      expect(output.info).toHaveBeenCalledWith('Project already initialized.');
      expect(output.info).toHaveBeenCalledWith(
        'Kept the name "Caption Studio"; rename it in the dashboard.',
      );
    });

    test('without a terminal, the flags are the consent', async ({ client }) => {
      using _tty = mockIsTTY(false);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);

      await runInit(['--app-id', 'AAFnew', '--name', 'Caption Studio']);

      expect(mockConfirm).not.toHaveBeenCalled();
      expect(client.registerApp).toHaveBeenCalledWith('AAFnew', 'Caption Studio');
    });
  });

  describe("with Canva's CLI logged in", () => {
    const CANVA_APPS = [
      { id: 'AAFpet', name: 'Pet Portrait Lab' },
      { id: 'AAFmine', name: 'Caption Studio' },
    ];
    const canvaTest = test.extend('canva', { auto: true }, () => {
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      mockListCanvaApps.mockResolvedValue(CANVA_APPS);
      return CANVA_APPS;
    });

    canvaTest('the name comes from Canva and is only confirmed', async ({ client, output }) => {
      using _tty = mockIsTTY(true);

      await runInit(['--app-id', 'AAFpet']);

      expect(output.info).toHaveBeenCalledWith('Its name in Canva is "Pet Portrait Lab".');
      expect(mockInput).not.toHaveBeenCalled();
      expect(mockConfirm).toHaveBeenCalledWith(
        expect.objectContaining({
          message: `Register AAFpet as "Pet Portrait Lab" in test@example.com's CanUp account?`,
        }),
      );
      expect(client.registerApp).toHaveBeenCalledExactlyOnceWith('AAFpet', 'Pet Portrait Lab');
    });

    canvaTest('--name wins over the name in Canva', async ({ client }) => {
      using _tty = mockIsTTY(true);

      await runInit(['--app-id', 'AAFpet', '--name', 'Pets']);

      expect(client.registerApp).toHaveBeenCalledExactlyOnceWith('AAFpet', 'Pets');
      expect(mockListCanvaApps).not.toHaveBeenCalled();
    });

    canvaTest('without a terminal, --name can be left out', async ({ client }) => {
      using _tty = mockIsTTY(false);

      await runInit(['--app-id', 'AAFpet']);

      expect(client.registerApp).toHaveBeenCalledExactlyOnceWith('AAFpet', 'Pet Portrait Lab');
      expect(mockListCanvaApps).toHaveBeenCalledTimes(1);
    });

    canvaTest(
      'without a terminal, an app Canva does not list still needs --name, before logging in',
      async ({ client, output, processMocks }) => {
        using _tty = mockIsTTY(false);
        tokenStore.loadCredentials.mockReturnValue(null);

        await runInit(['--app-id', 'AAFother']);

        expect(output.error).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining('Pass it with --name'),
        );
        expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
        expect(mockPerformLogin).not.toHaveBeenCalled();
        expect(client.registerApp).not.toHaveBeenCalled();
      },
    );

    canvaTest(
      'without a terminal or an ID, the refusal lists the apps to choose from',
      async ({ output, processMocks }) => {
        using _tty = mockIsTTY(false);

        await runInit([]);

        expect(output.error).toHaveBeenCalledExactlyOnceWith(NO_APP_ID_MESSAGE);
        expect(output.hint.mock.calls.flat()).toEqual([
          'Your Canva apps:',
          '  AAFpet  Pet Portrait Lab',
          '  AAFmine  Caption Studio',
        ]);
        expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
      },
    );

    canvaTest(
      'with no ID, the picker offers the Canva apps that are not in CanUp yet',
      async ({ client }) => {
        using _tty = mockIsTTY(true);
        client.listApps.mockResolvedValue([
          { id: 'AAFmine', name: 'Captions', createdAt: '2026-01-01T00:00:00Z' },
        ]);
        mockSelect.mockResolvedValue('AAFpet');

        await runInit([]);

        const [{ choices }] = mockSelect.mock.calls[0] as [{ choices: { name?: string }[] }];
        expect(choices.flatMap(({ name }) => name ?? [])).toEqual([
          'Captions (AAFmine)',
          'Pet Portrait Lab (AAFpet)',
          'Another app: enter its Canva App ID',
        ]);
        expect(client.registerApp).toHaveBeenCalledExactlyOnceWith('AAFpet', 'Pet Portrait Lab');
        expect(mockListCanvaApps).toHaveBeenCalledTimes(1);
      },
    );

    canvaTest('declining an app from the picker changes nothing', async ({ client, output }) => {
      using _tty = mockIsTTY(true);
      mockSelect.mockResolvedValue('AAFpet');
      mockConfirm.mockResolvedValue(false);

      await runInit([]);

      expect(output.info).toHaveBeenCalledWith('Nothing changed.');
      expect(client.registerApp).not.toHaveBeenCalled();
      expect(mockInput).not.toHaveBeenCalled();
      expect(mockSaveProjectConfig).not.toHaveBeenCalled();
    });

    canvaTest.for([
      { problem: 'cannot tell', apps: null },
      { problem: 'does not list the app', apps: [] },
    ])('when it $problem, the name is asked for', async ({ apps }, { client }) => {
      using _tty = mockIsTTY(true);
      mockListCanvaApps.mockResolvedValue(apps);
      mockInput.mockResolvedValue('Typed name');

      await runInit(['--app-id', 'AAFpet']);

      expect(client.registerApp).toHaveBeenCalledExactlyOnceWith('AAFpet', 'Typed name');
    });
  });

  test('an ID Canva does not know is refused in the words of the API', async ({
    client,
    output,
    processMocks,
  }) => {
    const message =
      "Canva has no app with the ID 'AAFtypo'. Copy it again from the Developer Portal.";
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockRejectedValue(new CanupError('CANVA_APP_NOT_FOUND', message, 422));

    await runInit(['--app-id', 'AAFtypo', '--name', 'Typo']);

    expect(output.error).toHaveBeenCalledWith(message);
    expect(processMocks.exit).toHaveBeenCalledWith(1);
    expect(client.createApiKey).not.toHaveBeenCalled();
  });

  test('the uninstall endpoint in the go-live steps follows CANUP_URL', async ({ output }) => {
    vi.stubEnv('CANUP_URL', 'http://localhost:3000');
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

    expect(output.hint).toHaveBeenLastCalledWith(
      "2. In Canva's Developer Portal, set your app's uninstall endpoint to http://localhost:3000/canva/uninstall",
    );
  });
});

/** The spinner double init started with `text`. */
function startedSpinner(spinner: MockSpinner, text: string): { succeed: Mock; fail: Mock } {
  const index = spinner.createSpinner.mock.calls.findIndex(([started]) => started === text);
  return spinner.createSpinner.mock.results[index]?.value as { succeed: Mock; fail: Mock };
}

/** The hints init printed that start with `prefix`. */
function hintsStartingWith(output: { hint: Mock }, prefix: string): string[] {
  return output.hint.mock.calls
    .map(([text]) => String(text))
    .filter((text) => text.startsWith(prefix));
}
