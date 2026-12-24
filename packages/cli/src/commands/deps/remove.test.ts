import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, client, output, spinner, project } from '#test/fixtures.js';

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

/** `canup deps remove <names...> --language nodejs`, with the modules loaded up front so fake timers line up. */
async function loadRemoveCommand() {
  const { Command } = await import('commander');
  const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

  const program = new Command();
  registerDepsRemoveAction(program.command('deps'));

  return (...names: string[]) =>
    program.parseAsync(['deps', 'remove', ...names, '--language', 'nodejs'], { from: 'user' });
}

describe('deps remove command', () => {
  // Every command group removes things with `remove`; `delete` is kept as another name.
  test('delete is another name for remove', async () => {
    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');
    const deps = new Command('deps');

    registerDepsRemoveAction(deps);

    expect(deps.commands.map((command) => [command.name(), command.aliases()])).toEqual([
      ['remove', ['rm', 'delete']],
    ]);
  });

  test('two names: the second removal starts after the first build succeeded', async ({
    client,
    output,
    timers,
  }) => {
    client.removeDep
      .mockResolvedValueOnce({ deleted: 'express', status: 'building', buildId: 'build-1' })
      .mockResolvedValueOnce({ deleted: 'lodash', status: 'building', buildId: 'build-2' });
    client.getBuildStatus.mockResolvedValue({ status: 'success', sizeBytes: 1024 });

    const removeDeps = await loadRemoveCommand();
    const run = removeDeps('express', 'lodash');
    await timers.advance(1000);

    expect(client.removeDep).toHaveBeenCalledExactlyOnceWith('test-app-id', 'nodejs', 'express');
    expect(output.success).not.toHaveBeenCalled();

    await timers.advance(3000);
    await timers.advance(3000);
    await run;

    expect(client.getBuildStatus).toHaveBeenNthCalledWith(1, 'test-app-id', 'nodejs', 'build-1');
    expect(client.getBuildStatus).toHaveBeenNthCalledWith(2, 'test-app-id', 'nodejs', 'build-2');
    expect(client.removeDep).toHaveBeenNthCalledWith(2, 'test-app-id', 'nodejs', 'lodash');
    expect(client.removeDep.mock.invocationCallOrder[1]).toBeGreaterThan(
      client.getBuildStatus.mock.invocationCallOrder[0],
    );
    expect(output.success).toHaveBeenNthCalledWith(1, 'Removed express.');
    expect(output.success).toHaveBeenNthCalledWith(2, 'Removed lodash.');
  });

  test('a failed build stops and names the packages not removed', async ({
    client,
    output,
    spinner,
    processMocks,
    timers,
  }) => {
    const spin = { update: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
    spinner.createSpinner.mockReturnValue(spin);
    client.removeDep.mockResolvedValue({ deleted: 'express', status: 'building', buildId: 'b-1' });
    client.getBuildStatus.mockResolvedValue({ status: 'failed', errorMessage: 'Out of space' });

    const removeDeps = await loadRemoveCommand();
    const run = removeDeps('express', 'lodash', 'axios');
    await timers.advance(3000);
    await run;

    expect(client.removeDep).toHaveBeenCalledExactlyOnceWith('test-app-id', 'nodejs', 'express');
    expect(spin.fail).toHaveBeenCalledExactlyOnceWith('Build failed: Out of space');
    expect(output.success).not.toHaveBeenCalled();
    expect(output.hint).toHaveBeenCalledExactlyOnceWith('Not removed: express, lodash, axios.');
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('a build status request that throws fails the spinner and reports the error', async ({
    client,
    output,
    spinner,
    processMocks,
    timers,
  }) => {
    const spin = { update: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
    spinner.createSpinner.mockReturnValue(spin);
    client.removeDep.mockResolvedValue({ deleted: 'express', status: 'building', buildId: 'b-1' });
    client.getBuildStatus.mockRejectedValue(
      new CanupError('TRANSPORT_ERROR', "Couldn't reach test.api (ECONNREFUSED)."),
    );

    const removeDeps = await loadRemoveCommand();
    const run = removeDeps('express');
    await timers.advance(3000);
    await run;

    expect(spin.fail).toHaveBeenCalledExactlyOnceWith('Removing express...');
    expect(spin.succeed).not.toHaveBeenCalled();
    expect(output.error).toHaveBeenCalledExactlyOnceWith("Couldn't reach test.api (ECONNREFUSED).");
    // The one package named is the one the error is about: nothing else to list.
    expect(output.hint).not.toHaveBeenCalled();
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('a failed removal after a successful one names only the rest', async ({
    client,
    output,
    processMocks,
  }) => {
    client.removeDep
      .mockResolvedValueOnce({ deleted: 'express', status: 'detached' })
      .mockRejectedValueOnce(new CanupError('PACKAGE_NOT_FOUND', 'Not found', 404));

    const removeDeps = await loadRemoveCommand();
    await removeDeps('express', 'lodash', 'axios');

    expect(client.removeDep).toHaveBeenCalledTimes(2);
    expect(output.success).toHaveBeenCalledExactlyOnceWith('Removed express.');
    expect(output.error).toHaveBeenCalledExactlyOnceWith('Package not found: lodash.');
    expect(output.hint).toHaveBeenCalledExactlyOnceWith('Not removed: lodash, axios.');
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });

  test('removes a single package successfully', async ({ client, output }) => {
    client.removeDep.mockResolvedValue({ deleted: 'express', status: 'detached' });

    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    await program.parseAsync(['deps', 'remove', 'express', '--language', 'nodejs'], {
      from: 'user',
    });

    expect(client.removeDep).toHaveBeenCalledWith('test-app-id', 'nodejs', 'express');
    expect(output.success).toHaveBeenCalledWith('Removed express.');
  });

  test('removes multiple packages in a loop', async ({ client, timers }) => {
    client.removeDep
      .mockResolvedValueOnce({ deleted: 'express', status: 'detached' })
      .mockResolvedValueOnce({ deleted: 'lodash', status: 'building', buildId: 'build-456' });
    client.getBuildStatus.mockResolvedValue({
      status: 'success',
      sizeBytes: 2048,
    });

    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    const parsePromise = program.parseAsync(
      ['deps', 'remove', 'express', 'lodash', '--language', 'nodejs'],
      { from: 'user' },
    );

    // Advance past the 2-second polling delay
    await timers.advance(3000);

    await parsePromise;

    expect(client.removeDep).toHaveBeenCalledTimes(2);
    expect(client.removeDep).toHaveBeenCalledWith('test-app-id', 'nodejs', 'express');
    expect(client.removeDep).toHaveBeenCalledWith('test-app-id', 'nodejs', 'lodash');
  });

  test('shows "?" when rebuild sizeBytes is null', async ({ client, timers }) => {
    client.removeDep.mockResolvedValue({
      deleted: 'express',
      status: 'building',
      buildId: 'build-null',
    });
    client.getBuildStatus.mockResolvedValue({ status: 'success', sizeBytes: null });

    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    const p = program.parseAsync(['deps', 'remove', 'express', '--language', 'nodejs'], {
      from: 'user',
    });
    await timers.advance(3000);
    await p;
  });

  test('shows "Unknown error" when rebuild errorMessage is null', async ({
    client,
    processMocks,
    timers,
  }) => {
    client.removeDep.mockResolvedValue({
      deleted: 'express',
      status: 'building',
      buildId: 'build-null-err',
    });
    client.getBuildStatus
      .mockResolvedValueOnce({ status: 'failed', errorMessage: null })
      .mockResolvedValue({ status: 'success', sizeBytes: 0 });

    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    const p = program.parseAsync(['deps', 'remove', 'express', '--language', 'nodejs'], {
      from: 'user',
    });
    await timers.advance(5000);
    await p;

    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test.for([
    ['nodejs', 'sharp@0.34.2', 'sharp'],
    ['nodejs', '@types/node@20', '@types/node'],
    ['python', 'requests==2.32.3', 'requests'],
    ['python', 'requests>=2', 'requests'],
  ] as const)(
    'a %s package given with a version (%s) is refused once, saying to leave the version out',
    async ([language, spec, name], { client, output, processMocks }) => {
      const { Command } = await import('commander');
      const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');
      const program = new Command();
      registerDepsRemoveAction(program.command('deps'));

      await program.parseAsync(['deps', 'remove', spec, '--language', language], { from: 'user' });

      expect(output.error).toHaveBeenCalledExactlyOnceWith(
        `Give only the package's name, without a version: \`npx @canup/cli deps remove ${name} -l ${language}\`.`,
      );
      expect(output.hint).not.toHaveBeenCalled();
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
      expect(client.removeDep).not.toHaveBeenCalled();
    },
  );

  test('handles package not found (404)', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('PACKAGE_NOT_FOUND', 'Not found', 404);
    client.removeDep.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    await program.parseAsync(['deps', 'remove', 'nonexistent', '--language', 'nodejs'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Package not found: nonexistent.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('exits with error for invalid language', async ({ output, processMocks }) => {
    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    await program.parseAsync(['deps', 'remove', 'express', '--language', 'ruby'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith(expect.stringContaining('Invalid language'));
    expect(processMocks.exit).toHaveBeenCalledWith(2);
  });

  test('handles build failure during layer rebuild', async ({ client, processMocks, timers }) => {
    client.removeDep.mockResolvedValue({
      deleted: 'express',
      status: 'building',
      buildId: 'build-fail',
    });
    client.getBuildStatus
      .mockResolvedValueOnce({ status: 'failed', errorMessage: 'Out of space' })
      .mockResolvedValue({ status: 'success', sizeBytes: 1024 });

    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    const parsePromise = program.parseAsync(['deps', 'remove', 'express', '--language', 'nodejs'], {
      from: 'user',
    });

    await timers.advance(3000);
    await timers.advance(3000);
    await parsePromise;

    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('updates spinner text during build polling', async ({ client, spinner, timers }) => {
    client.removeDep.mockResolvedValue({
      deleted: 'express',
      status: 'building',
      buildId: 'build-poll',
    });

    let callCount = 0;
    client.getBuildStatus.mockImplementation(() => {
      callCount++;
      if (callCount === 1) return Promise.resolve({ status: 'building' });
      return Promise.resolve({ status: 'success', sizeBytes: 1024 });
    });

    const mockSpin = { update: vi.fn(), succeed: vi.fn(), fail: vi.fn() };
    spinner.createSpinner.mockReturnValue(mockSpin);

    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    const parsePromise = program.parseAsync(['deps', 'remove', 'express', '--language', 'nodejs'], {
      from: 'user',
    });

    await timers.advance(3000);
    await timers.advance(3000);
    await parsePromise;

    expect(mockSpin.update).toHaveBeenCalledWith(expect.stringContaining('Removing express'));
    expect(mockSpin.succeed).toHaveBeenCalled();
  });

  test('shows auth hint on 401 error', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.removeDep.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerDepsRemoveAction } = await import('../../commands/deps/remove.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsRemoveAction(deps);

    await program.parseAsync(['deps', 'remove', 'express', '--language', 'nodejs'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli init` to create a new key for this app.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });
});
