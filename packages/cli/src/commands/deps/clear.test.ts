import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, client, output, project } from '#test/fixtures.js';
import { mockIsTTY } from '#test/mocks/cli.js';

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

describe('deps clear command', () => {
  test('clears all deps successfully', async ({ client, output }) => {
    client.clearDeps.mockResolvedValue({ cleared: true });

    const { Command } = await import('commander');
    const { registerDepsClearAction } = await import('../../commands/deps/clear.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsClearAction(deps);

    await program.parseAsync(['deps', 'clear', '--language', 'nodejs', '--yes'], {
      from: 'user',
    });

    expect(client.clearDeps).toHaveBeenCalledWith('test-app-id', 'nodejs');
    expect(output.success).toHaveBeenCalledWith('All JavaScript/TypeScript packages cleared');
  });

  test('rejects invalid language', async ({ output, processMocks }) => {
    const { Command } = await import('commander');
    const { registerDepsClearAction } = await import('../../commands/deps/clear.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsClearAction(deps);

    await program.parseAsync(['deps', 'clear', '--language', 'ruby', '--yes'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith(
      'Invalid language: "ruby". Use typescript, javascript or python.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(2);
  });

  test('handles API error', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('INTERNAL_ERROR', 'Server error', 500);
    client.clearDeps.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerDepsClearAction } = await import('../../commands/deps/clear.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsClearAction(deps);

    await program.parseAsync(['deps', 'clear', '--language', 'python', '--yes'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Server error');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles 401 error with re-auth hint', async ({ client, output, processMocks }) => {
    const apiError = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);
    client.clearDeps.mockRejectedValue(apiError);

    const { Command } = await import('commander');
    const { registerDepsClearAction } = await import('../../commands/deps/clear.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsClearAction(deps);

    await program.parseAsync(['deps', 'clear', '--language', 'nodejs', '--yes'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledWith('Not authenticated.');
    expect(output.hint).toHaveBeenCalledWith(
      'Run `npx @canup/cli init` to create a new key for this app.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('without a TTY and without --yes, nothing changes', async ({
    client,
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(undefined);

    const { Command } = await import('commander');
    const { registerDepsClearAction } = await import('../../commands/deps/clear.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsClearAction(deps);

    await program.parseAsync(['deps', 'clear', '--language', 'python'], { from: 'user' });

    expect(client.clearDeps).not.toHaveBeenCalled();
    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'This command changes data and needs confirmation.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
  });

  test('--yes proceeds', async ({ client, output }) => {
    using _tty = mockIsTTY(undefined);

    const { Command } = await import('commander');
    const { registerDepsClearAction } = await import('../../commands/deps/clear.js');

    const program = new Command();
    const deps = program.command('deps');
    registerDepsClearAction(deps);

    await program.parseAsync(['deps', 'clear', '--language', 'python', '--yes'], {
      from: 'user',
    });

    expect(client.clearDeps).toHaveBeenCalledExactlyOnceWith('test-app-id', 'python');
    expect(output.success).toHaveBeenCalledWith('All Python packages cleared');
  });
});
