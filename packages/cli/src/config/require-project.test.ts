import { describe, test, expect, vi } from 'vitest';

const { mockLoadProjectConfig } = vi.hoisted(() => ({ mockLoadProjectConfig: vi.fn() }));
const { mockLoadApiKey, mockLoadCredentials } = vi.hoisted(() => ({
  mockLoadApiKey: vi.fn(),
  mockLoadCredentials: vi.fn(),
}));
const { mockError, mockHint } = vi.hoisted(() => ({ mockError: vi.fn(), mockHint: vi.fn() }));
const { mockCanupClient, fakeClient } = vi.hoisted(() => {
  const fakeClient = {};
  return {
    mockCanupClient: vi.fn(function () {
      return fakeClient;
    }),
    fakeClient,
  };
});

vi.mock('./project-config.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./project-config.js')>()),
  loadProjectConfig: mockLoadProjectConfig,
}));
vi.mock('../auth/token-store.js', () => ({
  loadApiKey: mockLoadApiKey,
  loadCredentials: mockLoadCredentials,
}));
vi.mock('../ui/output.js', () => ({ error: mockError, hint: mockHint }));
vi.mock('../api-client.js', () => ({ CanupClient: mockCanupClient }));

import { InvalidProjectConfigError } from './project-config.js';
import { requireAccountClient, requireProject, requireClient } from './require-project.js';

describe('requireProject', () => {
  test('exits with 1 when no project config is found', () => {
    using exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    mockLoadProjectConfig.mockReturnValue(null);

    expect(() => requireProject()).toThrow('process.exit');
    expect(mockError).toHaveBeenCalledWith(expect.stringContaining('No CanUp project'));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  test('a broken canup.json names the file instead of saying no project', () => {
    using exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    mockLoadProjectConfig.mockImplementation(() => {
      throw new InvalidProjectConfigError('/root/canup/canup.json', 'expected a JSON object');
    });

    expect(() => requireProject()).toThrow('process.exit');
    expect(mockError).toHaveBeenCalledExactlyOnceWith(
      '/root/canup/canup.json is not valid: expected a JSON object.',
    );
    expect(mockHint).toHaveBeenCalledExactlyOnceWith(
      'Fix the file, or delete it and run `npx @canup/cli init`.',
    );
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  test('any other failure to load the config is rethrown', () => {
    const failure = new Error('EACCES: permission denied');
    mockLoadProjectConfig.mockImplementation(() => {
      throw failure;
    });

    expect(() => requireProject()).toThrow(failure);
    expect(mockError).not.toHaveBeenCalled();
  });

  test('exits with 1 when no API key is found', () => {
    using exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    mockLoadProjectConfig.mockReturnValue({
      config: { appId: 'app-1' },
      projectRoot: '/root',
      canupDir: '/root/canup',
    });
    mockLoadApiKey.mockReturnValue(null);

    expect(() => requireProject()).toThrow('process.exit');
    expect(mockError).toHaveBeenCalledWith(expect.stringContaining('No API key'));
    expect(exitSpy).toHaveBeenCalledWith(1);
  });

  test('returns config, apiKey, projectRoot, and canupDir when both exist', () => {
    mockLoadProjectConfig.mockReturnValue({
      config: { appId: 'app-1' },
      projectRoot: '/root',
      canupDir: '/root/canup',
    });
    mockLoadApiKey.mockReturnValue('cnup_test_key');

    const result = requireProject();

    expect(result).toEqual({
      config: { appId: 'app-1' },
      apiKey: 'cnup_test_key',
      projectRoot: '/root',
      canupDir: '/root/canup',
    });
  });
});

describe('requireClient', () => {
  test('returns the project plus a client constructed from the API key', () => {
    mockLoadProjectConfig.mockReturnValue({
      config: { appId: 'app-1' },
      projectRoot: '/root',
      canupDir: '/root/canup',
    });
    mockLoadApiKey.mockReturnValue('cnup_test_key');

    const result = requireClient();

    expect(mockCanupClient).toHaveBeenCalledWith({ token: 'cnup_test_key' });
    expect(result).toEqual({
      config: { appId: 'app-1' },
      apiKey: 'cnup_test_key',
      projectRoot: '/root',
      canupDir: '/root/canup',
      client: fakeClient,
    });
  });

  test('exits with 1 (via requireProject) when no project config is found', () => {
    using exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    mockLoadProjectConfig.mockReturnValue(null);

    expect(() => requireClient()).toThrow('process.exit');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});

describe('requireAccountClient', () => {
  test('returns a client built from the user key, not the project key', () => {
    mockLoadProjectConfig.mockReturnValue({
      config: { appId: 'app-1' },
      projectRoot: '/root',
      canupDir: '/root/canup',
    });
    mockLoadApiKey.mockReturnValue('cnup_app_key');
    mockLoadCredentials.mockReturnValue({ userKey: 'cnup_user_key', keyId: 'key-1' });

    const result = requireAccountClient();

    expect(mockCanupClient).toHaveBeenCalledExactlyOnceWith({ token: 'cnup_user_key' });
    expect(result).toEqual({ config: { appId: 'app-1' }, client: fakeClient });
  });

  test('exits with 1 and names `canup login` when nobody is logged in', () => {
    using exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => {
      throw new Error('process.exit');
    });
    mockLoadProjectConfig.mockReturnValue({
      config: { appId: 'app-1' },
      projectRoot: '/root',
      canupDir: '/root/canup',
    });
    mockLoadCredentials.mockReturnValue(null);

    expect(() => requireAccountClient()).toThrow('process.exit');
    expect(mockError).toHaveBeenCalledExactlyOnceWith('Not logged in.');
    expect(mockHint).toHaveBeenCalledExactlyOnceWith('Run `npx @canup/cli login`.');
    expect(exitSpy).toHaveBeenCalledWith(1);
  });
});
