import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, client, output, spinner, project } from '#test/fixtures.js';
import { BUILD_POLL_INTERVAL_MS } from './_shared.js';

// Mock require-project
vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

// Mock api-client
vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

// Mock output
vi.mock('../../ui/output.js', () => output);

// Mock spinner
vi.mock('../../ui/spinner.js', () => spinner);

describe('deps add command', () => {
  test('adds packages successfully with build polling', async ({ client, spinner, timers }) => {
    client.addDeps.mockResolvedValue({
      cached: false,
      buildId: 'build-123',
      packages: [{ name: 'express', version: '4.18.2' }],
    });
    client.getBuildStatus.mockResolvedValue({
      status: 'success',
      sizeBytes: 1234,
    });

    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    const parsePromise = program.parseAsync(['deps', 'add', 'express', '--language', 'nodejs'], {
      from: 'user',
    });

    // Advance past the 2-second polling delay
    await timers.advance(3000);

    await parsePromise;

    expect(client.addDeps).toHaveBeenCalledWith('test-app-id', 'nodejs', expect.any(Array));
    expect(client.getBuildStatus).toHaveBeenCalledWith('test-app-id', 'nodejs', 'build-123');

    expect(spinner.createSpinner).toHaveBeenCalledWith('Installing packages...');
  });

  // A package asked for without a version is installed at the latest one,
  // which CanUp then lists: the result names that version.
  test.for([
    [
      'the installed version CanUp lists',
      { packages: [{ name: 'sharp', version: '0.34.5' }], layerSize: 1, layerArn: 'arn' },
      'sharp@0.34.5',
    ],
    ['the name alone when the list fails', null, 'sharp'],
  ] as const)(
    'a package added without a version shows %s',
    async ([, listed, line], { client, output, timers }) => {
      client.addDeps.mockResolvedValue({
        cached: false,
        buildId: 'build-1',
        status: 'building',
        packages: [{ name: 'sharp' }],
      });
      client.getBuildStatus.mockResolvedValue({ status: 'success', sizeBytes: 1234 });
      if (listed) client.listDeps.mockResolvedValue(listed);
      else client.listDeps.mockRejectedValue(new CanupError('INTERNAL_ERROR', 'boom', 500));

      const { Command } = await import('commander');
      const { registerDepsAddAction } = await import('../../commands/deps/add.js');
      const program = new Command();
      registerDepsAddAction(program.command('deps'));
      const parsePromise = program.parseAsync(['deps', 'add', 'sharp', '--language', 'nodejs'], {
        from: 'user',
      });
      await timers.advance(3000);
      await parsePromise;

      expect(output.label).toHaveBeenCalledExactlyOnceWith('Package', line);
    },
  );

  test('shows cached message when packages already installed', async ({ client, output }) => {
    client.addDeps.mockResolvedValue({
      cached: true,
      packages: [{ name: 'lodash', version: '4.17.21' }],
      layerSize: 5000,
    });

    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    await program.parseAsync(['deps', 'add', 'lodash', '--language', 'nodejs'], { from: 'user' });

    expect(output.success).toHaveBeenCalledWith('All packages already installed');
    expect(output.label).toHaveBeenCalledWith('Package', expect.stringContaining('lodash'));
  });

  test.for([
    [
      'nodejs',
      'sharp@latest',
      "sharp@latest: 'latest' is not a version. Give one, such as sharp@1.2.3, or leave it out for the newest: sharp.",
    ],
    [
      'nodejs',
      'sharp@',
      "sharp@: '' is not a version. Give one, such as sharp@1.2.3, or leave it out for the newest: sharp.",
    ],
    [
      'python',
      'requests>=2',
      'requests>=2: a Python package takes an exact version after ==, such as requests==1.2.3, or none for the newest: requests.',
    ],
    [
      'python',
      'sharp@^0.34',
      'sharp@^0.34: a Python package takes an exact version after ==, such as sharp==1.2.3, or none for the newest: sharp.',
    ],
    [
      'python',
      'requests==latest',
      'requests==latest: a Python package takes an exact version after ==, such as requests==1.2.3, or none for the newest: requests.',
    ],
    [
      'nodejs',
      'My Package',
      "'My Package' is not a package name: use the name the package has on npm or PyPI, such as sharp or @types/node.",
    ],
    [
      'python',
      'uvicorn[standard]==0.30.0',
      "uvicorn[standard]==0.30.0: CanUp doesn't install a package's extras, such as [standard]. Add uvicorn, then by name the packages its extras bring.",
    ],
  ] as const)(
    'a %s spec CanUp would refuse (%s) is refused before anything is sent',
    async ([language, spec, message], { client, output, processMocks }) => {
      const { Command } = await import('commander');
      const { registerDepsAddAction } = await import('../../commands/deps/add.js');
      const program = new Command();
      registerDepsAddAction(program.command('deps'));

      await program.parseAsync(['deps', 'add', 'slugify', spec, '--language', language], {
        from: 'user',
      });

      expect(output.error).toHaveBeenCalledExactlyOnceWith(message);
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
      expect(client.addDeps).not.toHaveBeenCalled();
    },
  );

  test.for([
    ['nodejs', 'sharp@^0.34', { name: 'sharp', version: '^0.34' }],
    ['nodejs', '@types/node@20', { name: '@types/node', version: '20' }],
    ['python', 'requests==2.32.3', { name: 'requests', version: '2.32.3' }],
  ] as const)(
    'a %s spec CanUp takes (%s) is sent as it is',
    async ([language, spec, parsed], { client, timers }) => {
      const { Command } = await import('commander');
      const { registerDepsAddAction } = await import('../../commands/deps/add.js');
      const program = new Command();
      registerDepsAddAction(program.command('deps'));

      const run = program.parseAsync(['deps', 'add', spec, '--language', language], {
        from: 'user',
      });
      await timers.advance(BUILD_POLL_INTERVAL_MS);
      await run;

      expect(client.addDeps).toHaveBeenCalledWith('test-app-id', language, [parsed]);
    },
  );

  test('exits with error for invalid language', async ({ output, processMocks }) => {
    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    await program.parseAsync(['deps', 'add', 'express', '--language', 'ruby'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith(expect.stringContaining('Invalid language'));
    expect(processMocks.exit).toHaveBeenCalledWith(2);
  });

  test('shows cached packages without version and without layer size', async ({
    client,
    output,
  }) => {
    client.addDeps.mockResolvedValue({
      cached: true,
      packages: [{ name: 'flask' }],
      layerSize: null,
    });

    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    await program.parseAsync(['deps', 'add', 'flask', '--language', 'python'], { from: 'user' });

    expect(output.success).toHaveBeenCalledWith('All packages already installed');
    expect(output.label).toHaveBeenCalledWith('Package', 'flask');
  });

  test('shows "?" when build sizeBytes is null', async ({ client, spinner, timers }) => {
    client.addDeps.mockResolvedValue({
      cached: false,
      buildId: 'build-null-size',
      packages: [{ name: 'express' }],
    });
    client.getBuildStatus.mockResolvedValue({ status: 'success', sizeBytes: null });

    const mockSpin = { update: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
    spinner.createSpinner.mockReturnValue(mockSpin);

    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    const p = program.parseAsync(['deps', 'add', 'express', '--language', 'nodejs'], {
      from: 'user',
    });
    await timers.advance(3000);
    await p;

    expect(mockSpin.succeed).toHaveBeenCalledWith(expect.stringContaining('?'));
  });

  test('shows "Unknown error" when build errorMessage is null', async ({
    client,
    processMocks,
    timers,
  }) => {
    client.addDeps.mockResolvedValue({
      cached: false,
      buildId: 'build-no-msg',
      packages: [{ name: 'express' }],
    });
    client.getBuildStatus
      .mockResolvedValueOnce({ status: 'failed', errorMessage: null })
      .mockResolvedValue({ status: 'success', sizeBytes: 0 });

    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    const p = program.parseAsync(['deps', 'add', 'express', '--language', 'nodejs'], {
      from: 'user',
    });
    await timers.advance(5000);
    await p;

    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles API error with 401 status', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.addDeps.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    await program.parseAsync(['deps', 'add', 'express', '--language', 'nodejs'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli init` to create a new key for this app.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('shows packages when no build triggered and not cached', async ({
    client,
    output,
    timers,
  }) => {
    client.addDeps.mockResolvedValue({
      cached: false,
      buildId: undefined,
      packages: [{ name: 'express', version: '4.18.2' }],
    });

    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    const parsePromise = program.parseAsync(['deps', 'add', 'express', '--language', 'nodejs'], {
      from: 'user',
    });
    await timers.advance(BUILD_POLL_INTERVAL_MS);
    await parsePromise;

    expect(output.label).toHaveBeenCalledWith('Package', 'express@4.18.2');
  });

  test('handles build failure', async ({ client, processMocks, timers }) => {
    client.addDeps.mockResolvedValue({
      cached: false,
      buildId: 'build-fail',
      packages: [{ name: 'express' }],
    });
    // Return 'failed' on first poll, then 'success' to break the loop on the next iteration
    client.getBuildStatus
      .mockResolvedValueOnce({ status: 'failed', errorMessage: 'Out of disk space' })
      .mockResolvedValue({ status: 'success', sizeBytes: 0 });

    const { Command } = await import('commander');
    const { registerDepsAddAction } = await import('../../commands/deps/add.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsAddAction(deps);

    const parsePromise = program.parseAsync(['deps', 'add', 'express', '--language', 'nodejs'], {
      from: 'user',
    });

    // Advance past two polling cycles (first returns 'failed', second returns 'success' to break loop)
    await timers.advance(5000);
    await parsePromise;

    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });
});
