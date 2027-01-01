import { describe, expect, vi, type Mock } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { hostname, tmpdir } from 'node:os';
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
import { LoginCancelledError, LoginNeedsBrowserError } from '../auth/oauth-server.js';
import { CLI_VERSION } from '../version.js';

const NO_APP_ID_MESSAGE =
  'No Canva App ID found. Pass --app-id or set CANVA_APP_ID in .env when not running in a terminal.';
const CTRL_C_EXIT_CODE = 130;
const EXAMPLE_ENV_TEMPLATE = join(REPO_ROOT, 'examples/canva-app/.env.template');
const READS_ONLY_THE_PROJECT_MANIFEST =
  "init reads only the project's package.json: a path relative to its own files lands outside the package once built";

/** The name of a project key: this computer and the day, as the dashboard lists it. */
// macOS names computers `<name>.local`; the key name drops the suffix.
const KEY_NAME = `CanUp CLI on ${hostname().replace(/\.local$/i, '')} (${new Date().toISOString().slice(0, 10)})`;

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

/** init runs in an app's folder unless a test says otherwise: only its package.json exists. */
const isAppManifest = (path: string) => path === join(process.cwd(), 'package.json');

/** As {@link isAppManifest}, with a .env beside it. */
const isAppManifestOrEnv = (path: string) =>
  isAppManifest(path) || path === join(process.cwd(), '.env');

/**
 * Every test starts from the client's default answers, as init calls more of
 * them than each test names, and with yes to registering a new app.
 */
const test = baseTest.extend('defaults', { auto: true }, ({ client }) => {
  answerAgentsQuestion(false);
  mockRunInstall.mockResolvedValue({ ok: true });
  mockIsUnknownToCanva.mockResolvedValue(false);
  mockExistsSync.mockImplementation(isAppManifest);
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
  mockBackgroundLoginLink,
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
  mockIsUnknownToCanva,
} = vi.hoisted(() => ({
  mockPerformLogin: vi.fn(),
  mockBackgroundLoginLink: vi.fn(),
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
  mockIsUnknownToCanva: vi.fn(),
}));

vi.mock('../auth/token-store.js', () => tokenStore);

vi.mock('../auth/background-login.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth/background-login.js')>()),
  backgroundLoginLink: mockBackgroundLoginLink,
}));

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

vi.mock('../lib/canva-app.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../lib/canva-app.js')>()),
  isUnknownToCanva: mockIsUnknownToCanva,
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
 * A real app folder, holding only its package.json, as the working directory, with the file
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
  fs.writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'my-app' }));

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
    expect(client.createApiKey).toHaveBeenCalledWith('AAFtest', KEY_NAME);
    expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
      'AAFtest',
      'cnup_full_key_123',
      'apikey_full',
    );
    expect(mockMkdirSync).toHaveBeenCalledWith(expect.stringContaining('canup/actions'), {
      recursive: true,
    });
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'AAFtest' });
    expect(output.success).toHaveBeenCalledWith('App linked to CanUp');
    expect(output.label).toHaveBeenCalledWith('App ID', 'AAFtest');
  });

  describe('an app whose key this computer already keeps, linked in another folder', () => {
    test('shares the key the other folder uses, so logout can still revoke it', async ({
      output,
    }) => {
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      client.listApps.mockResolvedValue([{ id: 'AAFmine', name: 'Mine', stripeConnected: false }]);
      tokenStore.loadApiKey.mockReturnValue('cnup_kept_key');
      client.getAppInfo.mockResolvedValue({ id: 'AAFmine', name: 'Mine' });

      await runInit(['--app-id', 'AAFmine', '--name', 'Mine']);

      expect(vi.mocked(CanupClient)).toHaveBeenCalledWith({ token: 'cnup_kept_key' });
      expect(client.createApiKey).not.toHaveBeenCalled();
      expect(tokenStore.saveApiKey).not.toHaveBeenCalled();
      expect(output.success).toHaveBeenCalledWith('App linked to CanUp');
      expect(output.label).toHaveBeenCalledWith(
        'API Key',
        'the one this computer already keeps for this app (in ~/.canup)',
      );
    });

    test('a kept key CanUp no longer accepts is replaced by a new one, named for this computer', async () => {
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      client.listApps.mockResolvedValue([{ id: 'AAFmine', name: 'Mine', stripeConnected: false }]);
      tokenStore.loadApiKey.mockReturnValue('cnup_revoked_key');
      client.getAppInfo.mockRejectedValue(new CanupError('UNAUTHENTICATED', 'Unauthorized', 401));
      client.createApiKey.mockResolvedValue({
        id: 'apikey_new',
        key: 'cnup_new',
        prefix: 'cnup_ne',
      });

      await runInit(['--app-id', 'AAFmine', '--name', 'Mine']);

      expect(client.createApiKey).toHaveBeenCalledExactlyOnceWith('AAFmine', KEY_NAME);
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith('AAFmine', 'cnup_new', 'apikey_new');
    });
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
      expect(output.info).toHaveBeenCalledWith('This app is already linked to CanUp.');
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
      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', KEY_NAME);
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
        'existing-app-id',
        'cnup_new_key',
        'apikey_new',
      );
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this app.');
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

      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', KEY_NAME);
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
        'existing-app-id',
        'cnup_new_key',
        'apikey_new',
      );
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this app.');
      expect(output.info).not.toHaveBeenCalledWith('This app is already linked to CanUp.');
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('logs in first when a key is needed and there is no login', async ({
      output,
      processMocks,
    }) => {
      using _tty = mockIsTTY(true);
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
      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', KEY_NAME);
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
        'existing-app-id',
        'cnup_new_key',
        'apikey_new',
      );
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this app.');
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('creates nothing when the login fails', async ({ output, processMocks }) => {
      using _tty = mockIsTTY(true);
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
      using _tty = mockIsTTY(true);
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue(null);
      mockPerformLogin.mockRejectedValue(new LoginCancelledError());

      await runInit([]);

      expect(output.error).toHaveBeenNthCalledWith(1, 'Login cancelled.');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(client.createApiKey).not.toHaveBeenCalled();
    });

    test('in a CI run, prints only why the login stopped and what works there', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue(null);
      mockBackgroundLoginLink.mockRejectedValue(new LoginNeedsBrowserError());

      await runInit([]);

      expect(output.error).toHaveBeenCalledExactlyOnceWith(new LoginNeedsBrowserError().message);
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(client.createApiKey).not.toHaveBeenCalled();
    });

    test('without a terminal it gives a link that lasts, and waits for nobody', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue(null);
      mockBackgroundLoginLink.mockResolvedValue('https://canup.link/cli/login?port=1');

      await runInit([]);

      const [message] = output.error.mock.calls[0] as [string];
      expect(message).toContain('  https://canup.link/cli/login?port=1\n');
      expect(message).toContain('run the same command again');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(mockPerformLogin).not.toHaveBeenCalled();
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
      expect(client.createApiKey).toHaveBeenLastCalledWith('existing-app-id', KEY_NAME);
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith(
        'existing-app-id',
        'cnup_new_key',
        'apikey_new',
      );
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this app.');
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
      using _cwd = vi.spyOn(process, 'cwd').mockReturnValue(LINKED_PROJECT.projectRoot);
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);

      await runInit(['--app-id', 'other-app-id']);

      expect(output.error).toHaveBeenCalledWith(
        'This folder is linked to app existing-app-id. Remove /fake/project/canup/canup.json to link a different app.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(vi.mocked(CanupClient)).not.toHaveBeenCalled();
      expect(mockPerformLogin).not.toHaveBeenCalled();
    });

    // A monorepo can hold several Canva apps, each with its own canup/ folder;
    // the nearest one wins, so a subfolder can be linked on its own.
    test('in a subfolder, a different --app-id links the subfolder on its own', async ({
      output,
      processMocks,
    }) => {
      using _cwd = vi.spyOn(process, 'cwd').mockReturnValue('/fake/project/apps/second');
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      mockExistsSync.mockImplementation(
        (path: string) => path === '/fake/project/apps/second/package.json',
      );
      mockReadFileSync.mockReturnValue('{"name":"second"}');
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      client.registerApp.mockResolvedValue({ id: 'other-app-id', name: 'Second' });

      await runInit(['--app-id', 'other-app-id', '--name', 'Second']);

      expect(client.registerApp).toHaveBeenCalledWith('other-app-id', 'Second');
      expect(mockSaveProjectConfig).toHaveBeenCalledWith('/fake/project/apps/second', {
        appId: 'other-app-id',
      });
      expect(output.info).toHaveBeenCalledWith(
        'The folder /fake/project stays linked to app existing-app-id.',
      );
      expect(output.error).not.toHaveBeenCalled();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('in a subfolder without --app-id, says which project it is part of', async ({
      output,
    }) => {
      using _cwd = vi.spyOn(process, 'cwd').mockReturnValue('/fake/project/apps/second');
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue('cnup_project_key');

      await runInit([]);

      expect(output.info).toHaveBeenCalledWith(
        'This folder is inside the CanUp app in /fake/project.',
      );
      expect(output.hint).toHaveBeenCalledWith(
        'To link this folder to another app on its own, run `npx @canup/cli init --app-id <Canva App ID>` here.',
      );
      expect(client.getAppInfo).toHaveBeenCalledWith('existing-app-id');
      expect(client.registerApp).not.toHaveBeenCalled();
    });

    test('checks the project key when --app-id matches the linked app', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue('cnup_project_key');

      await runInit(['--app-id', 'existing-app-id']);

      expect(client.getAppInfo).toHaveBeenCalledWith('existing-app-id');
      expect(output.info).toHaveBeenCalledWith('This app is already linked to CanUp.');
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
      mockExistsSync.mockImplementation(isAppManifestOrEnv);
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
      {
        name: "the address of the app's page in the Developer Portal",
        env: 'CANVA_APP_ID=https://www.canva.com/developers/apps/AAFdetected/configuration\n',
      },
    ])('is taken from $name', async ({ env }, { client, output }) => {
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);
      mockExistsSync.mockImplementation(isAppManifestOrEnv);
      mockReadFileSync.mockReturnValue(env);

      await runInit(['--name', 'Test App']);

      expect(output.info).toHaveBeenCalledWith('Detected Canva App ID from .env: AAFdetected');
      expect(client.registerApp).toHaveBeenCalledWith('AAFdetected', 'Test App');
    });

    test('a value that is not a Canva App ID is refused before logging in', async ({
      output,
      processMocks,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(null);
      mockExistsSync.mockImplementation(isAppManifestOrEnv);
      mockReadFileSync.mockReturnValue('CANVA_APP_ID=https://example.com/my-app\n');

      await runInit(['--name', 'Test App']);

      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        `CANVA_APP_ID in .env: "https://example.com/my-app" is not a Canva App ID: it has 1 to 46 letters, digits, hyphens or underscores. Copy it from Canva's Developer Portal, under Your apps, or paste the address of the app's page.`,
      );
      expect(processMocks.exit).toHaveBeenCalledWith(2);
      expect(mockPerformLogin).not.toHaveBeenCalled();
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
        expect(text).toContain('node_modules/@canup/ui/docs/');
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
        expect(output.success).toHaveBeenCalledWith('App linked to CanUp');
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

    // Run outside the app's folder (a home folder, a monorepo's parent), init
    // would register the app and leave canup/ where the app can't use it, so
    // it stops before logging in or registering anything.
    testInProjectDir(
      'outside an app folder, registers nothing, writes nothing and says where to run it',
      async ({ projectDir, client, output, processMocks }) => {
        rmSync(join(projectDir, 'package.json'));
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        projectConfig.loadProjectConfig.mockReturnValue(null);

        await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

        expect(output.error).toHaveBeenCalledExactlyOnceWith(
          "No package.json here. Run `npx @canup/cli init` in your Canva app's folder.",
        );
        expect(processMocks.exit).toHaveBeenCalledWith(2);
        expect(client.registerApp).not.toHaveBeenCalled();
        expect(client.createApiKey).not.toHaveBeenCalled();
        expect(mockPerformLogin).not.toHaveBeenCalled();
        expect(mockSaveProjectConfig).not.toHaveBeenCalled();
        expect(await readdir(projectDir)).toEqual([]);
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
    using _tty = mockIsTTY(true);
    answerAgentsQuestion(false);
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
    mockExistsSync.mockImplementation(isAppManifestOrEnv);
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
    expect(client.createApiKey).toHaveBeenCalledWith('AAFexist1', KEY_NAME);
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'AAFexist1' });
    expect(output.success).toHaveBeenCalledWith('App linked to CanUp');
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
      '2. This app has 1 deployed action. Run `npx @canup/cli pull` to download them.',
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
    expect(output.hint).toHaveBeenCalledWith(expect.stringMatching(/^2\. Create an action/));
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

    mockExistsSync.mockImplementation(isAppManifestOrEnv);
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

  test('the Canva App ID question asks again for an empty, wrong or unknown answer, and takes a pasted Portal address', async ({
    client,
  }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([
      { id: 'AAFmine', name: 'Mine', stripeConnected: false } as never,
    ]);
    client.registerApp.mockResolvedValue({ id: 'AAFpasted', name: 'Test App' });
    mockSelect.mockResolvedValue('__other__');
    mockInput.mockResolvedValue('https://www.canva.com/developers/apps/AAFpasted');
    mockIsUnknownToCanva.mockImplementation((id: string) => Promise.resolve(id === 'AAFtypo'));

    await runInit(['--name', 'Test App']);

    const [{ validate }] = mockInput.mock.calls[0] as [
      { validate: (v: string) => Promise<string | true> },
    ];
    expect(await validate('   ')).toBe(
      "Enter your app's Canva App ID, or paste the address of its page in the Developer Portal.",
    );
    expect(await validate('not an id')).toMatch(/^"not an id" is not a Canva App ID: /);
    expect(await validate('AAFtypo')).toBe(
      "Canva has no app with the ID 'AAFtypo'. Copy it again from the Developer Portal.",
    );
    expect(await validate('https://www.canva.com/developers/apps/AAFpasted')).toBe(true);
    expect(client.registerApp).toHaveBeenCalledWith('AAFpasted', 'Test App');
    // Canva was asked once for each new ID, not again before registering it.
    expect(mockIsUnknownToCanva.mock.calls).toEqual([['AAFtypo'], ['AAFpasted']]);
  });

  test("--app-id takes the address of the app's page in the Developer Portal", async () => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([]);
    client.registerApp.mockResolvedValue({ id: 'AAFpasted', name: 'Test App' });

    await runInit([
      '--app-id',
      'https://www.canva.com/developers/apps/AAFpasted/configuration',
      '--name',
      'Test App',
    ]);

    expect(client.registerApp).toHaveBeenCalledWith('AAFpasted', 'Test App');
  });

  test.for([
    [
      ['--app-id', 'my app', '--name', 'Test App'],
      `"my app" is not a Canva App ID: it has 1 to 46 letters, digits, hyphens or underscores. Copy it from Canva's Developer Portal, under Your apps, or paste the address of the app's page.`,
    ],
    [
      ['--app-id', 'AAFtest', '--name', 'x'.repeat(121)],
      'An app name can have at most 120 characters; this one has 121.',
    ],
  ] as const)(
    'a wrong ID or name is refused before logging in: %s',
    async ([args, message], { output, processMocks }) => {
      projectConfig.loadProjectConfig.mockReturnValue(null);

      await runInit([...args]);

      expect(output.error).toHaveBeenCalledExactlyOnceWith(message);
      expect(processMocks.exit).toHaveBeenCalledWith(2);
      expect(mockPerformLogin).not.toHaveBeenCalled();
      expect(client.registerApp).not.toHaveBeenCalled();
    },
  );

  test('an app Canva does not have is refused before asking to register it', async ({
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([]);
    mockIsUnknownToCanva.mockResolvedValue(true);

    await runInit(['--app-id', 'AAFnope', '--name', 'Test App']);

    expect(mockIsUnknownToCanva).toHaveBeenCalledWith('AAFnope');
    expect(output.error.mock.calls[0]).toEqual([
      "Canva has no app with the ID 'AAFnope'. Copy it again from the Developer Portal.",
    ]);
    expect(processMocks.exit).toHaveBeenCalledWith(1);
    expect(mockConfirm.mock.calls.filter(([question]) => isRegisterQuestion(question))).toEqual([]);
    expect(client.registerApp).not.toHaveBeenCalled();
  });

  test('the name question refuses a name over 120 characters', async () => {
    using _tty = mockIsTTY(true);
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([]);
    client.registerApp.mockResolvedValue({ id: 'AAFprompt', name: 'Prompted Name' });
    mockInput.mockResolvedValue('Prompted Name');

    await runInit(['--app-id', 'AAFprompt']);

    const [{ validate }] = mockInput.mock.calls[0] as [{ validate: (v: string) => string | true }];
    expect(validate('x'.repeat(121))).toBe(
      'An app name can have at most 120 characters; this one has 121.',
    );
    expect(validate('  ')).toBe('Enter a name for the app.');
    expect(validate('Prompted Name')).toBe(true);
  });

  testInProjectDir(
    'prints that the app is linked first, then the hints, ending with the numbered next steps',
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
        'success: App linked to CanUp',
        'info: Added a CanUp note to AGENTS.md for coding agents',
        'hint: To leave agent files alone, run init with --no-agents-md.',
        'hint: Add the canup/ folder to your git repository.',
        'info: Next steps:',
        'hint: 1. Create an action: `npx @canup/cli actions new <name>`. Add `--language typescript` (or javascript, or python) when its code should run on CanUp.',
        'hint: 2. Add <ActionButton> and <SubscriptionStatus> from @canup/ui to your app.',
        'hint: 3. Connect Stripe: `npx @canup/cli stripe connect`',
        'hint: 4. Create a paid plan in the dashboard: https://canup.link/apps/AAFtest12345/plans',
        'info: Before you go live:',
        "hint: 1. Set your app's icon, shown when your users pay: `npx @canup/cli icon <file>`",
        "hint: 2. In Canva's Developer Portal, set your app's uninstall endpoint to https://canup.link/canva/uninstall",
        'hint: 3. Turn on real payments in the dashboard: https://canup.link/apps/AAFtest12345/config/stripe',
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
      expect(output.success).toHaveBeenCalledWith('App linked to CanUp');
    });

    test('looks the account up behind a spinner that names it, before asking', async ({
      spinner,
    }) => {
      using _tty = mockIsTTY(true);
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
      projectConfig.loadProjectConfig.mockReturnValue(null);

      await runInit(['--app-id', 'AAFnew', '--name', 'Caption Studio']);

      // The Canva check comes first, then the account lookup.
      expect(spinner.createSpinner.mock.calls).toEqual([
        ['Checking the app ID with Canva...'],
        ['Checking your CanUp account...'],
      ]);
      const started = spinner.createSpinner.mock.results[1].value as { succeed: Mock };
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

      const started = spinner.createSpinner.mock.results[1].value as { fail: Mock };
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
      expect(client.createApiKey).toHaveBeenCalledWith('AAFmine', KEY_NAME);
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

      expect(output.info).toHaveBeenCalledWith('This app is already linked to CanUp.');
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
      'without a terminal, an app already in the account keeps its name and needs no --name',
      async ({ client, output, processMocks }) => {
        using _tty = mockIsTTY(false);
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        client.listApps.mockResolvedValue([
          { id: 'AAFother', name: 'Other App', stripeConnected: false } as never,
        ]);

        await runInit(['--app-id', 'AAFother']);

        expect(output.error).not.toHaveBeenCalled();
        expect(processMocks.exit).not.toHaveBeenCalled();
        expect(client.registerApp).not.toHaveBeenCalled();
        expect(client.createApiKey).toHaveBeenCalledOnce();
      },
    );

    canvaTest(
      'without a terminal, logged in, an app to register that Canva does not list needs --name',
      async ({ client, output, processMocks }) => {
        using _tty = mockIsTTY(false);
        tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
        client.listApps.mockResolvedValue([]);

        await runInit(['--app-id', 'AAFother']);

        expect(output.error).toHaveBeenCalledExactlyOnceWith(
          expect.stringContaining('Pass it with --name'),
        );
        expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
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

  test('the dashboard and uninstall addresses in the go-live steps follow CANUP_URL', async ({
    output,
  }) => {
    vi.stubEnv('CANUP_URL', 'http://localhost:3000');
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    await runInit(['--app-id', 'AAFtest', '--name', 'Test App']);

    expect(output.hint).toHaveBeenCalledWith(
      "2. In Canva's Developer Portal, set your app's uninstall endpoint to http://localhost:3000/canva/uninstall",
    );
    expect(output.hint).toHaveBeenLastCalledWith(
      '3. Turn on real payments in the dashboard: http://localhost:3000/apps/AAFtest12345/config/stripe',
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

describe('missingUiCommand', () => {
  const installedIn = (...paths: string[]) => {
    mockExistsSync.mockImplementation((path: string) => paths.includes(path));
  };
  const UI_MANIFEST = 'node_modules/@canup/ui/package.json';

  test.for([
    ['in the app', `/repo/app/${UI_MANIFEST}`],
    ['above it, as in a workspace', `/repo/${UI_MANIFEST}`],
  ])('is null when it is installed %s', async ([, path]) => {
    installedIn(path);
    const { missingUiCommand } = await import('./init.js');
    expect(missingUiCommand('/repo/app')).toBeNull();
  });

  test("with Yarn's Plug'n'Play, is null only when package.json lists it", async () => {
    installedIn('/repo/.pnp.cjs');
    const { missingUiCommand } = await import('./init.js');
    mockReadFileSync.mockReturnValue('{}');
    expect(missingUiCommand('/repo/app')).not.toBeNull();
    mockReadFileSync.mockReturnValue('{"dependencies":{"@canup/ui":"^0.3.0"}}');
    expect(missingUiCommand('/repo/app')).toBeNull();
  });

  test('adds it, or installs what package.json already lists', async () => {
    installedIn();
    const { missingUiCommand } = await import('./init.js');
    mockReadFileSync.mockReturnValue('{}');
    expect(missingUiCommand('/repo/app')).toBe('npm install @canup/ui');
    mockReadFileSync.mockReturnValue('{"dependencies":{"@canup/ui":"^0.3.0"}}');
    expect(missingUiCommand('/repo/app')).toBe('npm install');
  });
});
