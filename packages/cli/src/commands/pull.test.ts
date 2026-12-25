import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import {
  test,
  output,
  client,
  spinner,
  project,
  projectConfig,
  syncRecord,
} from '#test/fixtures.js';
import { contentHash } from '../config/sync-record.js';

// Runtimes such as Bun have no `stripTypeScriptTypes` in node:module.
const nodeModule = vi.hoisted(() => ({ hasStripper: true }));
vi.mock('node:module', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:module')>();
  return {
    ...original,
    get stripTypeScriptTypes() {
      return nodeModule.hasStripper ? original.stripTypeScriptTypes : undefined;
    },
  };
});

const { mockExistsSync, mockReadFileSync, mockWriteFileSync, mockMkdirSync } = vi.hoisted(() => ({
  mockExistsSync: vi.fn(),
  mockReadFileSync: vi.fn(),
  mockWriteFileSync: vi.fn(),
  mockMkdirSync: vi.fn(),
}));

vi.mock('../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../config/project-config.js', () => projectConfig);

vi.mock('../config/sync-record.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config/sync-record.js')>()),
  ...syncRecord,
}));

vi.mock('../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../ui/output.js', () => output);
vi.mock('../ui/spinner.js', () => spinner);

vi.mock('node:fs', async (importOriginal) => {
  const original = await importOriginal<typeof import('node:fs')>();
  return {
    ...original,
    existsSync: mockExistsSync,
    readFileSync: mockReadFileSync,
    writeFileSync: mockWriteFileSync,
    mkdirSync: mockMkdirSync,
  };
});

/** Every path exists but another language's action file: the local action is the .py one. */
const onlyPythonFiles = (path: string) => !/\.(js|ts|mjs|mts)$/.test(path);

async function runPull(...args: string[]) {
  const { Command } = await import('commander');
  const { registerPullCommand } = await import('../commands/pull.js');
  const program = new Command();
  registerPullCommand(program);
  await program.parseAsync(['pull', ...args], { from: 'user' });
}

describe('pull command', () => {
  test('pulls new action when no local file exists', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'hello',
        language: 'python',
        deployed: true,
        contentHash: 'abc',
        script: 'print("hi")',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull();

    expect(mockMkdirSync).toHaveBeenCalledWith('/project/canup/actions', { recursive: true });
    expect(mockWriteFileSync).toHaveBeenCalledWith(
      '/project/canup/actions/hello.py',
      'print("hi")',
    );
    expect(output.info).toHaveBeenCalledWith('Pulled hello.py');
    expect(output.success).toHaveBeenCalledWith('Pulled 1 action');
  });

  test('a new Node action is written as .js', async ({ client, output }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'greet',
        language: 'nodejs',
        deployed: true,
        contentHash: 'abc',
        script: 'export default () => "hi"',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull();

    expect(mockWriteFileSync).toHaveBeenCalledExactlyOnceWith(
      '/project/canup/actions/greet.js',
      'export default () => "hi"',
    );
    expect(output.info).toHaveBeenCalledWith('Pulled greet.js');
  });

  test('without a type stripper, as on Bun, a new Node action is written as .ts, which runs either way', async ({
    client,
    output,
    onTestFinished,
  }) => {
    nodeModule.hasStripper = false;
    onTestFinished(() => {
      nodeModule.hasStripper = true;
    });
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);
    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'greet',
        language: 'nodejs',
        deployed: true,
        contentHash: 'abc',
        script: 'export const handler = (p: { name: string }) => p.name;\n',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull();

    expect(output.info).toHaveBeenCalledWith('Pulled greet.ts');
  });

  // CanUp keeps a Node action as it was written, with no file name: the code
  // itself says whether it is TypeScript, as Node reads it.
  test.for([
    ['types', 'export const handler = (p: { name: string }) => p.name;\n', 'greet.ts'],
    ['an enum', 'enum Size { S, M }\nexport const handler = () => Size.S;\n', 'greet.ts'],
    [
      'an import of types alone',
      "import type { P } from 'x';\nexport const handler = () => 1;\n",
      'greet.ts',
    ],
    ['no types', 'export const handler = (p) => p.name;\n', 'greet.js'],
    ['a syntax error', 'export const handler = (p) => ;\n', 'greet.js'],
  ] as const)(
    'a new Node action with %s gets the extension that fits it',
    async ([, script, fileName], { client, output }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      mockExistsSync.mockReturnValue(false);
      client.listActionsWithScript.mockResolvedValue([
        {
          id: '1',
          slug: 'greet',
          language: 'nodejs',
          deployed: true,
          contentHash: 'abc',
          script,
          createdAt: '',
          updatedAt: '',
        },
      ]);

      await runPull();

      expect(mockWriteFileSync).toHaveBeenCalledExactlyOnceWith(
        `/project/canup/actions/${fileName}`,
        script,
      );
      expect(output.info).toHaveBeenCalledWith(`Pulled ${fileName}`);
    },
  );

  test('writes into the existing .js file and creates no .ts', async ({ client, output }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockImplementation(
      (path: string) =>
        path === '/project/canup/actions' || path === '/project/canup/actions/greet.js',
    );
    mockReadFileSync.mockReturnValue('local version');

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'greet',
        language: 'nodejs',
        deployed: true,
        contentHash: 'abc',
        script: 'remote version',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull('--force');

    expect(mockReadFileSync).toHaveBeenCalledWith('/project/canup/actions/greet.js', 'utf-8');
    expect(mockWriteFileSync).toHaveBeenCalledExactlyOnceWith(
      '/project/canup/actions/greet.js',
      'remote version',
    );
    expect(output.info).toHaveBeenCalledWith('Pulled greet.js (overwritten)');
  });

  test('an existing .js file that differs is reported by its name, and no .ts is created', async ({
    client,
    output,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockImplementation(
      (path: string) =>
        path === '/project/canup/actions' || path === '/project/canup/actions/greet.js',
    );
    mockReadFileSync.mockReturnValue('local version');

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'greet',
        language: 'nodejs',
        deployed: true,
        contentHash: 'abc',
        script: 'remote version',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull();

    expect(mockWriteFileSync).not.toHaveBeenCalled();
    expect(output.warn).toHaveBeenCalledExactlyOnceWith(
      'greet.js differs from the deployed greet, and has changes of yours. ' +
        'See how: `npx @canup/cli pull greet --diff`. ' +
        'Take the deployed code with --force, or keep yours: `npx @canup/cli deploy greet --force`.',
    );
  });

  test('a Python action is not written into an existing .js file, even with --force', async ({
    client,
    output,
  }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockImplementation(
      (path: string) =>
        path === '/project/canup/actions' || path === '/project/canup/actions/greet.js',
    );
    mockReadFileSync.mockReturnValue('local version');

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'greet',
        language: 'python',
        deployed: true,
        contentHash: 'abc',
        script: 'def handler(params, context): pass',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull('--force');

    expect(mockWriteFileSync).not.toHaveBeenCalled();
    expect(output.warn).toHaveBeenCalledExactlyOnceWith(
      'greet.js is JavaScript/TypeScript but the deployed greet is Python; not pulled. To take the deployed one, delete greet.js and pull again; to replace it with yours, run `npx @canup/cli deploy greet --force`.',
    );
    expect(output.success).toHaveBeenCalledWith('Pulled 0 actions, 1 skipped');
  });

  test.for([
    [
      'a track-only action',
      null,
      'export-pdf is track only: your app runs it, so CanUp has no code to download.',
    ],
    [
      'a draft with a language but no code',
      'python',
      'export-pdf has no code on CanUp yet: add it in the dashboard, or write it in canup/actions/ and deploy it.',
    ],
  ] as const)(
    'pulling %s by name says it has no code to download',
    async ([, language, message], { client, output, processMocks }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      client.listActionsWithScript.mockResolvedValue([
        {
          id: '1',
          slug: 'export-pdf',
          language,
          deployed: false,
          contentHash: null,
          script: null,
          createdAt: '',
          updatedAt: '',
        },
      ]);

      await runPull('export-pdf');

      expect(mockWriteFileSync).not.toHaveBeenCalled();
      expect(output.info).toHaveBeenCalledExactlyOnceWith(message);
      expect(processMocks.exit).not.toHaveBeenCalled();
    },
  );

  test('skips actions with no deployed script', async ({ client, output }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'empty',
        language: 'python',
        deployed: false,
        contentHash: null,
        script: null,
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull();

    expect(mockWriteFileSync).not.toHaveBeenCalled();
    expect(output.info).toHaveBeenCalledWith('No deployed actions to pull');
  });

  test('detects up-to-date files via hash comparison', async ({ client, output }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    const code = 'print("hello")';
    mockExistsSync.mockImplementation(onlyPythonFiles);
    mockReadFileSync.mockReturnValue(code);

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'hello',
        language: 'python',
        deployed: true,
        contentHash: 'x',
        script: code,
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull();

    expect(mockWriteFileSync).not.toHaveBeenCalled();
    expect(output.success).toHaveBeenCalledWith(expect.stringContaining('1 up to date'));
  });

  test('warns on conflict without --force', async ({ client, output }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockImplementation(onlyPythonFiles);
    mockReadFileSync.mockReturnValue('local version');

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'hello',
        language: 'python',
        deployed: true,
        contentHash: 'x',
        script: 'remote version',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull();

    expect(mockWriteFileSync).not.toHaveBeenCalled();
    expect(output.warn).toHaveBeenCalledWith(expect.stringContaining('hello.py'));
    expect(output.warn).toHaveBeenCalledWith(expect.stringContaining('--force'));
    expect(output.success).toHaveBeenCalledWith(expect.stringContaining('1 skipped'));
  });

  test('overwrites conflicting file with --force', async ({ client, output }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockImplementation(onlyPythonFiles);
    mockReadFileSync.mockReturnValue('local version');

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'hello',
        language: 'python',
        deployed: true,
        contentHash: 'x',
        script: 'remote version',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull('--force');

    expect(mockWriteFileSync).toHaveBeenCalledWith(
      '/project/canup/actions/hello.py',
      'remote version',
    );
    expect(output.info).toHaveBeenCalledWith('Pulled hello.py (overwritten)');
  });

  test('filters to specific slug when provided', async ({ client, output }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
    mockExistsSync.mockReturnValue(false);

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'alpha',
        language: 'python',
        deployed: true,
        contentHash: 'a',
        script: 'a()',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: '2',
        slug: 'beta',
        language: 'python',
        deployed: true,
        contentHash: 'b',
        script: 'b()',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull('alpha');

    expect(mockWriteFileSync).toHaveBeenCalledTimes(1);
    expect(mockWriteFileSync).toHaveBeenCalledWith('/project/canup/actions/alpha.py', 'a()');
  });

  test('exits with error when slug not found', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'alpha',
        language: 'python',
        deployed: true,
        contentHash: 'a',
        script: 'a()',
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull('nonexistent');

    expect(output.error).toHaveBeenCalledWith("Action 'nonexistent' not found");
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles 401 API error with re-auth hint', async ({ client, output, processMocks }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.listActionsWithScript.mockRejectedValue(apiError);

    await runPull();

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli init` to create a new key for this app.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles multiple actions with mixed states', async ({ client, output }) => {
    projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');

    const deployedCode = 'deployed()';

    // Action 1: new file (no local)
    // Action 2: up to date (same hash)
    // Action 3: not deployed (null script)
    mockExistsSync.mockImplementation(
      (path: string) =>
        path === '/project/canup/actions' || (path.includes('existing') && onlyPythonFiles(path)),
    );
    mockReadFileSync.mockReturnValue(deployedCode);

    client.listActionsWithScript.mockResolvedValue([
      {
        id: '1',
        slug: 'new-action',
        language: 'python',
        deployed: true,
        contentHash: 'a',
        script: 'new()',
        createdAt: '',
        updatedAt: '',
      },
      {
        id: '2',
        slug: 'existing',
        language: 'python',
        deployed: true,
        contentHash: 'b',
        script: deployedCode,
        createdAt: '',
        updatedAt: '',
      },
      {
        id: '3',
        slug: 'undeployed',
        language: 'python',
        deployed: false,
        contentHash: null,
        script: null,
        createdAt: '',
        updatedAt: '',
      },
    ]);

    await runPull();

    expect(mockWriteFileSync).toHaveBeenCalledTimes(1);
    expect(mockWriteFileSync).toHaveBeenCalledWith('/project/canup/actions/new-action.py', 'new()');
    expect(output.success).toHaveBeenCalledWith(expect.stringContaining('1 up to date'));
  });

  describe('the sync record', () => {
    const remote = (slug: string, script: string) => ({
      id: slug,
      slug,
      language: 'nodejs' as const,
      deployed: true,
      contentHash: contentHash(script),
      script,
      createdAt: '',
      updatedAt: '',
    });

    test('records the hash of each pulled, overwritten or matching action', async ({
      client,
      syncRecord,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      mockExistsSync.mockImplementation(
        (path: string) =>
          path === '/project/canup/actions' ||
          path === '/project/canup/actions/same.js' ||
          path === '/project/canup/actions/edited.js',
      );
      mockReadFileSync.mockImplementation((path: string) =>
        path.endsWith('same.js') ? 'same code' : 'my local edit',
      );
      client.listActionsWithScript.mockResolvedValue([
        remote('fresh', 'fresh code'),
        remote('same', 'same code'),
        remote('edited', 'dashboard code'),
      ]);

      await runPull('--force');

      expect(syncRecord.recordSynced.mock.calls).toEqual([
        ['/project/canup', 'fresh', contentHash('fresh code')],
        ['/project/canup', 'same', contentHash('same code')],
        ['/project/canup', 'edited', contentHash('dashboard code')],
      ]);
    });

    test('a local file unchanged since the last pull or deploy takes the deployed code without --force', async ({
      client,
      output,
      syncRecord,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      mockExistsSync.mockImplementation(
        (path: string) =>
          path === '/project/canup/actions' || path === '/project/canup/actions/edited.js',
      );
      mockReadFileSync.mockReturnValue('code as last pulled');
      syncRecord.readSyncRecord.mockReturnValue({
        actions: { edited: { hash: contentHash('code as last pulled') } },
      });
      client.listActionsWithScript.mockResolvedValue([remote('edited', 'dashboard code')]);

      await runPull();

      expect(mockWriteFileSync).toHaveBeenCalledWith(
        '/project/canup/actions/edited.js',
        'dashboard code',
      );
      expect(syncRecord.recordSynced).toHaveBeenCalledWith(
        '/project/canup',
        'edited',
        contentHash('dashboard code'),
      );
      expect(output.info).toHaveBeenCalledWith('Pulled edited.js (changed on CanUp)');
      expect(output.warn).not.toHaveBeenCalled();
    });

    test('a local file kept because it differs is not recorded', async ({ client, syncRecord }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      mockExistsSync.mockImplementation(
        (path: string) =>
          path === '/project/canup/actions' || path === '/project/canup/actions/edited.js',
      );
      mockReadFileSync.mockReturnValue('my local edit');
      client.listActionsWithScript.mockResolvedValue([remote('edited', 'dashboard code')]);

      await runPull();

      expect(syncRecord.recordSynced).not.toHaveBeenCalled();
    });
  });

  describe('--diff', () => {
    const remote = (slug: string, script: string) => ({
      id: slug,
      slug,
      language: 'nodejs' as const,
      deployed: true,
      contentHash: contentHash(script),
      script,
      createdAt: '',
      updatedAt: '',
    });

    test('shows how each differing file differs, and writes nothing', async ({
      client,
      output,
      syncRecord,
    }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      mockExistsSync.mockImplementation(
        (path: string) =>
          path === '/project/canup/actions' ||
          path === '/project/canup/actions/edited.js' ||
          path === '/project/canup/actions/same.js',
      );
      mockReadFileSync.mockImplementation((path: string) =>
        path.endsWith('same.js') ? 'same code\n' : 'mine\n',
      );
      client.listActionsWithScript.mockResolvedValue([
        remote('edited', 'dashboard\n'),
        remote('same', 'same code\n'),
        remote('fresh', 'fresh code\n'),
      ]);

      await runPull('--diff');

      expect(output.patch).toHaveBeenCalledExactlyOnceWith(
        expect.stringContaining(
          '--- edited.js (yours)\n+++ edited.js (on CanUp)\n@@ -1,1 +1,1 @@\n-mine\n+dashboard\n',
        ),
      );
      expect(output.info).toHaveBeenCalledWith(
        'fresh is on CanUp only: `npx @canup/cli pull fresh` downloads it.',
      );
      expect(output.info).toHaveBeenLastCalledWith(
        '2 actions differ from the deployed code. Nothing was written.',
      );
      expect(mockWriteFileSync).not.toHaveBeenCalled();
      expect(mockMkdirSync).not.toHaveBeenCalled();
      expect(syncRecord.recordSynced).not.toHaveBeenCalled();
      expect(output.success).not.toHaveBeenCalled();
    });

    test('says so when every file matches', async ({ client, output }) => {
      projectConfig.getActionsDir.mockReturnValue('/project/canup/actions');
      mockExistsSync.mockImplementation(
        (path: string) =>
          path === '/project/canup/actions' || path === '/project/canup/actions/same.js',
      );
      mockReadFileSync.mockReturnValue('same code');
      client.listActionsWithScript.mockResolvedValue([remote('same', 'same code')]);

      await runPull('--diff');

      expect(output.patch).not.toHaveBeenCalled();
      expect(output.info).toHaveBeenCalledExactlyOnceWith('Your files match the deployed code.');
    });
  });
});
