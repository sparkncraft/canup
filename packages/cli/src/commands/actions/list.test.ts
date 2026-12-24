import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, client, project, projectConfig, actionsDiscovery } from '#test/fixtures.js';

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
vi.mock('../../config/project-config.js', () => projectConfig);
vi.mock('../../config/actions-discovery.js', () => actionsDiscovery);

describe('actions list command', () => {
  // An action created on CanUp holds no code until its first deploy: its
  // language is its file's, as `status` says, not "track only".
  test('a never-deployed action takes its language from its file, as status does', async ({
    client,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([
      { name: 'resize', filePath: '/project/canup/actions/resize.ts', language: 'nodejs' },
    ]);
    client.listActions.mockResolvedValue([
      {
        id: '1',
        slug: 'resize',
        language: null,
        deployed: false,
        contentHash: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z',
      },
    ]);
    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');
    const program = new Command();
    registerActionsListAction(program.command('actions'));
    await program.parseAsync(['actions', 'list', '--json'], { from: 'user' });

    expect(JSON.parse(String(processMocks.log.mock.calls[0]?.[0]))).toEqual([
      expect.objectContaining({ name: 'resize', runtime: 'nodejs', deployed: false }),
    ]);
  });

  test('--json lists each action by name, without its code', async ({ client, processMocks }) => {
    client.listActions.mockResolvedValue([
      {
        id: '1',
        slug: 'resize',
        language: 'python',
        deployed: true,
        contentHash: 'abc',
        script: 'def handler(): ...',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z',
      },
    ]);
    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');
    const program = new Command();
    registerActionsListAction(program.command('actions'));

    await program.parseAsync(['actions', 'list', '--json'], { from: 'user' });

    expect(JSON.parse(String(processMocks.log.mock.calls[0]?.[0]))).toEqual([
      {
        name: 'resize',
        runtime: 'python',
        deployed: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z',
      },
    ]);
  });

  test('displays table when actions exist', async ({ client, output, processMocks }) => {
    output.formatTable.mockReturnValue('table-output');

    client.listActions.mockResolvedValue([
      {
        id: '1',
        slug: 'my-action',
        language: 'python',
        deployed: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z',
      },
    ]);

    const { formatTable } = await import('../../ui/output.js');

    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsListAction(actions);

    await program.parseAsync(['actions', 'list'], { from: 'user' });

    expect(formatTable).toHaveBeenCalledWith(
      ['Name', 'Language', 'Deployed', 'Updated'],
      expect.arrayContaining([expect.arrayContaining(['my-action', 'Python', 'yes'])]),
    );
    expect(processMocks.log).toHaveBeenCalledWith('table-output');
  });

  test('the Updated column is the local day as YYYY-MM-DD', async ({ client }) => {
    client.listActions.mockResolvedValue([
      {
        id: '1',
        slug: 'my-action',
        language: 'python',
        deployed: true,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: new Date(2026, 0, 2, 12, 0).toISOString(),
      },
    ]);

    const { formatTable } = await import('../../ui/output.js');
    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');
    const program = new Command();
    registerActionsListAction(program.command('actions'));
    await program.parseAsync(['actions', 'list'], { from: 'user' });

    expect(formatTable).toHaveBeenCalledWith(expect.any(Array), [
      ['my-action', 'Python', 'yes', '2026-01-02'],
    ]);
  });

  test('shows "no" for undeployed actions', async ({ client, output, processMocks }) => {
    output.formatTable.mockReturnValue('table-output');

    client.listActions.mockResolvedValue([
      {
        id: '1',
        slug: 'draft-action',
        language: 'python',
        deployed: false,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-02T00:00:00Z',
      },
    ]);

    const { formatTable } = await import('../../ui/output.js');

    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsListAction(actions);

    await program.parseAsync(['actions', 'list'], { from: 'user' });

    expect(formatTable).toHaveBeenCalledWith(
      ['Name', 'Language', 'Deployed', 'Updated'],
      expect.arrayContaining([expect.arrayContaining(['draft-action', 'Python', 'no'])]),
    );
  });

  test('shows info message when no actions exist', async ({ client, output, processMocks }) => {
    client.listActions.mockResolvedValue([]);

    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsListAction(actions);

    await program.parseAsync(['actions', 'list'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith('No actions found.');
    expect(output.hint).toHaveBeenCalledExactlyOnceWith(
      'Deploy one with `npx @canup/cli deploy <name>`.',
    );
  });

  test('reports rate limiting and exits', async ({ client, output, processMocks }) => {
    client.listActions.mockRejectedValue(
      new CanupError('RATE_LIMITED', 'Too many requests. Try again in 5 s.', 429),
    );

    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsListAction(actions);

    await program.parseAsync(['actions', 'list'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Too many requests.');
    expect(output.hint).toHaveBeenCalledWith('Try again in a moment.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('a 500 prints the message and exits 1 without rethrowing', async ({
    client,
    output,
    processMocks,
  }) => {
    client.listActions.mockRejectedValue(new CanupError('INTERNAL_ERROR', 'Server error', 500));

    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsListAction(actions);

    await program.parseAsync(['actions', 'list'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith('Server error');
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('with the API unreachable, one line and exit 1', async ({
    client,
    output,
    processMocks,
  }) => {
    const unreachable = "Couldn't reach localhost:59999 (ECONNREFUSED).";
    client.listActions.mockRejectedValue(new CanupError('TRANSPORT_ERROR', unreachable));

    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsListAction(actions);

    await program.parseAsync(['actions', 'list'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith(unreachable);
    expect(output.hint).not.toHaveBeenCalled();
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('names each language as people read it, and a track-only action with a dash and as track only', async ({
    client,
    output,
  }) => {
    const action = {
      deployed: true,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-02T00:00:00Z',
    };
    client.listActions.mockResolvedValue([
      { ...action, id: '1', slug: 'node-action', language: 'nodejs' },
      { ...action, id: '2', slug: 'py-action', language: 'python' },
      { ...action, id: '3', slug: 'counted', language: null, deployed: false },
    ]);

    const { Command } = await import('commander');
    const { registerActionsListAction } = await import('../../commands/actions/list.js');
    const program = new Command();
    registerActionsListAction(program.command('actions'));
    await program.parseAsync(['actions', 'list'], { from: 'user' });

    const rows = output.formatTable.mock.calls[0][1] as string[][];
    expect(rows.map((row) => row[1])).toEqual(['JavaScript/TypeScript', 'Python', '—']);
    expect(rows[2][2]).toBe('track only');
  });
});
