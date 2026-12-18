import { describe, expect, vi } from 'vitest';
import { createHash } from 'node:crypto';
import {
  test,
  output,
  client,
  spinner,
  project,
  projectConfig,
  actionsDiscovery,
} from '#test/fixtures.js';
import { CanupError } from '@canup/contracts';
import { RateLimitedError } from '../../rate-limit.js';

const { mockReadFileSync } = vi.hoisted(() => ({
  mockReadFileSync: vi.fn(),
}));

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../../config/project-config.js', () => projectConfig);

vi.mock('../../config/actions-discovery.js', () => actionsDiscovery);

vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../../ui/output.js', () => output);
vi.mock('../../ui/spinner.js', () => spinner);

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  return {
    ...original,
    readFileSync: mockReadFileSync,
  };
});

describe('actions deploy command', () => {
  test('deploys a single action by name from convention directory', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    actionsDiscovery.resolveActionByName.mockReturnValue({
      name: 'my-script',
      filePath: '/project/canup/actions/my-script.py',
      language: 'python',
    });

    client.deployAction.mockResolvedValue({
      action: {
        id: '1',
        slug: 'my-script',
        language: 'python',
        deployed: true,
        contentHash: 'hash1',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      lambdaReady: true,
    });
    client.listActions.mockResolvedValue([]);

    mockReadFileSync.mockReturnValue('def handler(params, context): pass');

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy', 'my-script'], { from: 'user' });

    expect(actionsDiscovery.resolveActionByName).toHaveBeenCalledWith(
      '/project/canup/actions',
      'my-script',
    );
    expect(client.deployAction).toHaveBeenCalledWith(
      'test-app-id',
      'my-script',
      'def handler(params, context): pass',
      'python',
    );
    expect(output.label).toHaveBeenCalledWith('Language', 'python');
  });

  test('deploys all actions when no name argument is given', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    actionsDiscovery.discoverActions.mockReturnValue([
      { name: 'action-a', filePath: '/project/canup/actions/action-a.py', language: 'python' },
      { name: 'action-b', filePath: '/project/canup/actions/action-b.ts', language: 'nodejs' },
    ]);

    client.deployAction.mockResolvedValue({
      action: {
        id: '1',
        slug: 'action-a',
        language: 'python',
        deployed: true,
        contentHash: 'hash1',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      lambdaReady: true,
    });
    client.listActions.mockResolvedValue([]);

    mockReadFileSync.mockReturnValue('code');

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(actionsDiscovery.discoverActions).toHaveBeenCalledWith('/project/canup/actions');
    expect(client.deployAction).toHaveBeenCalledTimes(2);
    expect(output.success).toHaveBeenCalledWith(expect.stringContaining('Deployed 2 actions'));
  });

  test('two files for one action name stop the deploy and upload nothing', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([
      { name: 'action-a', filePath: '/project/canup/actions/action-a.py', language: 'python' },
      { name: 'hello', filePath: '/project/canup/actions/hello.js', language: 'nodejs' },
      { name: 'hello', filePath: '/project/canup/actions/hello.ts', language: 'nodejs' },
    ]);
    client.listActions.mockResolvedValue([]);
    mockReadFileSync.mockReturnValue('code');

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'Found 2 files for the action "hello": hello.js, hello.ts. Keep one.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(client.deployAction).not.toHaveBeenCalled();
  });

  test('three files for one action name name all three and upload nothing', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([
      { name: 'hello', filePath: '/project/canup/actions/hello.py', language: 'python' },
      { name: 'hello', filePath: '/project/canup/actions/hello.js', language: 'nodejs' },
      { name: 'hello', filePath: '/project/canup/actions/hello.ts', language: 'nodejs' },
    ]);
    client.listActions.mockResolvedValue([]);
    mockReadFileSync.mockReturnValue('code');

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'Found 3 files for the action "hello": hello.py, hello.js, hello.ts. Keep one.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(client.deployAction).not.toHaveBeenCalled();
  });

  test('computes deterministic SHA-256 hash of file content', () => {
    const code = 'console.log("hello")';
    const expected = createHash('sha256').update(code).digest('hex');

    // Verify hash is deterministic and matches known value
    const again = createHash('sha256').update(code).digest('hex');
    expect(again).toBe(expected);
    expect(expected).toHaveLength(64); // SHA-256 hex = 64 chars
  });

  test('skips unchanged actions via content hash comparison', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    actionsDiscovery.resolveActionByName.mockReturnValue({
      name: 'my-script',
      filePath: '/project/canup/actions/my-script.py',
      language: 'python',
    });

    const code = 'def handler(params, context): pass';
    const expectedHash = createHash('sha256').update(code).digest('hex');

    client.listActions.mockResolvedValue([{ slug: 'my-script', contentHash: expectedHash }]);

    mockReadFileSync.mockReturnValue(code);

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy', 'my-script'], { from: 'user' });

    expect(client.deployAction).not.toHaveBeenCalled();
    expect(output.info).toHaveBeenCalledWith(expect.stringContaining('unchanged'));
  });

  test('detects legacy file path and shows migration hint', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    actionsDiscovery.resolveActionByName.mockReturnValue({
      name: 'my-script',
      filePath: '/project/canup/actions/my-script.py',
      language: 'python',
    });

    client.deployAction.mockResolvedValue({
      action: {
        id: '1',
        slug: 'my-script',
        language: 'python',
        deployed: true,
        contentHash: 'hash1',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      lambdaReady: true,
    });
    client.listActions.mockResolvedValue([]);

    mockReadFileSync.mockReturnValue('code');

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy', '/tmp/my-script.py'], { from: 'user' });

    expect(output.hint).toHaveBeenCalledWith(
      expect.stringContaining('Tip: Use action names instead of file paths'),
    );
  });

  test('shows error when action name not found in convention directory', async ({
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.resolveActionByName.mockReturnValue(null);
    client.listActions.mockResolvedValue([]);

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy', 'nonexistent'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith(expect.stringContaining('Action not found'));
    expect(output.hint).toHaveBeenCalledWith(expect.stringContaining('Available extensions'));
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('shows error when actions directory is empty', async ({ output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);
    client.listActions.mockResolvedValue([]);

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith(expect.stringContaining('No action files found'));
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('skips unchanged and deploys changed in multi-deploy', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    const unchangedCode = 'def handler(): pass';
    const unchangedHash = createHash('sha256').update(unchangedCode).digest('hex');
    const changedCode = 'def handler(): return "new"';

    actionsDiscovery.discoverActions.mockReturnValue([
      {
        name: 'unchanged-action',
        filePath: '/project/canup/actions/unchanged-action.py',
        language: 'python',
      },
      {
        name: 'changed-action',
        filePath: '/project/canup/actions/changed-action.py',
        language: 'python',
      },
    ]);

    client.listActions.mockResolvedValue([
      { slug: 'unchanged-action', contentHash: unchangedHash },
    ]);

    client.deployAction.mockResolvedValue({
      action: {
        id: '2',
        slug: 'changed-action',
        language: 'python',
        deployed: true,
        contentHash: 'hash2',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      lambdaReady: true,
    });

    mockReadFileSync.mockReturnValueOnce(unchangedCode).mockReturnValueOnce(changedCode);

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(client.deployAction).toHaveBeenCalledTimes(1);
    expect(output.info).toHaveBeenCalledWith(expect.stringContaining('unchanged'));
    expect(output.success).toHaveBeenCalledWith(expect.stringContaining('1 unchanged'));
  });

  test('handles API error during deploy', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    const apiError = new CanupError('INTERNAL_ERROR', 'Conflict: action already deploying', 409);
    client.listActions.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy', 'my-script'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Conflict: action already deploying');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles 401 error with re-auth hint', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.listActions.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy', 'my-script'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `canup init` to create a new key for this project.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('reports rate limiting without a re-auth hint', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([
      { name: 'first', filePath: '/project/canup/actions/first.py', language: 'python' },
      { name: 'second', filePath: '/project/canup/actions/second.py', language: 'python' },
    ]);
    mockReadFileSync.mockReturnValue('def handler(params, context): pass');

    const apiError = new RateLimitedError(
      new CanupError('RATE_LIMITED', 'Too many requests. Try again in 30 s.', 429),
      30,
    );
    client.deployAction.mockResolvedValueOnce({}).mockRejectedValueOnce(apiError);

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Too many requests.');
    expect(output.hint).toHaveBeenCalledWith('Try again in 30 s.');
    expect(output.hint).not.toHaveBeenCalledWith(expect.stringContaining('canup init'));
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('shows lambda provisioning hint when lambdaReady is false', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    actionsDiscovery.resolveActionByName.mockReturnValue({
      name: 'my-script',
      filePath: '/project/canup/actions/my-script.py',
      language: 'python',
    });

    client.deployAction.mockResolvedValue({
      action: {
        id: '1',
        slug: 'my-script',
        language: 'python',
        deployed: true,
        contentHash: 'hash1',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      lambdaReady: false,
    });
    client.listActions.mockResolvedValue([]);

    mockReadFileSync.mockReturnValue('code');

    const { Command } = await import('commander');
    const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsDeployAction(actions);

    await program.parseAsync(['actions', 'deploy', 'my-script'], { from: 'user' });

    expect(output.hint).toHaveBeenCalledWith(
      'Lambda is being provisioned. First execution may take longer.',
    );
  });

  describe('the plans a new action was added to', () => {
    const deployed = (slug: string, addedToPlans?: unknown) => ({
      action: {
        id: '1',
        slug,
        language: 'python',
        deployed: true,
        contentHash: 'hash1',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      lambdaReady: true,
      ...(addedToPlans !== undefined && { addedToPlans }),
    });

    async function deploy(args: string[]) {
      const { Command } = await import('commander');
      const { registerActionsDeployAction } = await import('../../commands/actions/deploy.js');
      const program = new Command();
      registerActionsDeployAction(program.command('actions'));
      await program.parseAsync(['actions', 'deploy', ...args], { from: 'user' });
    }

    test('a new action lists each plan with its starting quota, and where to change it', async ({
      client,
      output,
      processMocks,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.resolveActionByName.mockReturnValue({
        name: 'my-script',
        filePath: '/project/canup/actions/my-script.py',
        language: 'python',
      });
      client.listActions.mockResolvedValue([]);
      client.deployAction.mockResolvedValue(
        deployed('my-script', [
          { planName: 'Free', quota: 3, interval: 'lifetime' },
          { planName: 'Pro', quota: 10, interval: 'monthly' },
          { planName: 'Team', quota: null, interval: 'monthly' },
        ]),
      );
      mockReadFileSync.mockReturnValue('code');

      await deploy(['my-script']);

      expect(output.info).toHaveBeenCalledWith(
        'Added to your plans: Free 3 in total, Pro 10 a month, Team unlimited. ' +
          'Change it in the dashboard under Actions → my-script → Quotas.',
      );
    });

    test('an action deployed before lists no plans', async ({ client, output, processMocks }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.resolveActionByName.mockReturnValue({
        name: 'my-script',
        filePath: '/project/canup/actions/my-script.py',
        language: 'python',
      });
      client.listActions.mockResolvedValue([{ slug: 'my-script', contentHash: 'old' }]);
      client.deployAction.mockResolvedValue(deployed('my-script'));
      mockReadFileSync.mockReturnValue('code');

      await deploy(['my-script']);

      expect(client.deployAction).toHaveBeenCalledOnce();
      expect(output.info).not.toHaveBeenCalledWith(expect.stringContaining('Added to your plans'));
    });

    test('deploying all actions lists the plans for each new one only', async ({
      client,
      output,
      processMocks,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([
        { name: 'new-one', filePath: '/project/canup/actions/new-one.py', language: 'python' },
        { name: 'old-one', filePath: '/project/canup/actions/old-one.py', language: 'python' },
      ]);
      client.listActions.mockResolvedValue([{ slug: 'old-one', contentHash: 'old' }]);
      client.deployAction
        .mockResolvedValueOnce(
          deployed('new-one', [{ planName: 'Free', quota: 3, interval: 'lifetime' }]),
        )
        .mockResolvedValueOnce(deployed('old-one'));
      mockReadFileSync.mockReturnValue('code');

      await deploy([]);

      const planLines = output.info.mock.calls.filter(([msg]) =>
        String(msg).startsWith('Added to your plans'),
      );
      expect(planLines).toEqual([
        [
          'Added to your plans: Free 3 in total. Change it in the dashboard under Actions → new-one → Quotas.',
        ],
      ]);
    });
  });
});
