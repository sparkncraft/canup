import { hostname } from 'node:os';
import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, client, spinner, tokenStore } from '#test/fixtures.js';
import { readmeCommandDescription } from '#test/workspace.js';
import { CanupClient } from '../api-client.js';

const { mockForgetBackgroundLogin } = vi.hoisted(() => ({ mockForgetBackgroundLogin: vi.fn() }));

vi.mock('../auth/background-login.js', () => ({
  forgetBackgroundLogin: mockForgetBackgroundLogin,
}));

vi.mock('../auth/token-store.js', () => tokenStore);

vi.mock('../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../ui/output.js', () => output);

vi.mock('../ui/spinner.js', () => spinner);

/**
 * The lines logout ended with: the revoke spinner's success, or the plain
 * success line when there was nothing to revoke.
 */
function loggedOutLines(): string[] {
  const spinnerLines = spinner.createSpinner.mock.results.flatMap(
    ({ value }) => (value as { succeed: { mock: { calls: string[][] } } }).succeed.mock.calls,
  );
  return [...output.success.mock.calls, ...spinnerLines].map(([line]) => line as string);
}

describe('logout command', () => {
  test('the logout description matches the README', async () => {
    const { Command } = await import('commander');
    const { registerLogoutCommand } = await import('../commands/logout.js');
    const program = new Command();
    registerLogoutCommand(program);

    expect(program.commands[0].description()).toBe(readmeCommandDescription('logout'));
  });

  test('happy path: revokes user key then clears credentials', async ({ output: o, client: c }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.revokeUserKey.mockResolvedValue(undefined);

    const { Command } = await import('commander');
    const { registerLogoutCommand } = await import('../commands/logout.js');

    const program = new Command();
    registerLogoutCommand(program);

    await program.parseAsync(['logout'], { from: 'user' });

    expect(c.revokeUserKey).toHaveBeenCalledWith('apikey_x', expect.any(Object));
    expect(tokenStore.clearCredentials).toHaveBeenCalled();
    expect(loggedOutLines()).toEqual(['Logged out.']);
  });

  test('no credentials: skips revoke, clears, prints, exits 0', async ({
    output: o,
    client: c,
    processMocks,
  }) => {
    tokenStore.loadCredentials.mockReturnValue(null);

    const { Command } = await import('commander');
    const { registerLogoutCommand } = await import('../commands/logout.js');

    const program = new Command();
    registerLogoutCommand(program);

    await program.parseAsync(['logout'], { from: 'user' });

    expect(c.revokeUserKey).not.toHaveBeenCalled();
    expect(tokenStore.clearCredentials).toHaveBeenCalled();
    expect(loggedOutLines()).toEqual(['Logged out.']);
    expect(processMocks.exit).not.toHaveBeenCalled();
    // A sign-in still open in the browser must not log this machine in again.
    expect(mockForgetBackgroundLogin).toHaveBeenCalledOnce();
  });

  test('revoke throws: still clears, still prints success', async ({ output: o, client: c }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.revokeUserKey.mockRejectedValue(new Error('Network down'));

    const { Command } = await import('commander');
    const { registerLogoutCommand } = await import('../commands/logout.js');

    const program = new Command();
    registerLogoutCommand(program);

    await program.parseAsync(['logout'], { from: 'user' });

    expect(tokenStore.clearCredentials).toHaveBeenCalled();
    expect(loggedOutLines()).toEqual(['Logged out.']);
  });

  test('revoke times out (AbortError): still clears, still prints success', async ({
    output: o,
    client: c,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    const err = new Error('aborted') as Error & { name: string };
    err.name = 'AbortError';
    c.revokeUserKey.mockRejectedValue(err);

    const { Command } = await import('commander');
    const { registerLogoutCommand } = await import('../commands/logout.js');

    const program = new Command();
    registerLogoutCommand(program);

    await program.parseAsync(['logout'], { from: 'user' });

    expect(tokenStore.clearCredentials).toHaveBeenCalled();
    expect(loggedOutLines()).toEqual(['Logged out.']);
  });

  test.for([
    [1, '1 app'],
    [2, '2 apps'],
  ] as const)(
    'revokes every project key with that key, deletes them, and prints the count (%i)',
    async ([count, apps], { output: o, client: c }) => {
      tokenStore.loadCredentials.mockReturnValue(null);
      tokenStore.loadProjectKeys.mockReturnValue({
        keys: Array.from({ length: count }, (_, i) => ({
          appId: `app-${i}`,
          apiKey: `cnup_project_${i}`,
          keyId: `apikey_${i}`,
        })),
        unreadableAppIds: [],
      });

      await runLogout();

      for (let i = 0; i < count; i++) {
        expect(vi.mocked(CanupClient)).toHaveBeenCalledWith({ token: `cnup_project_${i}` });
        expect(c.revokeAppKey).toHaveBeenCalledWith(`app-${i}`, `apikey_${i}`, {
          signal: expect.any(AbortSignal),
        });
      }
      expect(tokenStore.clearApiKeys).toHaveBeenCalledOnce();
      expect(loggedOutLines()).toEqual([
        `Logged out. Revoked the app keys for ${apps} and removed them from this machine.`,
      ]);
      expect(o.warn).not.toHaveBeenCalled();
    },
  );

  test('a project key already revoked or gone (401, 404) counts as revoked', async ({
    output: o,
    client: c,
  }) => {
    tokenStore.loadCredentials.mockReturnValue(null);
    tokenStore.loadProjectKeys.mockReturnValue({
      keys: [
        { appId: 'app-a', apiKey: 'cnup_a', keyId: 'apikey_a' },
        { appId: 'app-b', apiKey: 'cnup_b', keyId: 'apikey_b' },
      ],
      unreadableAppIds: [],
    });
    c.revokeAppKey
      .mockRejectedValueOnce(new CanupError('UNAUTHENTICATED', 'Invalid API key.', 401))
      .mockRejectedValueOnce(new CanupError('APP_NOT_FOUND', 'App not found', 404));

    await runLogout();

    expect(loggedOutLines()).toEqual([
      'Logged out. Revoked the app keys for 2 apps and removed them from this machine.',
    ]);
    expect(o.warn).not.toHaveBeenCalled();
  });

  test('a project key that cannot be revoked is still removed, and named with where to revoke it', async ({
    output: o,
    client: c,
  }) => {
    tokenStore.loadCredentials.mockReturnValue(null);
    tokenStore.loadProjectKeys.mockReturnValue({
      keys: [{ appId: 'app-a', apiKey: 'cnup_a', keyId: 'apikey_a' }],
      unreadableAppIds: [],
    });
    c.revokeAppKey.mockRejectedValue(
      new CanupError('TRANSPORT_ERROR', "Couldn't reach localhost:59999 (ECONNREFUSED)."),
    );

    await runLogout();

    expect(tokenStore.clearApiKeys).toHaveBeenCalledOnce();
    expect(loggedOutLines()).toEqual([
      'Logged out. Removed the app keys for 1 app from this machine.',
    ]);
    expect(o.warn).toHaveBeenCalledExactlyOnceWith(
      "Could not revoke the key for app app-a: Couldn't reach localhost:59999 (ECONNREFUSED).",
    );
    expect(o.hint).toHaveBeenCalledExactlyOnceWith(
      'Revoke it in the dashboard under Config, API keys.',
    );
  });

  test('a project key saved without its id is removed and named, without a revoke request', async ({
    output: o,
    client: c,
  }) => {
    tokenStore.loadCredentials.mockReturnValue(null);
    tokenStore.loadProjectKeys.mockReturnValue({
      keys: [{ appId: 'app-old', apiKey: 'cnup_old' }],
      unreadableAppIds: [],
    });

    await runLogout();

    expect(c.revokeAppKey).not.toHaveBeenCalled();
    expect(tokenStore.clearApiKeys).toHaveBeenCalledOnce();
    expect(o.warn).toHaveBeenCalledExactlyOnceWith(
      'Could not revoke the key for app app-old: it was saved without its id by an older CLI.',
    );
  });

  test('no project keys: the removal clause is omitted', async ({ output: o }) => {
    tokenStore.loadCredentials.mockReturnValue(null);
    tokenStore.loadProjectKeys.mockReturnValue({ keys: [], unreadableAppIds: [] });

    await runLogout();

    expect(loggedOutLines()).toEqual(['Logged out.']);
  });

  test('a failed user-key revoke still clears everything and prints the warning naming the key', async ({
    output: o,
    client: c,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({
      userKey: 'cnup_x',
      keyId: 'apikey_x',
      savedAt: '2026-12-07T23:30:00.000Z',
    });
    tokenStore.loadProjectKeys.mockReturnValue({
      keys: [{ appId: 'app-a', apiKey: 'cnup_a', keyId: 'apikey_a' }],
      unreadableAppIds: [],
    });
    c.revokeUserKey.mockRejectedValue(
      new CanupError('TRANSPORT_ERROR', "Couldn't reach localhost:59999 (ECONNREFUSED)."),
    );

    await runLogout();

    expect(tokenStore.clearCredentials).toHaveBeenCalled();
    expect(tokenStore.clearApiKeys).toHaveBeenCalled();
    expect(loggedOutLines()).toEqual([expect.stringMatching(/^Logged out\. Revoked/)]);
    expect(o.warn).toHaveBeenCalledExactlyOnceWith(
      "Could not revoke this machine's key on the server: Couldn't reach localhost:59999 (ECONNREFUSED).",
    );
    expect(o.hint).toHaveBeenCalledExactlyOnceWith(
      `Revoke "CanUp CLI on ${hostname()} (2026-12-07)" in Account, API keys.`,
    );
  });

  test('credentials saved without a date: the hint names the key without one', async ({
    output: o,
    client: c,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.revokeUserKey.mockRejectedValue(new Error('Network down'));

    await runLogout();

    expect(o.hint).toHaveBeenCalledExactlyOnceWith(
      `Revoke "CanUp CLI on ${hostname()}" in Account, API keys.`,
    );
  });

  test('a successful revoke prints no warning', async ({ output: o, client: c }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.revokeUserKey.mockResolvedValue(undefined);

    await runLogout();

    expect(o.warn).not.toHaveBeenCalled();
    expect(o.hint).not.toHaveBeenCalled();
  });

  test('a key already revoked in the dashboard (401) logs out with no warning', async ({
    output: o,
    client: c,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.revokeUserKey.mockRejectedValue(new CanupError('UNAUTHENTICATED', 'Invalid API key.', 401));

    await runLogout();

    expect(tokenStore.clearCredentials).toHaveBeenCalled();
    expect(loggedOutLines()).toEqual(['Logged out.']);
    expect(o.warn).not.toHaveBeenCalled();
    expect(o.hint).not.toHaveBeenCalled();
  });

  test('the revokes run behind a spinner that ends with the logout line', async ({
    client: c,
    spinner: sp,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.revokeUserKey.mockResolvedValue(undefined);

    await runLogout();

    expect(sp.createSpinner).toHaveBeenCalledExactlyOnceWith(
      'Revoking the keys stored on this machine...',
    );
    expect(loggedOutLines()).toEqual(['Logged out.']);
  });

  test('nothing stored: no spinner, just the logout line', async ({ spinner: sp }) => {
    tokenStore.loadCredentials.mockReturnValue(null);

    await runLogout();

    expect(sp.createSpinner).not.toHaveBeenCalled();
    expect(loggedOutLines()).toEqual(['Logged out.']);
  });

  test('a key file that cannot be read is removed and named by its app, with where to revoke it', async ({
    output: o,
    client: c,
  }) => {
    tokenStore.loadCredentials.mockReturnValue(null);
    tokenStore.loadProjectKeys.mockReturnValue({
      keys: [{ appId: 'app-a', apiKey: 'cnup_a', keyId: 'apikey_a' }],
      unreadableAppIds: ['app-broken'],
    });

    await runLogout();

    expect(c.revokeAppKey).toHaveBeenCalledOnce();
    expect(tokenStore.clearApiKeys).toHaveBeenCalledOnce();
    expect(loggedOutLines()).toEqual([
      'Logged out. Removed the app keys for 2 apps from this machine.',
    ]);
    expect(o.warn).toHaveBeenCalledExactlyOnceWith(
      'Could not read the key stored for app app-broken, so it was not revoked.',
    );
    expect(o.hint).toHaveBeenCalledExactlyOnceWith(
      'Revoke it in the dashboard under Config, API keys.',
    );
  });
});

async function runLogout(): Promise<void> {
  const { Command } = await import('commander');
  const { registerLogoutCommand } = await import('../commands/logout.js');
  const program = new Command();
  registerLogoutCommand(program);
  await program.parseAsync(['logout'], { from: 'user' });
}
