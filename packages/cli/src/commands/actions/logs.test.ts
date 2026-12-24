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

/** An action the app has, for a list of its runs that comes back empty. */
function actionNamed(slug: string) {
  return {
    id: '1',
    slug,
    language: 'python' as const,
    deployed: true,
    contentHash: 'x',
    createdAt: '',
    updatedAt: '',
  };
}

describe('actions logs command', () => {
  // `logs` shows past runs. `runs` still works, for anyone who learned it, but
  // help and typo suggestions show only `logs`, so a slip of one letter never
  // leads to `run`, which runs the action.
  test('runs still works and is hidden from help and suggestions', async ({ client }) => {
    client.listInvocations.mockResolvedValue({ items: [], nextCursor: null });
    client.listActions.mockResolvedValue([actionNamed('resize')]);
    const { Command } = await import('commander');
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');
    const program = new Command();
    const actions = program.command('actions');

    registerActionsLogsAction(actions);
    await program.parseAsync(['actions', 'runs', 'resize'], { from: 'user' });

    expect(client.listInvocations).toHaveBeenCalledWith('test-app-id', 'resize', {
      limit: undefined,
      search: undefined,
      cursor: undefined,
    });
    expect(
      actions
        .createHelp()
        .visibleCommands(actions)
        .map((command) => command.name()),
    ).not.toContain('runs');
  });

  test('invocations is gone', async () => {
    const { Command } = await import('commander');
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');
    const actions = new Command('actions');

    registerActionsLogsAction(actions);

    expect(
      actions.commands.flatMap((command) => [command.name(), ...command.aliases()]),
    ).not.toContain('invocations');
  });

  const summary = {
    id: '58af3470-6f1c-4b8e-9d2a-3c4b5d6e7f80',
    actionSlug: 'resize',
    status: 'error',
    durationMs: 120,
    errorType: 'SCRIPT_ERROR',
    createdAt: '2026-12-24T10:00:00Z',
    source: 'canva',
    canvaUserId: 'user-1',
    canvaBrandId: 'brand-1',
  } as const;
  const run = {
    id: summary.id,
    action: 'resize',
    status: 'error',
    durationMs: 120,
    errorType: 'SCRIPT_ERROR',
    createdAt: '2026-12-24T10:00:00Z',
    source: 'canva',
    userId: 'user-1',
    brandId: 'brand-1',
  };

  // A run ID names one run of one action: a name next to it would read as a
  // filter the command doesn't apply.
  test('--id with an action name is refused before any request', async ({
    client,
    output,
    processMocks,
  }) => {
    processMocks.exit.mockImplementation(() => {
      throw new Error('exit');
    });

    await expect(logs(['resize', '--id', summary.id])).rejects.toThrow('exit');

    expect(output.error).toHaveBeenCalledWith(
      '--id shows one run by its ID, of any action: leave out the action name.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(2);
    expect(client.getInvocationDetail).not.toHaveBeenCalled();
  });

  // An empty list for a name the app has no action for would read as "no
  // runs yet": a typo goes unnoticed.
  test.for([[], ['--json']])(
    'an unknown action name is reported, not listed as empty %j',
    async (extra, { client, output, processMocks }) => {
      processMocks.exit.mockImplementation(() => {
        throw new Error('exit');
      });
      client.listInvocations.mockResolvedValue({ items: [], nextCursor: null });
      client.listActions.mockResolvedValue([]);

      await expect(logs(['resize', ...extra])).rejects.toThrow('exit');

      expect(output.error).toHaveBeenCalledWith('Action not found: resize');
      expect(output.hint).toHaveBeenCalledWith(
        'Run `npx @canup/cli actions list` to see your actions.',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
      expect(processMocks.log).not.toHaveBeenCalled();
    },
  );

  async function logs(args: string[]) {
    const { Command } = await import('commander');
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');
    const program = new Command();
    registerActionsLogsAction(program.command('actions'));
    await program.parseAsync(['actions', 'logs', ...args], { from: 'user' });
  }

  // Scripts and agents read these names, so they are the CLI's own, as the
  // docs and an action's code say them, whatever the server calls them.
  test('--json lists runs with action, userId and brandId, and the cursor to the next page', async ({
    client,
    processMocks,
  }) => {
    client.listInvocations.mockResolvedValue({ items: [summary], nextCursor: 'next-page' });

    await logs(['--json']);

    expect(JSON.parse(String(processMocks.log.mock.calls[0]?.[0]))).toEqual({
      runs: [run],
      nextCursor: 'next-page',
    });
  });

  test('--id with --json shows one run with its error, stack trace and output', async ({
    client,
    processMocks,
  }) => {
    client.getInvocationDetail.mockResolvedValue({
      ...summary,
      detail: { errorMessage: 'boom', stackTrace: 'at handler', printOutput: 'hello' },
    });

    await logs(['--id', summary.id, '--json']);

    expect(JSON.parse(String(processMocks.log.mock.calls[0]?.[0]))).toEqual({
      ...run,
      errorMessage: 'boom',
      stackTrace: 'at handler',
      output: 'hello',
    });
  });

  test('a run where nothing ran has null error, stack trace and output in --json', async ({
    client,
    processMocks,
  }) => {
    client.getInvocationDetail.mockResolvedValue({ ...summary, detail: null });

    await logs(['--id', summary.id, '--json']);

    expect(JSON.parse(String(processMocks.log.mock.calls[0]?.[0]))).toMatchObject({
      errorMessage: null,
      stackTrace: null,
      output: null,
    });
  });

  test('--cursor shows the next page', async ({ client }) => {
    client.listActions.mockResolvedValue([actionNamed('resize')]);
    await logs(['resize', '--cursor', 'next-page', '--limit', '10']);

    expect(client.listInvocations).toHaveBeenCalledWith('test-app-id', 'resize', {
      limit: 10,
      search: undefined,
      cursor: 'next-page',
    });
  });

  test('a list with more runs says how to see them', async ({ client, output }) => {
    output.formatTable.mockReturnValue('table-output');
    client.listInvocations.mockResolvedValue({ items: [summary], nextCursor: 'next-page' });

    await logs(['resize', '--limit', '1']);

    expect(output.hint).toHaveBeenCalledWith(
      'More runs: `npx @canup/cli actions logs resize --limit 1 --cursor next-page`',
    );
  });

  // Pasted into a shell, the search term must reach the CLI as typed: no `$`
  // expansion, no command in backticks.
  test.for([
    ['$HOME failed', "'$HOME failed'"],
    ["it's `date`", "'it'\\''s `date`'"],
  ])(
    'the next-page command keeps the search %s as typed',
    async ([search, quoted], { client, output }) => {
      output.formatTable.mockReturnValue('table-output');
      client.listInvocations.mockResolvedValue({ items: [summary], nextCursor: 'next-page' });

      await logs(['--search', search]);

      expect(output.hint).toHaveBeenCalledWith(
        `More runs: \`npx @canup/cli actions logs --search ${quoted} --cursor next-page\``,
      );
    },
  );

  test('a list with no more runs says nothing more', async ({ client, output }) => {
    output.formatTable.mockReturnValue('table-output');
    client.listInvocations.mockResolvedValue({ items: [summary], nextCursor: null });

    await logs([]);

    expect(output.hint).not.toHaveBeenCalled();
  });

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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs'], { from: 'user' });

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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    registerActionsLogsAction(program.command('actions'));

    await program.parseAsync(['actions', 'logs'], { from: 'user' });

    const rows = vi.mocked(output.formatTable).mock.calls[0][1];
    expect(rows[0][0]).toBe(id);
  });

  test('--limit abc is refused with a plain message', async ({ client, processMocks }) => {
    const { Command } = await import('commander');
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const written: string[] = [];
    const program = new Command()
      .exitOverride()
      .configureOutput({ writeErr: (text) => written.push(text) });
    registerActionsLogsAction(program.command('actions'));

    await expect(
      program.parseAsync(['actions', 'logs', '--limit', 'abc'], { from: 'user' }),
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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs', '--id', 'exec-uuid-success'], {
      from: 'user',
    });

    expect(output.label).toHaveBeenCalledWith('Run', 'exec-uuid-success');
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
      const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

      const program = new Command();
      registerActionsLogsAction(program.command('actions'));

      await program.parseAsync(['actions', 'logs', '--id', 'exec-uuid-timed'], {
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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs', '--id', 'exec-uuid-1234-5678'], {
      from: 'user',
    });

    expect(output.label).toHaveBeenCalledWith('Run', 'exec-uuid-1234-5678');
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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith('No runs found.');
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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs'], { from: 'user' });

    const rows = vi.mocked(formatTable).mock.calls[0][1];
    expect(rows[0][2]).toBe('pending');
  });

  test('handles 404 error on detail view', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('INVOCATION_NOT_FOUND', 'Not found', 404);
    client.getInvocationDetail.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs', '--id', 'nonexistent-id'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Run not found.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles 401 auth error', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.listInvocations.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli init` to create a new key for this app.',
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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs'], { from: 'user' });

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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs', 'my-action', '--limit', '5'], {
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
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actionsCmd = program.command('actions');
    registerActionsLogsAction(actionsCmd);

    await program.parseAsync(['actions', 'logs', '--search', 'timeout'], { from: 'user' });

    expect(client.listInvocations).toHaveBeenCalledWith(
      expect.any(String),
      undefined,
      expect.objectContaining({ search: 'timeout' }),
    );
  });

  test('an action with no runs yet says so, with a hint', async ({ client, output }) => {
    client.listInvocations.mockResolvedValue({ items: [], nextCursor: null });
    client.listActions.mockResolvedValue([actionNamed('my-action')]);

    const { Command } = await import('commander');
    const { registerActionsLogsAction } = await import('../../commands/actions/logs.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsLogsAction(actions);

    await program.parseAsync(['actions', 'logs', 'my-action'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith('No runs found.');
    expect(output.hint).toHaveBeenCalledWith('Try without an action name to see every run.');
  });
});
