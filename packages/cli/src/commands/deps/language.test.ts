import { describe, expect, vi } from 'vitest';
import { test, client, output, project, actionsDiscovery } from '#test/fixtures.js';

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../../config/actions-discovery.js', () => actionsDiscovery);

vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../../ui/output.js', () => output);

const NODE_ACTION = {
  name: 'add-border',
  filePath: '/project/canup/actions/add-border.js',
  language: 'nodejs',
};
const OTHER_NODE_ACTION = {
  name: 'zoom',
  filePath: '/project/canup/actions/zoom.ts',
  language: 'nodejs',
};
const PYTHON_ACTION = {
  name: 'summarize',
  filePath: '/project/canup/actions/summarize.py',
  language: 'python',
};

async function runDeps(...args: string[]): Promise<void> {
  const { registerDepsCommand } = await import('../../commands/deps/index.js');
  const { Command } = await import('commander');
  const program = new Command();
  registerDepsCommand(program);
  await program.parseAsync(['deps', ...args], { from: 'user' });
}

describe('the deps language without -l', () => {
  test.for([
    { command: ['add', 'slugify'], call: 'addDeps' },
    { command: ['list'], call: 'listDeps' },
    { command: ['remove', 'slugify'], call: 'removeDep' },
    { command: ['clear', '--yes'], call: 'clearDeps' },
  ] as const)(
    '`deps $command.0` takes the one language every action uses',
    async ({ command, call }, { client, processMocks }) => {
      actionsDiscovery.discoverActions.mockReturnValue([NODE_ACTION, OTHER_NODE_ACTION]);
      // Packages CanUp already built: nothing to wait for.
      client.addDeps.mockResolvedValue({ cached: true, packages: [], layerSize: 0 });
      client.removeDep.mockResolvedValue({ deleted: 'slugify', status: 'cleared' });

      await runDeps(...command);

      expect(actionsDiscovery.discoverActions).toHaveBeenCalledWith('/project/canup/actions');
      expect(client[call].mock.calls[0].slice(0, 2)).toEqual(['test-app-id', 'nodejs']);
      expect(processMocks.exit).not.toHaveBeenCalled();
    },
  );

  test('actions in two languages: asks for -l, naming both, and calls nothing', async ({
    client,
    output,
    processMocks,
  }) => {
    actionsDiscovery.discoverActions.mockReturnValue([NODE_ACTION, PYTHON_ACTION]);
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });

    await expect(runDeps('add', 'slugify')).rejects.toThrow('process.exit');

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'Your actions use JavaScript/TypeScript and Python.',
    );
    expect(output.hint).toHaveBeenCalledExactlyOnceWith(
      'Pass `-l typescript`, `-l javascript` or `-l python`.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
    expect(client.addDeps).not.toHaveBeenCalled();
  });

  test('no action files: asks for -l and calls nothing', async ({
    client,
    output,
    processMocks,
  }) => {
    actionsDiscovery.discoverActions.mockReturnValue([]);
    processMocks.exit.mockImplementation(() => {
      throw new Error('process.exit');
    });

    await expect(runDeps('list')).rejects.toThrow('process.exit');

    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'No action files to tell the language from.',
    );
    expect(output.hint).toHaveBeenCalledExactlyOnceWith(
      'Pass `-l typescript`, `-l javascript` or `-l python`.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
    expect(client.listDeps).not.toHaveBeenCalled();
  });

  test('-l wins over the actions, without looking at them', async ({ client }) => {
    await runDeps('list', '-l', 'python');

    expect(actionsDiscovery.discoverActions).not.toHaveBeenCalled();
    expect(client.listDeps).toHaveBeenCalledWith('test-app-id', 'python');
  });
});
