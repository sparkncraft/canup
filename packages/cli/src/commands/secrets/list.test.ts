import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, client, output, project } from '#test/fixtures.js';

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

describe('secrets list command', () => {
  test('displays secrets in a table when secrets exist', async ({
    client,
    output,
    processMocks,
  }) => {
    client.listSecrets.mockResolvedValue([
      { name: 'DB_URL', maskedValue: 'pg://****', updatedAt: '2026-01-15' },
      { name: 'API_TOKEN', maskedValue: 'sk-****', updatedAt: '2026-01-16' },
    ]);

    const { Command } = await import('commander');
    const { registerSecretsListAction } = await import('../../commands/secrets/list.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsListAction(secrets);

    await program.parseAsync(['secrets', 'list'], { from: 'user' });

    expect(client.listSecrets).toHaveBeenCalledWith('test-app-id');

    expect(output.formatTable).toHaveBeenCalledWith(
      ['Name', 'Value'],
      expect.arrayContaining([
        ['DB_URL', 'pg://****'],
        ['API_TOKEN', 'sk-****'],
      ]),
    );
    expect(processMocks.log).toHaveBeenCalledWith('');
  });

  test('shows empty state message when no secrets', async ({ client, output }) => {
    client.listSecrets.mockResolvedValue([]);

    const { Command } = await import('commander');
    const { registerSecretsListAction } = await import('../../commands/secrets/list.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsListAction(secrets);

    await program.parseAsync(['secrets', 'list'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith('No secrets found.');
    expect(output.hint).toHaveBeenCalledWith(expect.stringContaining('npx @canup/cli secrets set'));
  });

  test('reports a rejected app key and exits', async ({ client, output, processMocks }) => {
    client.listSecrets.mockRejectedValue(new CanupError('UNAUTHENTICATED', 'Unauthorized', 401));

    const { Command } = await import('commander');
    const { registerSecretsListAction } = await import('../../commands/secrets/list.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsListAction(secrets);

    await program.parseAsync(['secrets', 'list'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli init` to create a new key for this project.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('a 500 prints the message and exits 1 without rethrowing', async ({
    client,
    output,
    processMocks,
  }) => {
    client.listSecrets.mockRejectedValue(new CanupError('INTERNAL_ERROR', 'Server error', 500));

    const { Command } = await import('commander');
    const { registerSecretsListAction } = await import('../../commands/secrets/list.js');

    const program = new Command();
    const secrets = program.command('secrets');
    registerSecretsListAction(secrets);

    await program.parseAsync(['secrets', 'list'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith('Server error');
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});
