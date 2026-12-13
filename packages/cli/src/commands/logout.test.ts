import { hostname } from 'node:os';
import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, client, tokenStore } from '#test/fixtures.js';
import { readmeCommandDescription } from '#test/workspace.js';

vi.mock('../auth/token-store.js', () => tokenStore);

vi.mock('../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../ui/output.js', () => output);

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
    expect(o.success).toHaveBeenCalledWith('Logged out.');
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
    expect(o.success).toHaveBeenCalledWith('Logged out.');
    expect(processMocks.exit).not.toHaveBeenCalled();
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
    expect(o.success).toHaveBeenCalledWith('Logged out.');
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
    expect(o.success).toHaveBeenCalledWith('Logged out.');
  });

  test.for([
    [1, '1 app'],
    [2, '2 apps'],
  ] as const)(
    'deletes every project key and prints the count (%i)',
    async ([count, apps], { output: o }) => {
      tokenStore.loadCredentials.mockReturnValue(null);
      tokenStore.clearApiKeys.mockReturnValue(Array.from({ length: count }, (_, i) => `app-${i}`));

      await runLogout();

      expect(tokenStore.clearApiKeys).toHaveBeenCalledOnce();
      expect(o.success).toHaveBeenCalledExactlyOnceWith(
        `Logged out. Removed project keys for ${apps} from this machine; they stay valid until revoked in the dashboard (Config, API keys).`,
      );
    },
  );

  test('no project keys: the removal clause is omitted', async ({ output: o }) => {
    tokenStore.loadCredentials.mockReturnValue(null);
    tokenStore.clearApiKeys.mockReturnValue([]);

    await runLogout();

    expect(o.success).toHaveBeenCalledExactlyOnceWith('Logged out.');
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
    tokenStore.clearApiKeys.mockReturnValue(['app-a']);
    c.revokeUserKey.mockRejectedValue(
      new CanupError('TRANSPORT_ERROR', "Couldn't reach localhost:59999 (ECONNREFUSED)."),
    );

    await runLogout();

    expect(tokenStore.clearCredentials).toHaveBeenCalled();
    expect(tokenStore.clearApiKeys).toHaveBeenCalled();
    expect(o.success).toHaveBeenCalledWith(expect.stringMatching(/^Logged out\. Removed/));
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
    expect(o.success).toHaveBeenCalledExactlyOnceWith('Logged out.');
    expect(o.warn).not.toHaveBeenCalled();
    expect(o.hint).not.toHaveBeenCalled();
  });
});

async function runLogout(): Promise<void> {
  const { Command } = await import('commander');
  const { registerLogoutCommand } = await import('../commands/logout.js');
  const program = new Command();
  registerLogoutCommand(program);
  await program.parseAsync(['logout'], { from: 'user' });
}
