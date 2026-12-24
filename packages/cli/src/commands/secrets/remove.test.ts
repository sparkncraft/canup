import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, client, output, project } from '#test/fixtures.js';
import { mockIsTTY } from '#test/mocks/cli.js';

// Mock require-project
vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

// Mock api-client
vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

// Mock output
vi.mock('../../ui/output.js', () => output);

describe('secrets remove command', () => {
  test('removes a secret', async ({ client, output }) => {
    client.deleteSecret.mockResolvedValue({ deleted: 'MY_KEY', synced: true });

    const { Command } = await import('commander');
    const { registerSecretsRemoveAction } = await import('../../commands/secrets/remove.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsRemoveAction(secrets);

    await program.parseAsync(['secrets', 'remove', 'MY_KEY', '--yes'], { from: 'user' });

    expect(client.deleteSecret).toHaveBeenCalledWith('test-app-id', 'MY_KEY');
    expect(output.success).toHaveBeenCalledWith('Removed MY_KEY');
  });

  // Every command group removes things with `remove`; `delete` is kept as another name.
  test('delete is another name for remove', async ({ client, output }) => {
    client.deleteSecret.mockResolvedValue({ deleted: 'MY_KEY', synced: true });

    const { Command } = await import('commander');
    const { registerSecretsRemoveAction } = await import('../../commands/secrets/remove.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsRemoveAction(secrets);

    await program.parseAsync(['secrets', 'delete', 'MY_KEY', '--yes'], { from: 'user' });

    expect(client.deleteSecret).toHaveBeenCalledWith('test-app-id', 'MY_KEY');
    expect(output.success).toHaveBeenCalledWith('Removed MY_KEY');
  });

  test('handles 404 not found', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('SECRET_NOT_FOUND', 'Not found', 404);
    client.deleteSecret.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerSecretsRemoveAction } = await import('../../commands/secrets/remove.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsRemoveAction(secrets);

    await program.parseAsync(['secrets', 'remove', 'MISSING', '--yes'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Secret "MISSING" not found.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles non-404 API error', async ({ client, output, processMocks }) => {
    client.deleteSecret.mockRejectedValue(new Error('Connection timeout'));

    const { Command } = await import('commander');
    const { registerSecretsRemoveAction } = await import('../../commands/secrets/remove.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsRemoveAction(secrets);

    await program.parseAsync(['secrets', 'remove', 'MY_KEY', '--yes'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Connection timeout');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('shows sync failure warning on delete', async ({ client, output }) => {
    client.deleteSecret.mockResolvedValue({ deleted: 'MY_KEY', synced: false });

    const { Command } = await import('commander');
    const { registerSecretsRemoveAction } = await import('../../commands/secrets/remove.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsRemoveAction(secrets);

    await program.parseAsync(['secrets', 'remove', 'MY_KEY', '--yes'], { from: 'user' });

    expect(output.success).toHaveBeenCalledExactlyOnceWith('Removed MY_KEY');
    expect(output.success).not.toHaveBeenCalledWith(expect.stringContaining('synced'));
    expect(output.warn).toHaveBeenCalledExactlyOnceWith(
      'Removed, but running actions have not picked up the change yet. It applies with your next secrets change.',
    );
    expect(output.hint).not.toHaveBeenCalled();
  });

  test('without a TTY and without --yes, nothing changes', async ({
    client,
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(undefined);

    const { Command } = await import('commander');
    const { registerSecretsRemoveAction } = await import('../../commands/secrets/remove.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsRemoveAction(secrets);

    await program.parseAsync(['secrets', 'remove', 'MY_KEY'], { from: 'user' });

    expect(client.deleteSecret).not.toHaveBeenCalled();
    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'This command changes data and needs confirmation.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
  });

  test('--yes proceeds', async ({ client, output }) => {
    using _tty = mockIsTTY(undefined);
    client.deleteSecret.mockResolvedValue({ deleted: 'MY_KEY', synced: true });

    const { Command } = await import('commander');
    const { registerSecretsRemoveAction } = await import('../../commands/secrets/remove.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsRemoveAction(secrets);

    await program.parseAsync(['secrets', 'remove', 'MY_KEY', '--yes'], { from: 'user' });

    expect(client.deleteSecret).toHaveBeenCalledExactlyOnceWith('test-app-id', 'MY_KEY');
    expect(output.success).toHaveBeenCalledWith('Removed MY_KEY');
  });
});
