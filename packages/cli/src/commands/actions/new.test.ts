import { describe, expect, vi, type Mock } from 'vitest';
import { CanupError } from '@canup/contracts';
import {
  test,
  output,
  client,
  spinner,
  project,
  projectConfig,
  actionsDiscovery,
  syncRecord,
  type MockSpinner,
} from '#test/fixtures.js';

const { mockExistsSync, mockWriteFileSync, mockMkdirSync } = vi.hoisted(() => ({
  mockExistsSync: vi.fn(),
  mockWriteFileSync: vi.fn(),
  mockMkdirSync: vi.fn(),
}));

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../../config/project-config.js', () => projectConfig);

vi.mock('../../config/actions-discovery.js', () => actionsDiscovery);

vi.mock('../../config/sync-record.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../config/sync-record.js')>()),
  ...syncRecord,
}));

vi.mock('../../ui/spinner.js', () => spinner);

vi.mock('../../ui/output.js', () => output);

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  return {
    ...original,
    existsSync: mockExistsSync,
    writeFileSync: mockWriteFileSync,
    mkdirSync: mockMkdirSync,
  };
});

describe('actions new command', () => {
  test('creates python action with .py extension and python template', async ({
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsNewAction(actions);

    await program.parseAsync(['actions', 'new', 'my-action', '--language', 'python'], {
      from: 'user',
    });

    expect(mockWriteFileSync).toHaveBeenCalledWith(
      '/project/canup/actions/my-action.py',
      expect.stringContaining('def handler'),
    );
    expect(output.success).toHaveBeenCalledWith('Created my-action');
    expect(output.label).toHaveBeenCalledWith('File', '/project/canup/actions/my-action.py');
  });

  test('creates a nodejs action with .js extension and nodejs template', async ({
    output,
    processMocks,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsNewAction(actions);

    await program.parseAsync(['actions', 'new', 'my-action', '--language', 'nodejs'], {
      from: 'user',
    });

    expect(mockWriteFileSync).toHaveBeenCalledWith(
      '/project/canup/actions/my-action.js',
      expect.stringContaining('export async function handler'),
    );
    expect(output.success).toHaveBeenCalledWith('Created my-action');
    expect(output.label).toHaveBeenCalledWith('File', '/project/canup/actions/my-action.js');
    // The button finds the action only once it's deployed: say so after the test.
    expect(output.hint).toHaveBeenCalledExactlyOnceWith(
      'Edit the handler, test it with `npx @canup/cli actions test my-action`, then deploy it with `npx @canup/cli deploy my-action`.',
    );
  });

  test('rejects invalid action name', async ({ client, output, processMocks }) => {
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });

    await expect(runNew('A')).rejects.toThrow('process.exit');

    expect(output.error).toHaveBeenCalledWith('Invalid action name: A');
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
    expect(client.createTrackOnlyAction).not.toHaveBeenCalled();
  });

  test('constructor is refused and no file is written', async ({ output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });

    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');
    const program = new Command();
    registerActionsNewAction(program.command('actions'));

    await expect(
      program.parseAsync(['actions', 'new', 'constructor'], { from: 'user' }),
    ).rejects.toThrow('process.exit');

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'Action name "constructor" is reserved. Choose another name.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
    expect(mockWriteFileSync).not.toHaveBeenCalled();
  });

  test('rejects invalid language', async ({ output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(true);
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });

    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsNewAction(actions);

    await expect(
      program.parseAsync(['actions', 'new', 'my-action', '--language', 'ruby'], { from: 'user' }),
    ).rejects.toThrow('process.exit');

    expect(output.error).toHaveBeenCalledWith(
      'Invalid language: "ruby". Use typescript, javascript or python.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(2);
  });

  test('rejects when file already exists', async ({ output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(true);

    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsNewAction(actions);

    await program.parseAsync(['actions', 'new', 'my-action', '--language', 'nodejs'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith(
      'Action file already exists: /project/canup/actions/my-action.js',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('creates actions directory via mkdirSync', async ({ processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsNewAction(actions);

    await program.parseAsync(['actions', 'new', 'my-action', '--language', 'nodejs'], {
      from: 'user',
    });

    expect(mockMkdirSync).toHaveBeenCalledWith('/project/canup/actions', { recursive: true });
  });

  test('every template documents the camelCase context keys', async ({ processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');

    for (const lang of ['python', 'javascript', 'typescript']) {
      const program = new Command();
      registerActionsNewAction(program.command('actions'));
      await program.parseAsync(['actions', 'new', `my-${lang}`, '--language', lang], {
        from: 'user',
      });
    }

    const templates = mockWriteFileSync.mock.calls.map(([, content]) => content as string);
    expect(templates).toHaveLength(3);
    for (const template of templates) {
      expect(template).toMatch(/userId[\s\S]*brandId[\s\S]*appId[\s\S]*runId/);
      expect(template).not.toMatch(/user_id|brand_id|app_id|run_id|invocationId|invocation_id/);
    }
  });

  test.for([
    ['typescript', '.ts'],
    ['javascript', '.js'],
    ['nodejs', '.js'],
    ['python', '.py'],
  ] as const)('--language %s creates a %s file', async ([language, extension]) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    await runNew('add-border', '--language', language);

    expect(mockWriteFileSync).toHaveBeenCalledWith(
      `/project/canup/actions/add-border${extension}`,
      expect.stringContaining('Hello from add-border!'),
    );
  });

  // Canva's starter kit is TypeScript, so the file comes with the types of
  // what the handler gets, in syntax Node runs by removing the types.
  test('the TypeScript file types params and context', async () => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    await runNew('add-border', '--language', 'typescript');

    const template = String(mockWriteFileSync.mock.calls[0]?.[1]);
    expect(template).toContain('export async function handler(params: Params, context: Context)');
    expect(template).toMatch(/interface Context \{[\s\S]*runId: string;/);
    expect(template).not.toMatch(/\benum\b|\bnamespace\b/);
  });

  // Canva's starter kit lints canup/ as browser code, where a bare `process`
  // fails no-undef: the JavaScript file says to import it, as Node allows.
  test('the JavaScript file documents params and context, and how to read a secret', async () => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    await runNew('add-border', '--language', 'javascript');

    const template = String(mockWriteFileSync.mock.calls[0]?.[1]);
    expect(template).toMatch(
      /@param \{\{ userId: string, brandId: string, appId: string, runId: string \}\} context/,
    );
    expect(template).toContain(
      '// once this file starts with: import process from "node:process";',
    );
    const code = template.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    expect(code).not.toContain('process');
  });

  test('--help names the three languages', async () => {
    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');
    const program = new Command();
    registerActionsNewAction(program.command('actions'));

    const help = program.commands[0]?.commands[0]?.helpInformation() ?? '';

    expect(help).toContain('typescript, javascript or python');
  });

  test('template contains the action name', async ({ processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    const { Command } = await import('commander');
    const { registerActionsNewAction } = await import('../../commands/actions/new.js');

    const program = new Command();
    const actions = program.command('actions');
    registerActionsNewAction(actions);

    await program.parseAsync(['actions', 'new', 'greeting', '--language', 'python'], {
      from: 'user',
    });

    expect(mockWriteFileSync).toHaveBeenCalledWith(
      expect.any(String),
      expect.stringContaining('Hello from greeting!'),
    );
  });

  test('a new file forgets an earlier action of that name in the sync record', async ({
    syncRecord,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    await runNew('add-border', '--language', 'nodejs');

    expect(syncRecord.forgetSynced).toHaveBeenCalledExactlyOnceWith('/project/canup', 'add-border');
  });

  describe('without --language: track only', () => {
    test('creates the action on CanUp without code, writes no file, and says what to add', async ({
      client,
      spinner,
      output,
      processMocks,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      client.listActions.mockResolvedValue([]);
      client.createTrackOnlyAction.mockResolvedValue({
        action: { slug: 'add-caption', language: null, deployed: false, contentHash: null },
        lambdaReady: true,
        addedToPlans: [{ planName: 'Free', quota: 3, interval: 'lifetime' }],
      });

      await runNew('add-caption');

      expect(client.createTrackOnlyAction).toHaveBeenCalledExactlyOnceWith(
        'test-app-id',
        'add-caption',
      );
      expect(spinner.createSpinner).toHaveBeenCalledExactlyOnceWith('Creating add-caption...');
      expect(startedSpinner(spinner).succeed).toHaveBeenCalledExactlyOnceWith(
        'Created add-caption on CanUp (track only)',
      );
      expect(mockWriteFileSync).not.toHaveBeenCalled();
      expect(output.info).toHaveBeenCalledWith(
        'Added to your plans: Free 3 in total. Change it in the dashboard under Actions → add-caption → Credits.',
      );
      expect(output.hint).toHaveBeenCalledWith(
        'Add <ActionButton action="add-caption"> to your app; each click uses one credit.',
      );
      expect(output.hint).toHaveBeenCalledWith(
        'To run its code on CanUp instead: `npx @canup/cli actions new add-caption --language typescript` (or javascript, or python), then deploy it.',
      );
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('--track-only, from before track only was the default, still makes one', async ({
      client,
      processMocks,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      client.listActions.mockResolvedValue([]);
      client.createTrackOnlyAction.mockResolvedValue({
        action: { slug: 'add-caption', language: null, deployed: false, contentHash: null },
        lambdaReady: true,
        addedToPlans: [],
      });

      await runNew('add-caption', '--track-only');

      expect(client.createTrackOnlyAction).toHaveBeenCalledExactlyOnceWith(
        'test-app-id',
        'add-caption',
      );
      expect(mockWriteFileSync).not.toHaveBeenCalled();
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('--track-only with --language is refused before anything is made', async ({
      client,
      processMocks,
    }) => {
      processMocks.exit.mockImplementation(() => {
        throw new Error('process.exit');
      });
      using stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);

      await expect(runNew('add-caption', '--track-only', '--language', 'python')).rejects.toThrow(
        'process.exit',
      );

      expect(stderr).toHaveBeenCalledWith(expect.stringContaining('cannot be used with option'));
      expect(client.createTrackOnlyAction).not.toHaveBeenCalled();
      expect(mockWriteFileSync).not.toHaveBeenCalled();
    });

    test('refuses a name CanUp already has, changing nothing, the spinner ending in fail', async ({
      client,
      output,
      processMocks,
      spinner,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      client.listActions.mockResolvedValue([{ slug: 'add-border', contentHash: 'abc' }]);
      processMocks.exit.mockImplementation(() => {
        throw new Error('process.exit');
      });

      await expect(runNew('add-border')).rejects.toThrow('process.exit');

      expect(output.error).toHaveBeenCalledWith('CanUp already has an action named add-border.');
      expect(client.createTrackOnlyAction).not.toHaveBeenCalled();
      expect(spinner.createSpinner).toHaveBeenCalledExactlyOnceWith('Creating add-border...');
      expect(startedSpinner(spinner).fail).toHaveBeenCalledWith('Creating add-border...');
      expect(startedSpinner(spinner).succeed).not.toHaveBeenCalled();
    });

    test('refuses a name this project has a file for', async ({ client, output, processMocks }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      actionsDiscovery.resolveActionByName.mockReturnValue({
        name: 'add-border',
        filePath: '/project/canup/actions/add-border.js',
        language: 'nodejs',
      });
      processMocks.exit.mockImplementation(() => {
        throw new Error('process.exit');
      });

      await expect(runNew('add-border')).rejects.toThrow('process.exit');

      expect(output.error).toHaveBeenCalledWith('canup/actions/add-border.js already exists.');
      expect(output.hint).toHaveBeenCalledWith(
        'Deploy it with `npx @canup/cli deploy add-border`, or delete it to make add-border track only.',
      );
      expect(client.createTrackOnlyAction).not.toHaveBeenCalled();
    });

    test('an API error is reported and exits 1', async ({
      client,
      output,
      processMocks,
      spinner,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      client.listActions.mockResolvedValue([]);
      client.createTrackOnlyAction.mockRejectedValue(
        new CanupError('INTERNAL_ERROR', 'Server error', 500),
      );

      await runNew('add-caption');

      expect(output.error).toHaveBeenCalledWith('Server error');
      expect(startedSpinner(spinner).fail).toHaveBeenCalledExactlyOnceWith(
        'Creating add-caption...',
      );
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });

    test('still checks the name', async ({ client, output, processMocks }) => {
      processMocks.exit.mockImplementation(() => {
        throw new Error('process.exit');
      });

      await expect(runNew('Add Caption')).rejects.toThrow('process.exit');

      expect(output.error).toHaveBeenCalledWith('Invalid action name: Add Caption');
      expect(processMocks.exit).toHaveBeenCalledWith(2);
      expect(client.createTrackOnlyAction).not.toHaveBeenCalled();
    });
  });
});

async function runNew(...args: string[]): Promise<void> {
  const { Command } = await import('commander');
  const { registerActionsNewAction } = await import('../../commands/actions/new.js');
  const program = new Command();
  registerActionsNewAction(program.command('actions'));
  await program.parseAsync(['actions', 'new', ...args], { from: 'user' });
}

/** The spinner double the command started. */
function startedSpinner(spinner: MockSpinner): { succeed: Mock; fail: Mock } {
  return spinner.createSpinner.mock.results[0]?.value as { succeed: Mock; fail: Mock };
}
