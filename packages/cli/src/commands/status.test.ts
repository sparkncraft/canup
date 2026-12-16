import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, client, project, projectConfig, actionsDiscovery } from '#test/fixtures.js';

vi.mock('../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../config/project-config.js', () => projectConfig);

vi.mock('../config/actions-discovery.js', () => actionsDiscovery);

vi.mock('../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../ui/output.js', () => output);

describe('status command', () => {
  function allConsoleOutput(log: ReturnType<typeof vi.spyOn>): string {
    return log.mock.calls.map((c) => c.join(' ')).join('\n');
  }

  test('shows status dashboard with deployed actions', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([
      {
        id: 'act-1',
        slug: 'resize_image',
        language: 'python',
        deployed: true,
        contentHash: 'abc123',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-02-25T10:00:00.000Z',
      },
    ]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('resize_image');
    expect(consoleOutput).toContain('deployed');
    expect(consoleOutput).toContain('Test App');
    expect(consoleOutput).toContain('AAFtest123');
  });

  test('shows local-only actions', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([
      {
        name: 'my_handler',
        filePath: '/project/canup/actions/my_handler.py',
        language: 'python',
      },
    ]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('my_handler');
    expect(consoleOutput).toContain('local only');
  });

  test('tells a track-only action from one whose code is not deployed', async ({
    client,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([
      { name: 'pending', filePath: '/project/canup/actions/pending.py', language: 'python' },
    ]);
    const undeployed = {
      language: null,
      deployed: false,
      contentHash: null,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };
    client.listActions.mockResolvedValue([
      { ...undeployed, id: 'act-1', slug: 'counted' },
      { ...undeployed, id: 'act-2', slug: 'pending' },
    ]);

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const lines = allConsoleOutput(processMocks.log).split('\n');
    expect(lines.find((line) => line.includes('counted'))).toMatch(/counted +— +○ track only/);
    expect(lines.find((line) => line.includes('pending'))).toMatch(
      /pending +Python +○ not deployed/,
    );
  });

  test('--json prints the whole status as one JSON document', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([
      { name: 'draft', filePath: '/project/canup/actions/draft.js', language: 'nodejs' },
    ]);
    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listSecrets.mockResolvedValue([{ name: 'API_KEY', maskedValue: 'ab…' }]);

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status', '--json'], { from: 'user' });

    expect(processMocks.log).toHaveBeenCalledOnce();
    expect(JSON.parse(processMocks.log.mock.calls[0][0] as string)).toEqual({
      app: { id: 'AAFtest123', name: 'Test App' },
      actions: [{ name: 'draft', language: 'nodejs', state: 'local_only' }],
      secrets: ['API_KEY'],
      packages: { python: [], nodejs: [] },
      stripe: 'not_connected',
    });
  });

  test('merges remote and local state -- remote takes priority, no duplicates', async ({
    client,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([
      {
        name: 'shared_action',
        filePath: '/project/canup/actions/shared_action.js',
        language: 'nodejs',
      },
    ]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([
      {
        id: 'act-1',
        slug: 'shared_action',
        language: 'nodejs',
        deployed: true,
        contentHash: 'hash1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-02-20T00:00:00.000Z',
      },
    ]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('shared_action');
    expect(consoleOutput).toContain('deployed');
    expect(consoleOutput).not.toContain('local only');
  });

  test('shows empty state when no actions', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('Actions: none');
  });

  test('shows secrets count', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([]);
    client.listSecrets.mockResolvedValue([
      { name: 'API_KEY', maskedValue: 'cnup_***', updatedAt: '2026-02-20T00:00:00.000Z' },
      { name: 'DB_URL', maskedValue: 'postgres_***', updatedAt: '2026-02-20T00:00:00.000Z' },
    ]);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('2 configured');
  });

  test('shows deps counts', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockImplementation((_appId: string, language: string) => {
      if (language === 'python') {
        return Promise.resolve({
          packages: [
            { name: 'requests', version: '2.31.0' },
            { name: 'pillow', version: '10.2.0' },
          ],
          layerSize: 1024,
          layerArn: 'arn:aws:lambda:layer',
        });
      }
      if (language === 'nodejs') {
        return Promise.resolve({
          packages: [{ name: 'lodash', version: '4.17.21' }],
          layerSize: 512,
          layerArn: 'arn:aws:lambda:layer2',
        });
      }
      return Promise.resolve({ packages: [], layerSize: null, layerArn: null });
    });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('python (2 packages)');
    expect(consoleOutput).toContain('nodejs (1 package)');
  });

  test.for([
    { state: 'healthy', line: '  Stripe: connected' },
    { state: 'permission_missing', line: '  Stripe: connected' },
    { state: 'not_connected', line: '  Stripe: not connected' },
  ])('a $state app shows "$line"', async ({ state, line }, { client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);
    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.stripeStatus.mockResolvedValue({
      state,
      maskedKey: null,
      lastCheckedAt: null,
      missingPermissions: [],
    });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    expect(client.stripeStatus).toHaveBeenCalledWith('test-app-id');
    expect(processMocks.log).toHaveBeenCalledWith(line);
  });

  test('a failed Stripe status shows Stripe as unknown and the rest of the dashboard', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);
    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.stripeStatus.mockRejectedValue(new Error('Stripe is unreachable'));

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    expect(processMocks.log).toHaveBeenCalledWith('  Stripe: unknown');
    expect(output.dim).toHaveBeenCalledWith('unknown');
    expect(allConsoleOutput(processMocks.log)).toContain('Test App');
    expect(output.error).not.toHaveBeenCalled();
    expect(processMocks.exit).not.toHaveBeenCalled();
  });

  test('handles listDeps failure gracefully -- deps show none', async ({
    client,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockRejectedValue(new Error('not found'));

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('Deps:');
    expect(consoleOutput).toContain('none');
    expect(processMocks.exit).not.toHaveBeenCalled();
  });

  test('shows deployed action without updatedAt', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([
      {
        id: 'act-1',
        slug: 'my_action',
        language: 'python',
        deployed: true,
        contentHash: 'abc',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: undefined,
      },
    ]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('my_action');
    expect(consoleOutput).toContain('deployed');
  });

  test('shows singular and plural dep counts correctly', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockImplementation((_appId: string, language: string) => {
      if (language === 'python') {
        return Promise.resolve({
          packages: [{ name: 'requests', version: '2.31.0' }],
          layerSize: 512,
          layerArn: null,
        });
      }
      if (language === 'nodejs') {
        return Promise.resolve({
          packages: [
            { name: 'lodash', version: '4.17.21' },
            { name: 'express', version: '4.18.2' },
          ],
          layerSize: 1024,
          layerArn: null,
        });
      }
      return Promise.resolve({ packages: [], layerSize: null, layerArn: null });
    });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('python (1 package)');
    expect(consoleOutput).toContain('nodejs (2 packages)');
  });

  test('exercises all timeAgo branches with recent timestamps', async ({
    client,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([
      {
        id: 'act-1',
        slug: 'recent',
        language: 'python',
        deployed: true,
        contentHash: 'a',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: new Date(Date.now() - 30_000).toISOString(),
      },
      {
        id: 'act-2',
        slug: 'minutes_ago',
        language: 'python',
        deployed: true,
        contentHash: 'b',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: new Date(Date.now() - 120_000).toISOString(),
      },
      {
        id: 'act-3',
        slug: 'hours_ago',
        language: 'nodejs',
        deployed: true,
        contentHash: 'c',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: new Date(Date.now() - 7_200_000).toISOString(),
      },
    ]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('just now');
    expect(consoleOutput).toContain('m ago');
    expect(consoleOutput).toContain('h ago');
  });

  test('handles non-array secrets response gracefully', async ({ client, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);

    client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
    client.listActions.mockResolvedValue([]);
    client.listSecrets.mockResolvedValue(null);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    const consoleOutput = allConsoleOutput(processMocks.log);
    expect(consoleOutput).toContain('Secrets:');
    expect(consoleOutput).toContain('none');
  });

  test('handles 401 auth error', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    const authError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);

    client.getAppInfo.mockRejectedValue(authError);
    client.listActions.mockRejectedValue(authError);
    client.listSecrets.mockRejectedValue(authError);
    client.listDeps.mockRejectedValue(authError);

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `canup init` to create a new key for this project.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles generic error', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    client.getAppInfo.mockRejectedValue(new Error('Network timeout'));
    client.listActions.mockResolvedValue([]);
    client.listSecrets.mockResolvedValue([]);
    client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });

    const { Command } = await import('commander');
    const { registerStatusCommand } = await import('../commands/status.js');
    const program = new Command();
    registerStatusCommand(program);
    await program.parseAsync(['status'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Status failed: Network timeout');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });
});
