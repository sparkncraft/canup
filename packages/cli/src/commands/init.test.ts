import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, client, tokenStore, projectConfig } from '#test/fixtures.js';
import { CanupClient } from '../api-client.js';
import { LoginCancelledError } from '../auth/oauth-server.js';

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
  mockCreateInterface,
} = vi.hoisted(() => ({
  mockPerformLogin: vi.fn(),
  mockSaveProjectConfig: vi.fn(),
  mockMkdirSync: vi.fn(),
  mockExistsSync: vi.fn().mockReturnValue(false),
  mockReadFileSync: vi.fn(),
  mockWriteFileSync: vi.fn(),
  mockSelect: vi.fn(),
  mockInput: vi.fn(),
  mockCreateInterface: vi.fn(),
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

vi.mock('../config/project-config.js', () => ({
  ...projectConfig,
  saveProjectConfig: mockSaveProjectConfig,
}));

vi.mock('../ui/output.js', () => output);

vi.mock('@inquirer/prompts', () => ({
  select: mockSelect,
  input: mockInput,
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

vi.mock('node:readline/promises', () => ({
  createInterface: mockCreateInterface,
}));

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
    client.createApiKey.mockResolvedValue({ key: 'cnup_full_key_123', prefix: 'cnup_full' });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(client.registerApp).toHaveBeenCalledWith('AAFtest', 'Test App');
    expect(client.createApiKey).toHaveBeenCalledWith('AAFtest', 'canup-cli');
    expect(tokenStore.saveApiKey).toHaveBeenCalledWith('AAFtest', 'cnup_full_key_123');
    expect(mockMkdirSync).toHaveBeenCalledWith(expect.stringContaining('canup/actions'), {
      recursive: true,
    });
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'AAFtest' });
    expect(output.success).toHaveBeenCalledWith('Project initialized');
    expect(output.label).toHaveBeenCalledWith('App ID', 'AAFtest');
  });

  describe('in an already linked project', () => {
    const LINKED_PROJECT = {
      config: { appId: 'existing-app-id' },
      projectRoot: '/fake/project',
      canupDir: '/fake/project/canup',
    };

    async function runInit() {
      const { Command } = await import('commander');
      const { registerInitCommand } = await import('../commands/init.js');

      const program = new Command();
      registerInitCommand(program);

      await program.parseAsync(['init', '--app-id', 'AAFtest'], { from: 'user' });
    }

    test('keeps an accepted project key and reports the project as initialized', async ({
      output,
    }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue('cnup_project_key');

      await runInit();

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
      client.createApiKey.mockResolvedValue({ key: 'cnup_new_key', prefix: 'cnup_new' });

      await runInit();

      expect(client.getAppInfo).not.toHaveBeenCalled();
      expect(vi.mocked(CanupClient)).toHaveBeenCalledWith({ token: 'cnup_user' });
      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', 'canup-cli');
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith('existing-app-id', 'cnup_new_key');
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this project.');
      expect(output.label).toHaveBeenCalledWith('API Key', 'cnup_new...');
      expect(client.registerApp).not.toHaveBeenCalled();
      expect(mockSaveProjectConfig).not.toHaveBeenCalled();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('replaces a key the API rejects', async ({ output, processMocks }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue('cnup_revoked_key');
      tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_user', keyId: 'apikey_user' });
      client.getAppInfo.mockRejectedValue(new CanupError('UNAUTHENTICATED', 'Unauthorized', 401));
      client.createApiKey.mockResolvedValue({ key: 'cnup_new_key', prefix: 'cnup_new' });

      await runInit();

      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', 'canup-cli');
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith('existing-app-id', 'cnup_new_key');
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
      client.createApiKey.mockResolvedValue({ key: 'cnup_new_key', prefix: 'cnup_new' });

      await runInit();

      expect(output.info).toHaveBeenCalledWith('Not logged in. Starting login...');
      expect(mockPerformLogin).toHaveBeenCalledTimes(1);
      expect(vi.mocked(CanupClient)).toHaveBeenCalledWith({ token: 'cnup_fresh' });
      expect(client.createApiKey).toHaveBeenCalledWith('existing-app-id', 'canup-cli');
      expect(tokenStore.saveApiKey).toHaveBeenCalledWith('existing-app-id', 'cnup_new_key');
      expect(output.success).toHaveBeenCalledWith('Created a new API key for this project.');
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('creates nothing when the login fails', async ({ output, processMocks }) => {
      projectConfig.loadProjectConfig.mockReturnValue(LINKED_PROJECT);
      tokenStore.loadApiKey.mockReturnValue(null);
      tokenStore.loadCredentials.mockReturnValue(null);
      mockPerformLogin.mockRejectedValue(new Error('Login timed out'));

      await runInit();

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

      await runInit();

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

        await runInit();

        expect(output.error).toHaveBeenCalledWith(expectedError);
        expect(processMocks.exit).toHaveBeenCalledWith(1);
        expect(client.createApiKey).not.toHaveBeenCalled();
        expect(tokenStore.saveApiKey).not.toHaveBeenCalled();
      },
    );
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
    expect(output.hint).toHaveBeenCalledWith('Run `canup login`.');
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

    expect(output.label).toHaveBeenCalledWith('API Key', 'cnup_mykey...');
    expect(output.hint).toHaveBeenCalledWith('Add the canup/ folder to your git repository.');
  });

  test('shows app picker when user has existing apps and selects one', async ({
    output,
    processMocks,
  }) => {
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
    expect(output.hint).toHaveBeenCalledWith(expect.stringContaining('canup pull'));
  });

  test('skips picker when user has no existing apps', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    client.listApps.mockResolvedValue([]);
    client.registerApp.mockResolvedValue({ id: 'app-new-1' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_new_key', prefix: 'cnup_new' });

    mockCreateInterface.mockReturnValue({
      question: vi.fn().mockResolvedValue('AAFnewapp'),
      close: vi.fn(),
    });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--name', 'Test App'], { from: 'user' });

    expect(client.listApps).toHaveBeenCalled();
    expect(mockSelect).not.toHaveBeenCalled();
    expect(client.registerApp).toHaveBeenCalledWith('AAFnewapp', 'Test App');
  });

  test('app picker "Create a new app" falls through to prompt', async ({
    output,
    processMocks,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);

    client.listApps.mockResolvedValue([
      { id: 'AAFold', name: 'Old App', createdAt: '2026-01-01T00:00:00Z' },
    ]);
    client.registerApp.mockResolvedValue({ id: 'app-brand-new' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    mockSelect.mockResolvedValue('__new__');

    mockCreateInterface.mockReturnValue({
      question: vi.fn().mockResolvedValue('AAFbrandnew'),
      close: vi.fn(),
    });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');

    const program = new Command();
    registerInitCommand(program);

    await program.parseAsync(['init', '--name', 'Test App'], { from: 'user' });

    expect(mockSelect).toHaveBeenCalled();
    expect(client.registerApp).toHaveBeenCalledWith('AAFbrandnew', 'Test App');
    expect(mockSaveProjectConfig).toHaveBeenCalledWith(process.cwd(), { appId: 'app-brand-new' });
  });

  test('does not suggest pull when existing app has no deployed actions', async ({
    output,
    processMocks,
  }) => {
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
    expect(hintCalls).not.toEqual(expect.arrayContaining([expect.stringContaining('canup pull')]));
  });

  test('handles .env read error gracefully', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([]);
    client.registerApp.mockResolvedValue({ id: 'app-new-1' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    mockExistsSync.mockReturnValueOnce(true).mockReturnValue(false);
    mockReadFileSync.mockImplementation(() => {
      throw new Error('EACCES');
    });

    mockCreateInterface.mockReturnValue({
      question: vi.fn().mockResolvedValue('AAFnew'),
      close: vi.fn(),
    });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init', '--name', 'Test App'], { from: 'user' });

    expect(client.registerApp).toHaveBeenCalledWith('AAFnew', 'Test App');
  });

  test('exits when user enters empty Canva App ID', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.listApps.mockResolvedValue([]);

    mockCreateInterface.mockReturnValue({
      question: vi.fn().mockResolvedValue('   '),
      close: vi.fn(),
    });

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Canva App ID is required.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('adds @canup/ui dependency to package.json when not present', async ({
    output,
    processMocks,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({ id: 'app-1' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    mockReadFileSync
      .mockReturnValueOnce(JSON.stringify({ version: '1.0.0' }))
      .mockReturnValueOnce(JSON.stringify({ name: 'my-app', dependencies: {} }));
    mockExistsSync.mockReturnValueOnce(true).mockReturnValue(false);

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(mockWriteFileSync).toHaveBeenCalledWith(
      expect.stringContaining('package.json'),
      expect.stringContaining('"@canup/ui"'),
    );
    expect(output.info).toHaveBeenCalledWith('Added "@canup/ui" to package.json dependencies');
  });

  test('skips adding @canup/ui when already in package.json dependencies', async ({
    output,
    processMocks,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({ id: 'app-1' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    mockReadFileSync
      .mockReturnValueOnce(JSON.stringify({ version: '1.0.0' }))
      .mockReturnValueOnce(
        JSON.stringify({ name: 'my-app', dependencies: { '@canup/ui': '^0.9.0' } }),
      );
    mockExistsSync.mockReturnValueOnce(true).mockReturnValue(false);

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(mockWriteFileSync).not.toHaveBeenCalled();
  });

  test('suggests install command when lockfile is detected', async ({ output, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    projectConfig.loadProjectConfig.mockReturnValue(null);
    client.registerApp.mockResolvedValue({ id: 'app-1' });
    client.createApiKey.mockResolvedValue({ key: 'cnup_k', prefix: 'cnup' });

    mockExistsSync.mockReturnValueOnce(true).mockReturnValue(false);

    const { Command } = await import('commander');
    const { registerInitCommand } = await import('../commands/init.js');
    const program = new Command();
    registerInitCommand(program);
    await program.parseAsync(['init', '--app-id', 'AAFtest', '--name', 'Test App'], {
      from: 'user',
    });

    expect(output.hint).toHaveBeenCalledWith('Run: pnpm install');
  });

  test('prompts for name when --name flag is omitted', async ({ output, processMocks }) => {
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
      expect.objectContaining({ message: expect.stringContaining('name') }),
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
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });
});
