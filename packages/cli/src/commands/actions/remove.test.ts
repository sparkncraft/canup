import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, client, project, actionsDiscovery, syncRecord } from '#test/fixtures.js';
import { mockIsTTY } from '#test/mocks/cli.js';

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../../config/actions-discovery.js', () => actionsDiscovery);

vi.mock('../../config/sync-record.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../config/sync-record.js')>()),
  ...syncRecord,
}));

const { mockUnlinkSync } = vi.hoisted(() => ({ mockUnlinkSync: vi.fn() }));

vi.mock('@inquirer/prompts', () => ({ confirm: vi.fn() }));

vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  unlinkSync: mockUnlinkSync,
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
    expect(actions.commands.find((c) => c.name() === 'remove')!.aliases()).toEqual([
      'rm',
      'delete',
    ]);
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
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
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
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli actions list` to see deployed actions.',
    );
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

  describe('the local file and the sync record', () => {
    const LOCAL_FILE = {
      name: 'add-border',
      filePath: '/project/canup/actions/add-border.js',
      language: 'nodejs',
    };

    test('removing an action deletes its local file and its record, after asking about both', async ({
      client,
      output,
      syncRecord,
    }) => {
      using _tty = mockIsTTY(true);
      actionsDiscovery.resolveActionByName.mockReturnValue(LOCAL_FILE);
      const { confirm } = await import('@inquirer/prompts');
      vi.mocked(confirm).mockResolvedValue(true);

      await runRemove('remove', 'add-border');

      expect(confirm).toHaveBeenCalledWith({
        message: 'Remove the action "add-border" and delete canup/actions/add-border.js?',
        default: false,
      });
      expect(client.deleteAction).toHaveBeenCalledExactlyOnceWith('test-app-id', 'add-border');
      expect(mockUnlinkSync).toHaveBeenCalledExactlyOnceWith(
        '/project/canup/actions/add-border.js',
      );
      expect(syncRecord.forgetSynced).toHaveBeenCalledExactlyOnceWith(
        '/project/canup',
        'add-border',
      );
      expect(output.success).toHaveBeenCalledWith(
        'Removed add-border and deleted canup/actions/add-border.js',
      );
    });

    test('declining deletes nothing, on CanUp or here', async ({ client, syncRecord }) => {
      using _tty = mockIsTTY(true);
      actionsDiscovery.resolveActionByName.mockReturnValue(LOCAL_FILE);
      const { confirm } = await import('@inquirer/prompts');
      vi.mocked(confirm).mockResolvedValue(false);

      await runRemove('remove', 'add-border');

      expect(client.deleteAction).not.toHaveBeenCalled();
      expect(mockUnlinkSync).not.toHaveBeenCalled();
      expect(syncRecord.forgetSynced).not.toHaveBeenCalled();
    });

    test('a failed delete on CanUp keeps the local file and the record', async ({
      client,
      processMocks,
      syncRecord,
    }) => {
      actionsDiscovery.resolveActionByName.mockReturnValue(LOCAL_FILE);
      client.deleteAction.mockRejectedValue(new CanupError('INTERNAL_ERROR', 'Server error', 500));

      await runRemove('remove', 'add-border', '--yes');

      expect(mockUnlinkSync).not.toHaveBeenCalled();
      expect(syncRecord.forgetSynced).not.toHaveBeenCalled();
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('an action already deleted in the dashboard still has its local file and record removed', async ({
      client,
      output,
      processMocks,
      syncRecord,
    }) => {
      actionsDiscovery.resolveActionByName.mockReturnValue(LOCAL_FILE);
      client.deleteAction.mockRejectedValue(new CanupError('ACTION_NOT_FOUND', 'Not found', 404));

      await runRemove('remove', 'add-border', '--yes');

      expect(mockUnlinkSync).toHaveBeenCalledExactlyOnceWith(
        '/project/canup/actions/add-border.js',
      );
      expect(syncRecord.forgetSynced).toHaveBeenCalledExactlyOnceWith(
        '/project/canup',
        'add-border',
      );
      expect(output.success).toHaveBeenCalledWith(
        'add-border was already gone from CanUp. Deleted canup/actions/add-border.js.',
      );
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('an action gone from CanUp with only a record left clears the record', async ({
      client,
      output,
      syncRecord,
    }) => {
      syncRecord.readSyncRecord.mockReturnValue({ actions: { 'add-border': { hash: 'abc' } } });
      client.deleteAction.mockRejectedValue(new CanupError('ACTION_NOT_FOUND', 'Not found', 404));

      await runRemove('remove', 'add-border', '--yes');

      expect(syncRecord.forgetSynced).toHaveBeenCalledExactlyOnceWith(
        '/project/canup',
        'add-border',
      );
      expect(output.success).toHaveBeenCalledWith('add-border was already gone from CanUp.');
    });
  });
});
