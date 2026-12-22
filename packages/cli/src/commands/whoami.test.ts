import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, client, tokenStore } from '#test/fixtures.js';

vi.mock('../auth/token-store.js', () => tokenStore);

vi.mock('../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

describe('whoami command', () => {
  test('signed out prints the error and the hint through the output helpers', async ({
    processMocks,
  }) => {
    tokenStore.loadCredentials.mockReturnValue(null);
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });

    const { Command } = await import('commander');
    const { registerWhoamiCommand } = await import('../commands/whoami.js');

    const program = new Command();
    registerWhoamiCommand(program);

    await expect(program.parseAsync(['whoami'], { from: 'user' })).rejects.toThrow('process.exit');

    expect(processMocks.error).toHaveBeenCalledTimes(2);
    expect(processMocks.error).toHaveBeenNthCalledWith(1, expect.stringContaining('✗'));
    expect(processMocks.error).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('Not logged in.'),
    );
    expect(processMocks.error).toHaveBeenNthCalledWith(
      2,
      expect.stringContaining('Run `npx @canup/cli login`.'),
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('displays user info when logged in', async ({ client: c, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });

    c.getMe.mockResolvedValue({
      id: '123',
      email: 'dev@example.com',
      name: 'Test User',
      image: null,
      createdAt: '2026-01-15T00:00:00.000Z',
    });

    const { Command } = await import('commander');
    const { registerWhoamiCommand } = await import('../commands/whoami.js');

    const program = new Command();
    program.exitOverride();
    registerWhoamiCommand(program);

    await program.parseAsync(['whoami'], { from: 'user' });

    expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('Test User'));
    expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('dev@example.com'));
  });

  test('prints the member-since date as YYYY-MM-DD', async ({ client: c, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.getMe.mockResolvedValue({
      id: '123',
      email: 'dev@example.com',
      name: 'Test User',
      image: null,
      createdAt: new Date(2026, 0, 15, 12, 0).toISOString(),
    });

    const { Command } = await import('commander');
    const { registerWhoamiCommand } = await import('../commands/whoami.js');
    const program = new Command();
    registerWhoamiCommand(program);
    await program.parseAsync(['whoami'], { from: 'user' });

    expect(processMocks.log).toHaveBeenCalledWith('Member since: 2026-01-15');
  });

  test('displays "(not set)" when user name is null', async ({ client: c, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.getMe.mockResolvedValue({
      id: '123',
      email: 'dev@example.com',
      name: null,
      image: null,
      createdAt: '2026-01-15T00:00:00.000Z',
    });

    const { Command } = await import('commander');
    const { registerWhoamiCommand } = await import('../commands/whoami.js');

    const program = new Command();
    registerWhoamiCommand(program);

    await program.parseAsync(['whoami'], { from: 'user' });

    expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('(not set)'));
  });

  test('handles non-Error thrown value', async ({ client: c, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.getMe.mockRejectedValue('raw error string');

    const { Command } = await import('commander');
    const { registerWhoamiCommand } = await import('../commands/whoami.js');

    const program = new Command();
    registerWhoamiCommand(program);

    await program.parseAsync(['whoami'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledWith(
      expect.stringContaining('Failed to get user info: raw error string'),
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('a failure other than authentication prints one error line through the output helpers', async ({
    client: c,
    processMocks,
  }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });
    c.getMe.mockRejectedValue(
      new CanupError('TRANSPORT_ERROR', "Couldn't reach localhost:59999 (ECONNREFUSED)."),
    );

    const { Command } = await import('commander');
    const { registerWhoamiCommand } = await import('../commands/whoami.js');
    const program = new Command();
    registerWhoamiCommand(program);
    await program.parseAsync(['whoami'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledOnce();
    expect(processMocks.error).toHaveBeenCalledWith(expect.stringContaining('✗'));
    expect(processMocks.error).toHaveBeenCalledWith(
      expect.stringContaining(
        "Failed to get user info: Couldn't reach localhost:59999 (ECONNREFUSED).",
      ),
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('prints not authenticated on 401 error', async ({ client: c, processMocks }) => {
    tokenStore.loadCredentials.mockReturnValue({ userKey: 'cnup_x', keyId: 'apikey_x' });

    const error = new CanupError('UNAUTHENTICATED', 'Invalid or expired session', 401);
    c.getMe.mockRejectedValue(error);

    const { Command } = await import('commander');
    const { registerWhoamiCommand } = await import('../commands/whoami.js');

    const program = new Command();
    registerWhoamiCommand(program);

    await program.parseAsync(['whoami'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledWith(expect.stringContaining('Not authenticated.'));
    expect(processMocks.error).toHaveBeenCalledWith(
      expect.stringContaining('Run `npx @canup/cli login`.'),
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });
});
