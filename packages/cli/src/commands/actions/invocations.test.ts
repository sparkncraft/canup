import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, client, project } from '#test/fixtures.js';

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

describe('actions invocations command', () => {
  test('displays execution list in table format', async ({ client, output, processMocks }) => {
    output.formatTable.mockReturnValue('table-output');

    client.listInvocations.mockResolvedValue({
      items: [
        {
          id: 'exec-uuid-1234-5678',
          actionSlug: 'my-action',
          status: 'success',
          durationMs: 150,
          errorType: null,
          createdAt: new Date().toISOString(),
          source: 'canva',
        },
      ],
      nextCursor: null,
    });

    const { formatTable } = await import('../../ui/output.js');

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations'], { from: 'user' });

    expect(formatTable).toHaveBeenCalledWith(
      ['ID', 'Action', 'Status', 'Duration', 'Source', 'Time'],
      expect.arrayContaining([expect.arrayContaining(['exec-uuid-1234-5678', 'my-action'])]),
    );
    expect(processMocks.log).toHaveBeenCalledWith('table-output');
  });

  test('the table prints the full invocation id', async ({ client, output, processMocks }) => {
    const id = '58af3470-6f1c-4b8e-9d2a-3c4b5d6e7f80';
    client.listInvocations.mockResolvedValue({
      items: [
        {
          id,
          actionSlug: 'my-action',
          status: 'success',
          durationMs: 12,
          errorType: null,
          createdAt: new Date().toISOString(),
          source: 'test',
        },
      ],
      nextCursor: null,
    });

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    registerActionsInvocationsAction(program.command('actions'));

    await program.parseAsync(['actions', 'invocations'], { from: 'user' });

    const rows = vi.mocked(output.formatTable).mock.calls[0][1];
    expect(rows[0][0]).toBe(id);
  });

  test('--limit abc is refused with a plain message', async ({ client, processMocks }) => {
    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const written: string[] = [];
    const program = new Command()
      .exitOverride()
      .configureOutput({ writeErr: (text) => written.push(text) });
    registerActionsInvocationsAction(program.command('actions'));

    await expect(
      program.parseAsync(['actions', 'invocations', '--limit', 'abc'], { from: 'user' }),
    ).rejects.toThrow('must be a whole number greater than 0');
    expect(written.join('')).toContain(
      "argument 'abc' is invalid. must be a whole number greater than 0",
    );
    expect(client.listInvocations).not.toHaveBeenCalled();
  });

  test('shows detail view for successful execution (no error fields)', async ({
    client,
    output,
    processMocks,
  }) => {
    client.getInvocationDetail.mockResolvedValue({
      id: 'exec-uuid-success',
      actionSlug: 'my-action',
      status: 'success',
      durationMs: 42,
      errorType: null,
      createdAt: '2026-01-15T12:00:00Z',
      source: 'canva',
      detail: null,
    });

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations', '--id', 'exec-uuid-success'], {
      from: 'user',
    });

    expect(output.label).toHaveBeenCalledWith('Execution', 'exec-uuid-success');
    expect(output.label).toHaveBeenCalledWith('Duration', '42ms');
    expect(output.label).not.toHaveBeenCalledWith('Error Type', expect.anything());
    expect(output.label).not.toHaveBeenCalledWith('Error', expect.anything());
  });

  test.for([
    [0, '<1ms'],
    [null, '—'],
    [1500, '1.5s'],
  ] as const)(
    'the detail view shows a duration of %s ms as %s',
    async ([durationMs, shown], { client, output }) => {
      client.getInvocationDetail.mockResolvedValue({
        id: 'exec-uuid-timed',
        actionSlug: 'my-action',
        status: durationMs === null ? 'pending' : 'success',
        durationMs,
        errorType: null,
        createdAt: '2026-01-15T12:00:00Z',
        source: 'test',
        detail: null,
      });

      const { Command } = await import('commander');
      const { registerActionsInvocationsAction } =
        await import('../../commands/actions/invocations.js');

      const program = new Command();
      registerActionsInvocationsAction(program.command('actions'));

      await program.parseAsync(['actions', 'invocations', '--id', 'exec-uuid-timed'], {
        from: 'user',
      });

      expect(output.label).toHaveBeenCalledWith('Duration', shown);
    },
  );

  test('shows detail view with --id flag', async ({ client, output, processMocks }) => {
    client.getInvocationDetail.mockResolvedValue({
      id: 'exec-uuid-1234-5678',
      actionSlug: 'my-action',
      status: 'error',
      durationMs: 250,
      errorType: 'TypeError',
      createdAt: '2026-01-15T12:00:00Z',
      source: 'test',
      detail: {
        errorMessage: 'x is not a function',
        stackTrace: 'Traceback...',
        printOutput: 'debug output here',
      },
    });

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations', '--id', 'exec-uuid-1234-5678'], {
      from: 'user',
    });

    expect(output.label).toHaveBeenCalledWith('Execution', 'exec-uuid-1234-5678');
    expect(output.label).toHaveBeenCalledWith('Action', 'my-action');
    expect(output.label).toHaveBeenCalledWith('Duration', '250ms');
    expect(output.label).toHaveBeenCalledWith('Error Type', 'TypeError');
    expect(output.label).toHaveBeenCalledWith('Error', 'x is not a function');
    expect(processMocks.log).toHaveBeenCalledWith('Traceback...');
    expect(processMocks.log).toHaveBeenCalledWith('debug output here');
  });

  test('shows info message for empty execution list', async ({ client, output, processMocks }) => {
    client.listInvocations.mockResolvedValue({ items: [], nextCursor: null });

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith('No executions found.');
  });

  test('renders non-standard status without coloring', async ({ client, output, processMocks }) => {
    output.formatTable.mockReturnValue('table-output');

    client.listInvocations.mockResolvedValue({
      items: [
        {
          id: 'exec-uuid-1234-5678',
          actionSlug: 'my-action',
          status: 'pending',
          durationMs: 0,
          errorType: null,
          createdAt: '2026-01-15T12:00:00Z',
          source: 'canva',
        },
      ],
      nextCursor: null,
    });

    const { formatTable } = await import('../../ui/output.js');

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations'], { from: 'user' });

    const rows = vi.mocked(formatTable).mock.calls[0][1];
    expect(rows[0][2]).toBe('pending');
  });

  test('handles 404 error on detail view', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('INVOCATION_NOT_FOUND', 'Not found', 404);
    client.getInvocationDetail.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations', '--id', 'nonexistent-id'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Execution not found.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles 401 auth error', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.listInvocations.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli init` to create a new key for this project.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('timeAgo formats seconds, minutes, hours, and days correctly', async ({
    client,
    output,
    processMocks,
  }) => {
    output.formatTable.mockReturnValue('table-output');

    const now = Date.now();
    client.listInvocations.mockResolvedValue({
      items: [
        {
          id: 'aaaaaaaa-0000-0000-0000-000000000001',
          actionSlug: 'recent',
          status: 'success',
          durationMs: 10,
          errorType: null,
          createdAt: new Date(now - 30 * 1000).toISOString(),
          source: 'canva',
        },
        {
          id: 'aaaaaaaa-0000-0000-0000-000000000002',
          actionSlug: 'minutes',
          status: 'error',
          durationMs: 20,
          errorType: null,
          createdAt: new Date(now - 5 * 60 * 1000).toISOString(),
          source: 'canva',
        },
        {
          id: 'aaaaaaaa-0000-0000-0000-000000000003',
          actionSlug: 'hours',
          status: 'success',
          durationMs: 30,
          errorType: null,
          createdAt: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
          source: 'canva',
        },
        {
          id: 'aaaaaaaa-0000-0000-0000-000000000004',
          actionSlug: 'days',
          status: 'success',
          durationMs: 40,
          errorType: null,
          createdAt: new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString(),
          source: 'test',
        },
      ],
      nextCursor: null,
    });

    const { formatTable } = await import('../../ui/output.js');
    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations'], { from: 'user' });

    const tableCall = vi.mocked(formatTable).mock.calls[0];
    const rows = tableCall[1];

    expect(rows[0][5]).toMatch(/^\d+s ago$/);
    expect(rows[1][5]).toMatch(/^\d+m ago$/);
    expect(rows[2][5]).toMatch(/^\d+h ago$/);
    expect(rows[3][5]).toMatch(/^\d+d ago$/);
  });

  test('passes slug filter and limit option to API', async ({ client, output, processMocks }) => {
    output.formatTable.mockReturnValue('table-output');
    client.listInvocations.mockResolvedValue({ items: [], nextCursor: null });

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations', 'my-action', '--limit', '5'], {
      from: 'user',
    });

    expect(client.listInvocations).toHaveBeenCalledWith('test-app-id', 'my-action', { limit: 5 });
  });

  test('passes --search flag to API client', async ({ client, output, processMocks }) => {
    output.formatTable.mockReturnValue('table-output');
    client.listInvocations.mockResolvedValue({
      items: [
        {
          id: 'exec-uuid-1234-5678',
          actionSlug: 'my-action',
          status: 'success',
          durationMs: 150,
          errorType: null,
          createdAt: new Date().toISOString(),
          source: 'canva',
        },
      ],
      nextCursor: null,
    });

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actionsCmd = program.command('actions');
    registerActionsInvocationsAction(actionsCmd);

    await program.parseAsync(['actions', 'invocations', '--search', 'timeout'], { from: 'user' });

    expect(client.listInvocations).toHaveBeenCalledWith(
      expect.any(String),
      undefined,
      expect.objectContaining({ search: 'timeout' }),
    );
  });

  test('shows hint when empty list with slug filter', async ({ client, output, processMocks }) => {
    client.listInvocations.mockResolvedValue({ items: [], nextCursor: null });

    const { Command } = await import('commander');
    const { registerActionsInvocationsAction } =
      await import('../../commands/actions/invocations.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsInvocationsAction(actions);

    await program.parseAsync(['actions', 'invocations', 'my-action'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith('No executions found.');
    expect(output.hint).toHaveBeenCalledWith('Try without a slug filter to see all executions.');
  });
});
