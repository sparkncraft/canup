import { describe, expect, vi, type Mock } from 'vitest';
import { CanupError } from '@canup/contracts';
import {
  test,
  output,
  client,
  project,
  projectConfig,
  actionsDiscovery,
  syncRecord,
} from '#test/fixtures.js';
import { contentHash } from '../config/sync-record.js';

/** Every local action file reads as this, unless a test says otherwise. */
const LOCAL_CODE = 'local code';

const { mockReadFileSync } = vi.hoisted(() => ({
  mockReadFileSync: vi.fn((): string => 'local code'),
}));

vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  readFileSync: mockReadFileSync,
}));

vi.mock('../config/sync-record.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config/sync-record.js')>()),
  ...syncRecord,
}));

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
  function allConsoleOutput(log: Mock): string {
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
      actions: [{ name: 'draft', runtime: 'nodejs', state: 'local_only' }],
      secrets: ['API_KEY'],
      packages: { python: [], nodejs: [] },
      stripe: 'not_connected',
      payments: null,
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
    expect(consoleOutput).toContain('Python (2 packages)');
    expect(consoleOutput).toContain('JavaScript/TypeScript (1 package)');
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

  test.for([
    ['test', 'test', '  Payments: test. Nobody can pay for real yet.'],
    ['live', 'real', '  Payments: real.'],
  ] as const)(
    'a %s key: payments are %s',
    async ([mode, payments, line], { client, output, processMocks }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([]);
      client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
      client.stripeStatus.mockResolvedValue({
        state: 'healthy',
        maskedKey: null,
        lastCheckedAt: null,
        missingPermissions: [],
        mode,
        goLive:
          mode === 'test'
            ? { state: 'available' }
            : { state: 'unavailable', reason: 'already_live' },
      });
      const { Command } = await import('commander');
      const { registerStatusCommand } = await import('../commands/status.js');

      const human = new Command();
      registerStatusCommand(human);
      await human.parseAsync(['status'], { from: 'user' });
      expect(processMocks.log).toHaveBeenCalledWith(line);
      if (mode === 'test') {
        expect(output.hint).toHaveBeenCalledWith(
          'Turn on real payments in the dashboard: https://canup.link/apps/test-app-id/config/stripe',
        );
      }

      processMocks.log.mockClear();
      const json = new Command();
      registerStatusCommand(json);
      await json.parseAsync(['status', '--json'], { from: 'user' });
      expect(JSON.parse(String(processMocks.log.mock.calls[0]?.[0]))).toMatchObject({ payments });
    },
  );

  // The two cases where the key's mode alone would mislead: a move to real
  // payments still running, and a key Stripe now rejects.
  const ODD_CASES = [
    {
      name: 'a move to real payments in progress',
      status: {
        state: 'healthy',
        mode: 'test',
        goLive: {
          state: 'in_progress',
          startedAt: '2026-12-24T10:00:00.000Z',
          created: 3,
          total: 8,
        },
      },
      line: 'Payments: moving to real payments, 3 of 8 plans and prices created. Nobody can pay for real until it finishes.',
      hint: 'Follow it in the dashboard: https://canup.link/apps/test-app-id/config/stripe',
    },
    {
      name: 'a live key Stripe rejects',
      status: {
        state: 'key_invalid',
        mode: 'live',
        goLive: { state: 'unavailable', reason: 'already_live' },
      },
      line: 'Payments: stopped. Stripe rejects your live key, so nobody can subscribe.',
      hint: 'Run `npx @canup/cli stripe connect` with a working key.',
    },
    {
      name: 'a test key Stripe rejects',
      status: { state: 'key_invalid', mode: 'test', goLive: { state: 'available' } },
      line: 'Payments: stopped. Stripe rejects your test key, so nobody can try your plans.',
      hint: 'Run `npx @canup/cli stripe connect` with a working key.',
    },
  ] as const;

  test.for(ODD_CASES)(
    '$name says so',
    async ({ status, line, hint }, { client, output, processMocks }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([]);
      client.getAppInfo.mockResolvedValue({ id: 'AAFtest123', name: 'Test App' });
      client.stripeStatus.mockResolvedValue({
        maskedKey: null,
        lastCheckedAt: null,
        missingPermissions: [],
        ...status,
      });

      const { Command } = await import('commander');
      const { registerStatusCommand } = await import('../commands/status.js');
      const program = new Command();
      registerStatusCommand(program);
      await program.parseAsync(['status'], { from: 'user' });

      expect(processMocks.log).toHaveBeenCalledWith(`  ${line}`);
      expect(output.hint).toHaveBeenCalledExactlyOnceWith(hint);
    },
  );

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
    expect(consoleOutput).toContain('Python (1 package)');
    expect(consoleOutput).toContain('JavaScript/TypeScript (2 packages)');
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
      'Run `npx @canup/cli init` to create a new key for this app.',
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

  describe('against the sync record', () => {
    async function runStatus(args: string[] = []) {
      const { Command } = await import('commander');
      const { registerStatusCommand } = await import('../commands/status.js');
      const program = new Command();
      registerStatusCommand(program);
      await program.parseAsync(['status', ...args], { from: 'user' });
    }

    const deployed = (slug: string, code: string) => ({
      id: slug,
      slug,
      language: 'nodejs' as const,
      deployed: true,
      contentHash: contentHash(code),
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    test('an action edited in the dashboard since the last pull or deploy shows as changed in dashboard', async ({
      client,
      processMocks,
      syncRecord,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([
        {
          name: 'add-border',
          filePath: '/project/canup/actions/add-border.js',
          language: 'nodejs',
        },
      ]);
      client.listActions.mockResolvedValue([deployed('add-border', 'dashboard edit')]);
      syncRecord.readSyncRecord.mockReturnValue({
        actions: { 'add-border': { hash: contentHash(LOCAL_CODE) } },
      });

      await runStatus();

      expect(allConsoleOutput(processMocks.log)).toMatch(
        /add-border +JavaScript\/TypeScript +⚠ changed in dashboard/,
      );
    });

    test('an action made track only in the dashboard since the last pull or deploy says so', async ({
      client,
      processMocks,
      syncRecord,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([
        {
          name: 'add-border',
          filePath: '/project/canup/actions/add-border.js',
          language: 'nodejs',
        },
      ]);
      client.listActions.mockResolvedValue([
        { ...deployed('add-border', ''), language: null, deployed: false, contentHash: null },
      ]);
      syncRecord.readSyncRecord.mockReturnValue({
        actions: { 'add-border': { hash: contentHash(LOCAL_CODE) } },
      });

      await runStatus();

      expect(allConsoleOutput(processMocks.log)).toMatch(
        /add-border +JavaScript\/TypeScript +⚠ made track only in dashboard/,
      );
    });

    test('an action deleted in the dashboard since the last pull or deploy shows as deleted in dashboard', async ({
      client,
      processMocks,
      syncRecord,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([
        {
          name: 'add-border',
          filePath: '/project/canup/actions/add-border.js',
          language: 'nodejs',
        },
      ]);
      client.listActions.mockResolvedValue([]);
      syncRecord.readSyncRecord.mockReturnValue({
        actions: { 'add-border': { hash: contentHash(LOCAL_CODE) } },
      });

      await runStatus(['--json']);

      expect(JSON.parse(processMocks.log.mock.calls[0][0] as string)).toMatchObject({
        actions: [{ name: 'add-border', runtime: 'nodejs', state: 'deleted_remotely' }],
      });
    });

    test('an action changed only locally stays deployed', async ({
      client,
      processMocks,
      syncRecord,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([
        {
          name: 'add-border',
          filePath: '/project/canup/actions/add-border.js',
          language: 'nodejs',
        },
      ]);
      client.listActions.mockResolvedValue([deployed('add-border', 'last deploy')]);
      syncRecord.readSyncRecord.mockReturnValue({
        actions: { 'add-border': { hash: contentHash('last deploy') } },
      });

      await runStatus();

      const output = allConsoleOutput(processMocks.log);
      expect(output).toMatch(/add-border +JavaScript\/TypeScript +✓ deployed/);
      expect(output).not.toContain('dashboard');
    });

    test('without a record, a local file that differs from CanUp is not called changed', async ({
      client,
      processMocks,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([
        {
          name: 'add-border',
          filePath: '/project/canup/actions/add-border.js',
          language: 'nodejs',
        },
      ]);
      client.listActions.mockResolvedValue([deployed('add-border', 'dashboard edit')]);

      await runStatus();

      expect(allConsoleOutput(processMocks.log)).toMatch(
        /add-border +JavaScript\/TypeScript +✓ deployed/,
      );
    });
  });
});
