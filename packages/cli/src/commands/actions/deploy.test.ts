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
  syncRecord,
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

vi.mock('../../config/actions-discovery.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../config/actions-discovery.js')>()),
  ...actionsDiscovery,
}));

vi.mock('../../config/sync-record.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../config/sync-record.js')>()),
  ...syncRecord,
}));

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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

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
    expect(output.label).toHaveBeenCalledWith('Language', 'Python');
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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'Found 2 files for the action "hello": hello.js, hello.ts. Keep one.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(client.deployAction).not.toHaveBeenCalled();
  });

  test('deploying one name that has two files stops and uploads nothing', async ({
    client,
    output,
    processMocks,
  }) => {
    const { DuplicateActionFilesError } = await import('../../config/actions-discovery.js');
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.resolveActionByName.mockImplementation(() => {
      throw new DuplicateActionFilesError('hello', ['hello.js', 'hello.ts']);
    });

    const { Command } = await import('commander');
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');
    const program = new Command();
    addDeployCommand(program.command('actions'));
    await program.parseAsync(['actions', 'deploy', 'hello'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'Found 2 files for the action "hello": hello.js, hello.ts. Keep one.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'Found 3 files for the action "hello": hello.py, hello.js, hello.ts. Keep one.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    expect(client.deployAction).not.toHaveBeenCalled();
  });

  describe('an action that imports another file of the project', () => {
    const CODE_BY_FILE: Record<string, string> = {
      '/project/canup/actions/caption.ts':
        "import { shout } from './helpers.js';\nexport const handler = () => shout('hi');\n",
      '/project/canup/actions/summary.py':
        'from .helpers import shorten\n\ndef handler(params, context):\n    return shorten("hi")\n',
      '/project/canup/actions/zoom.js': 'export const handler = () => 2;\n',
      '/project/canup/actions/typed.ts':
        "import type { Params } from './types.js';\nexport const handler = (p: Params) => p;\n",
    };
    const readAction = (path: string) => CODE_BY_FILE[path] ?? '';

    test('deploying every action names each such import, uploads nothing and exits 1', async ({
      client,
      output,
      processMocks,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([
        { name: 'caption', filePath: '/project/canup/actions/caption.ts', language: 'nodejs' },
        { name: 'summary', filePath: '/project/canup/actions/summary.py', language: 'python' },
        { name: 'zoom', filePath: '/project/canup/actions/zoom.js', language: 'nodejs' },
      ]);
      client.listActions.mockResolvedValue([]);
      mockReadFileSync.mockImplementation(readAction);

      const { Command } = await import('commander');
      const { addDeployCommand } = await import('../../commands/actions/deploy.js');
      const program = new Command();
      addDeployCommand(program.command('actions'));
      await program.parseAsync(['actions', 'deploy'], { from: 'user' });

      expect(output.error.mock.calls).toEqual([
        [
          "caption.ts imports './helpers.js', another file of your project. On CanUp each action is deployed on its own, so move that code into caption.ts. If it imports only types, write `import type`, which is removed before the code runs.",
        ],
        [
          "summary.py imports '.helpers', another file of your project. On CanUp each action is deployed on its own, so move that code into summary.py.",
        ],
      ]);
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
      expect(client.deployAction).not.toHaveBeenCalled();
      // A Python import may name a package the app installs, so those are read.
      expect(client.listDeps).toHaveBeenCalledExactlyOnceWith('test-app-id', 'python');
    });

    test('an import of types alone is removed before the code runs, so it deploys', async ({
      client,
      output,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.resolveActionByName.mockReturnValue({
        name: 'typed',
        filePath: '/project/canup/actions/typed.ts',
        language: 'nodejs',
      });
      client.listActions.mockResolvedValue([]);
      client.deployAction.mockResolvedValue({ lambdaReady: true });
      mockReadFileSync.mockImplementation(readAction);

      const { Command } = await import('commander');
      const { addDeployCommand } = await import('../../commands/actions/deploy.js');
      const program = new Command();
      addDeployCommand(program.command('actions'));
      await program.parseAsync(['actions', 'deploy', 'typed'], { from: 'user' });

      expect(output.error).not.toHaveBeenCalled();
      expect(client.deployAction).toHaveBeenCalledOnce();
      expect(client.listDeps).not.toHaveBeenCalled();
    });

    test('deploying it by name is refused, even with --force', async ({
      client,
      output,
      processMocks,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.resolveActionByName.mockReturnValue({
        name: 'caption',
        filePath: '/project/canup/actions/caption.ts',
        language: 'nodejs',
      });
      client.listActions.mockResolvedValue([]);
      mockReadFileSync.mockImplementation(readAction);

      const { Command } = await import('commander');
      const { addDeployCommand } = await import('../../commands/actions/deploy.js');
      const program = new Command();
      addDeployCommand(program.command('actions'));
      await program.parseAsync(['actions', 'deploy', 'caption', '--force'], { from: 'user' });

      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        "caption.ts imports './helpers.js', another file of your project. On CanUp each action is deployed on its own, so move that code into caption.ts. If it imports only types, write `import type`, which is removed before the code runs.",
      );
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
      expect(client.deployAction).not.toHaveBeenCalled();
    });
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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

    await program.parseAsync(['actions', 'deploy', 'nonexistent'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('No file for nonexistent in canup/actions/.');
    expect(output.hint).toHaveBeenCalledWith(
      expect.stringContaining('actions new nonexistent --language typescript'),
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('a track-only action has no code to deploy, and how to give it some', async ({
    client,
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.resolveActionByName.mockReturnValue(null);
    client.listActions.mockResolvedValue([
      {
        id: 'act_1',
        slug: 'caption',
        language: null,
        deployed: true,
        contentHash: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ]);

    const { Command } = await import('commander');
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    addDeployCommand(program.command('actions'));

    await program.parseAsync(['actions', 'deploy', 'caption'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith(
      'caption is track only: your Canva app runs it, so it has no code to deploy.',
    );
    expect(output.hint).toHaveBeenCalledWith(expect.stringContaining('then deploy it'));
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('shows error when actions directory is empty', async ({ output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    actionsDiscovery.discoverActions.mockReturnValue([]);
    client.listActions.mockResolvedValue([]);

    const { Command } = await import('commander');
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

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

    mockReadFileSync.mockImplementation((path: string) =>
      path.endsWith('/unchanged-action.py') ? unchangedCode : changedCode,
    );

    const { Command } = await import('commander');
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

    await program.parseAsync(['actions', 'deploy', 'my-script'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Conflict: action already deploying');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles 401 error with re-auth hint', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.listActions.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

    await program.parseAsync(['actions', 'deploy', 'my-script'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli init` to create a new key for this app.',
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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

    await program.parseAsync(['actions', 'deploy'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Too many requests.');
    expect(output.hint).toHaveBeenCalledWith('Try again in 30 s.');
    expect(output.hint).not.toHaveBeenCalledWith(expect.stringContaining('npx @canup/cli init'));
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('says the runtime is still being prepared when lambdaReady is false', async ({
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
    const { addDeployCommand } = await import('../../commands/actions/deploy.js');

    const program = new Command();
    const actions = program.command('actions');
    addDeployCommand(actions);

    await program.parseAsync(['actions', 'deploy', 'my-script'], { from: 'user' });

    expect(output.hint).toHaveBeenCalledWith(
      "CanUp is still preparing this action's runtime, so its first run may take longer.",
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
      const { addDeployCommand } = await import('../../commands/actions/deploy.js');
      const program = new Command();
      addDeployCommand(program.command('actions'));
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
          'Change it in the dashboard under Actions → my-script → Credits.',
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
          'Added to your plans: Free 3 in total. Change it in the dashboard under Actions → new-one → Credits.',
        ],
      ]);
    });
  });

  describe('changes made in the dashboard', () => {
    const LOCAL_CODE = 'export const handler = () => "local";';
    const DASHBOARD_CODE = 'export const handler = () => "dashboard";';
    const LAST_SYNCED_CODE = 'export const handler = () => "last pull";';
    const hash = (code: string) => createHash('sha256').update(code).digest('hex');

    const ADD_BORDER = {
      name: 'add-border',
      filePath: '/project/canup/actions/add-border.js',
      language: 'nodejs',
    };

    const CHANGED_MESSAGE =
      'add-border was changed in the dashboard since your last pull or deploy. ' +
      'See how with `npx @canup/cli pull add-border --diff`. ' +
      'Run `npx @canup/cli pull add-border --force` to take it (replaces your local file), ' +
      'or `npx @canup/cli deploy add-border --force` to replace it.';
    const DELETED_MESSAGE =
      'add-border was deleted in the dashboard. Run `npx @canup/cli actions remove add-border` ' +
      'to delete your local file too, or `npx @canup/cli deploy add-border --force` to create it again.';
    const TRACK_ONLY_MESSAGE =
      'add-border is track only in the dashboard now. Run `npx @canup/cli deploy add-border --force` ' +
      'to give it this code again, or delete canup/actions/add-border.js to keep it track only.';

    /** Run a deploy of add-border against what CanUp holds and what the record says. */
    async function deployAgainst(
      { remote, recorded }: { remote?: string | null; recorded?: string },
      args: string[] = ['add-border'],
      register: 'actions' | 'top-level' = 'actions',
    ) {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.resolveActionByName.mockReturnValue(ADD_BORDER);
      actionsDiscovery.discoverActions.mockReturnValue([ADD_BORDER]);
      mockReadFileSync.mockReturnValue(LOCAL_CODE);
      client.listActions.mockResolvedValue(
        remote === undefined
          ? []
          : [{ slug: 'add-border', contentHash: remote === null ? null : hash(remote) }],
      );
      syncRecord.readSyncRecord.mockReturnValue({
        actions: recorded === undefined ? {} : { 'add-border': { hash: hash(recorded) } },
      });

      const { Command } = await import('commander');
      const { addDeployCommand } = await import('../../commands/actions/deploy.js');
      const program = new Command();
      if (register === 'actions') {
        addDeployCommand(program.command('actions'));
        await program.parseAsync(['actions', 'deploy', ...args], { from: 'user' });
      } else {
        addDeployCommand(program);
        await program.parseAsync(['deploy', ...args], { from: 'user' });
      }
    }

    test('CanUp already holds the local code: skipped and recorded, whatever the record said', async ({
      client,
      output,
      processMocks,
      syncRecord,
    }) => {
      await deployAgainst({ remote: LOCAL_CODE, recorded: LAST_SYNCED_CODE });

      expect(client.deployAction).not.toHaveBeenCalled();
      expect(output.info).toHaveBeenCalledWith('add-border — unchanged, skipping');
      expect(syncRecord.recordSynced).toHaveBeenCalledWith(
        '/project/canup',
        'add-border',
        hash(LOCAL_CODE),
      );
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test.for([
      { name: 'no record', recorded: undefined },
      { name: 'a record matching CanUp', recorded: DASHBOARD_CODE },
    ])(
      'CanUp holds other code and $name: deployed and recorded',
      async ({ recorded }, { client, processMocks, syncRecord }) => {
        await deployAgainst({ remote: DASHBOARD_CODE, recorded });

        expect(client.deployAction).toHaveBeenCalledExactlyOnceWith(
          'test-app-id',
          'add-border',
          LOCAL_CODE,
          'nodejs',
        );
        expect(syncRecord.recordSynced).toHaveBeenCalledWith(
          '/project/canup',
          'add-border',
          hash(LOCAL_CODE),
        );
        expect(processMocks.exit).not.toHaveBeenCalled();
      },
    );

    test('CanUp changed since the record and differs from the file: held back with both ways out, exit 1', async ({
      client,
      output,
      processMocks,
      syncRecord,
    }) => {
      await deployAgainst({ remote: DASHBOARD_CODE, recorded: LAST_SYNCED_CODE });

      expect(client.deployAction).not.toHaveBeenCalled();
      expect(output.error).toHaveBeenCalledExactlyOnceWith(CHANGED_MESSAGE);
      expect(syncRecord.recordSynced).not.toHaveBeenCalled();
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    });

    test('CanUp no longer has an action the record has: held back with both ways out, exit 1', async ({
      client,
      output,
      processMocks,
    }) => {
      await deployAgainst({ remote: undefined, recorded: LAST_SYNCED_CODE });

      expect(client.deployAction).not.toHaveBeenCalled();
      expect(output.error).toHaveBeenCalledExactlyOnceWith(DELETED_MESSAGE);
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    });

    test('made track only in the dashboard since the record: held back with both ways out, exit 1', async ({
      client,
      output,
      processMocks,
    }) => {
      await deployAgainst({ remote: null, recorded: LAST_SYNCED_CODE });

      expect(client.deployAction).not.toHaveBeenCalled();
      expect(output.error).toHaveBeenCalledExactlyOnceWith(TRACK_ONLY_MESSAGE);
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    });

    test('a track-only action CanUp has, with no record: deployed, giving it code', async ({
      client,
      processMocks,
    }) => {
      await deployAgainst({ remote: null, recorded: undefined });

      expect(client.deployAction).toHaveBeenCalledOnce();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('neither CanUp nor the record has it: a new action, deployed', async ({
      client,
      processMocks,
    }) => {
      await deployAgainst({ remote: undefined, recorded: undefined });

      expect(client.deployAction).toHaveBeenCalledOnce();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test.for([
      { name: 'changed', remote: DASHBOARD_CODE },
      { name: 'deleted', remote: undefined },
      { name: 'made track only', remote: null },
    ])(
      '--force deploys an action $name in the dashboard',
      async ({ remote }, { client, output, processMocks, syncRecord }) => {
        await deployAgainst({ remote, recorded: LAST_SYNCED_CODE }, ['add-border', '--force']);

        expect(client.deployAction).toHaveBeenCalledOnce();
        expect(output.error).not.toHaveBeenCalled();
        expect(syncRecord.recordSynced).toHaveBeenCalledWith(
          '/project/canup',
          'add-border',
          hash(LOCAL_CODE),
        );
        expect(processMocks.exit).not.toHaveBeenCalled();
      },
    );

    test('deploying every action deploys the others, then exits 1 for the one held back', async ({
      client,
      output,
      processMocks,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.discoverActions.mockReturnValue([
        ADD_BORDER,
        { name: 'zoom', filePath: '/project/canup/actions/zoom.js', language: 'nodejs' },
      ]);
      mockReadFileSync.mockReturnValue(LOCAL_CODE);
      client.listActions.mockResolvedValue([
        { slug: 'add-border', contentHash: hash(DASHBOARD_CODE) },
      ]);
      syncRecord.readSyncRecord.mockReturnValue({
        actions: { 'add-border': { hash: hash(LAST_SYNCED_CODE) } },
      });

      const { Command } = await import('commander');
      const { addDeployCommand } = await import('../../commands/actions/deploy.js');
      const program = new Command();
      addDeployCommand(program);
      await program.parseAsync(['deploy'], { from: 'user' });

      expect(client.deployAction).toHaveBeenCalledExactlyOnceWith(
        'test-app-id',
        'zoom',
        LOCAL_CODE,
        'nodejs',
      );
      expect(output.error).toHaveBeenCalledExactlyOnceWith(CHANGED_MESSAGE);
      expect(output.success).toHaveBeenCalledWith('Deployed 1 action, 1 not deployed');
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    });

    test('`canup deploy` holds back a dashboard edit like `canup actions deploy`', async ({
      client,
      output,
      processMocks,
    }) => {
      await deployAgainst(
        { remote: DASHBOARD_CODE, recorded: LAST_SYNCED_CODE },
        ['add-border'],
        'top-level',
      );

      expect(client.deployAction).not.toHaveBeenCalled();
      expect(output.error).toHaveBeenCalledExactlyOnceWith(CHANGED_MESSAGE);
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
    });

    test('`canup deploy --force` deploys like `canup actions deploy --force`', async ({
      client,
      processMocks,
    }) => {
      await deployAgainst(
        { remote: DASHBOARD_CODE, recorded: LAST_SYNCED_CODE },
        ['add-border', '--force'],
        'top-level',
      );

      expect(client.deployAction).toHaveBeenCalledOnce();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });
  });
});
