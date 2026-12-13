import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, client, project } from '#test/fixtures.js';
import { mockIsTTY } from '#test/mocks/cli.js';

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../../ui/output.js', () => output);

async function runRemove(...args: string[]) {
  const { Command } = await import('commander');
  const { registerActionsRemoveAction } = await import('../../commands/actions/remove.js');

  const program = new Command();
  const actions = program.command('actions');
  registerActionsRemoveAction(actions);

  await program.parseAsync(['actions', ...args], { from: 'user' });
}

describe('actions remove command', () => {
  test('`canup actions delete` resolves to remove', async ({ client, output }) => {
    await runRemove('delete', 'my-action', '--yes');

    expect(client.deleteAction).toHaveBeenCalledExactlyOnceWith('test-app-id', 'my-action');
    expect(output.success).toHaveBeenCalledWith('Removed my-action');
  });

  test('the actions command lists delete only as an alias of remove', async () => {
    const { Command } = await import('commander');
    const { registerActionsCommand } = await import('../../commands/actions/index.js');

    const program = new Command();
    registerActionsCommand(program);

    const actions = program.commands.find((c) => c.name() === 'actions')!;
    expect(actions.commands.map((c) => c.name())).not.toContain('delete');
    expect(actions.commands.find((c) => c.name() === 'remove')!.aliases()).toEqual(['delete']);
  });

  test('without a TTY and without --yes, nothing is removed', async ({
    client,
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(undefined);

    await runRemove('remove', 'my-action');

    expect(client.deleteAction).not.toHaveBeenCalled();
    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'This command changes data and needs confirmation.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('--yes removes without asking', async ({ client, output }) => {
    using _tty = mockIsTTY(undefined);

    await runRemove('remove', 'my-action', '--yes');

    expect(client.deleteAction).toHaveBeenCalledExactlyOnceWith('test-app-id', 'my-action');
    expect(output.success).toHaveBeenCalledWith('Removed my-action');
  });

  test('removes action and shows success message', async ({ client, output, processMocks }) => {
    client.deleteAction.mockResolvedValue({ deleted: 'my-action' });

    const { Command } = await import('commander');
    const { registerActionsRemoveAction } = await import('../../commands/actions/remove.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsRemoveAction(actions);

    await program.parseAsync(['actions', 'remove', 'my-action', '--yes'], { from: 'user' });

    expect(client.deleteAction).toHaveBeenCalledWith('test-app-id', 'my-action');
    expect(output.success).toHaveBeenCalledWith('Removed my-action');
  });

  test('handles 404 error with specific message', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('ACTION_NOT_FOUND', 'Not found', 404);
    client.deleteAction.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerActionsRemoveAction } = await import('../../commands/actions/remove.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsRemoveAction(actions);

    await program.parseAsync(['actions', 'remove', 'nonexistent', '--yes'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Action not found: nonexistent');
    expect(output.hint).toHaveBeenCalledWith('Run `canup actions list` to see deployed actions.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles generic error', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('INTERNAL_ERROR', 'Internal server error', 500);
    client.deleteAction.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerActionsRemoveAction } = await import('../../commands/actions/remove.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsRemoveAction(actions);

    await program.parseAsync(['actions', 'remove', 'my-action', '--yes'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Internal server error');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });
});
