import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test } from '#test/fixtures.js';
import { mockIsTTY } from '#test/mocks/cli.js';
import { readmeCommandDescription } from '#test/workspace.js';
import { LoginCancelledError, LoginNeedsBrowserError } from '../auth/oauth-server.js';

const { mockPerformLogin, mockBackgroundLoginLink, mockRunBackgroundLogin } = vi.hoisted(() => ({
  mockPerformLogin: vi.fn(),
  mockBackgroundLoginLink: vi.fn(),
  mockRunBackgroundLogin: vi.fn(),
}));

vi.mock('../auth/background-login.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../auth/background-login.js')>()),
  backgroundLoginLink: mockBackgroundLoginLink,
  runBackgroundLogin: mockRunBackgroundLogin,
}));

vi.mock('../auth/perform-login.js', () => ({
  performLogin: mockPerformLogin,
}));

describe('login command', () => {
  test('invokes performLogin and emits no extra success message', async ({ processMocks }) => {
    using _tty = mockIsTTY(true);
    mockPerformLogin.mockResolvedValue({ userKey: 'cnup_x', keyId: 'apikey_x' });

    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');

    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login'], { from: 'user' });

    expect(mockPerformLogin).toHaveBeenCalled();
    // The success line is now printed by performLogin itself; the command
    // wrapper must NOT add a second "Logged in successfully!"
    expect(processMocks.log).not.toHaveBeenCalledWith('Logged in successfully!');
  });

  test('--background is the process that holds the sign-in, and only that', async () => {
    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');
    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login', '--background'], { from: 'user' });

    expect(mockRunBackgroundLogin).toHaveBeenCalledOnce();
    expect(mockBackgroundLoginLink).not.toHaveBeenCalled();
    expect(mockPerformLogin).not.toHaveBeenCalled();
  });

  test('without a terminal it gives a link that lasts, and waits for nobody', async ({
    processMocks,
  }) => {
    mockBackgroundLoginLink.mockResolvedValue('https://canup.link/cli/login?port=1');
    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');
    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledWith(
      expect.stringContaining('  https://canup.link/cli/login?port=1\n'),
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
    expect(mockPerformLogin).not.toHaveBeenCalled();
  });

  test('handles login timeout', async ({ processMocks }) => {
    using _tty = mockIsTTY(true);
    mockPerformLogin.mockRejectedValue(
      new Error('Login timed out. No callback received within 10 minutes.'),
    );

    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');

    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledWith('Login timed out. Please try again.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('prints exactly "Login cancelled." when the login is cancelled in the browser', async ({
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);

    mockPerformLogin.mockRejectedValue(new LoginCancelledError());

    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');

    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledWith('Login cancelled.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('in a CI run, prints only why it stopped and what works there', async ({ processMocks }) => {
    using _tty = mockIsTTY(true);
    mockPerformLogin.mockRejectedValue(new LoginNeedsBrowserError());

    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');

    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledExactlyOnceWith(
      new LoginNeedsBrowserError().message,
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('shows the API message when the login code is rejected', async ({ processMocks }) => {
    using _tty = mockIsTTY(true);
    mockPerformLogin.mockRejectedValue(
      new CanupError(
        'INVALID_CLI_LOGIN_CODE',
        'This login code is invalid, expired or already used. Run `canup login` again.',
        400,
      ),
    );

    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');

    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledWith(
      'Login failed: This login code is invalid, expired or already used. Run `canup login` again.',
    );
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('handles non-Error thrown value', async ({ processMocks }) => {
    using _tty = mockIsTTY(true);
    mockPerformLogin.mockRejectedValue('raw string error');

    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');

    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledWith('Login failed: raw string error');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('the login description matches the README', async () => {
    using _tty = mockIsTTY(true);
    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');
    const program = new Command();
    registerLoginCommand(program);

    expect(program.commands[0].description()).toBe(readmeCommandDescription('login'));
  });

  test('handles general login error', async ({ processMocks }) => {
    using _tty = mockIsTTY(true);
    mockPerformLogin.mockRejectedValue(new Error('Port in use'));

    const { Command } = await import('commander');
    const { registerLoginCommand } = await import('../commands/login.js');

    const program = new Command();
    registerLoginCommand(program);

    await program.parseAsync(['login'], { from: 'user' });

    expect(processMocks.error).toHaveBeenCalledWith('Login failed: Port in use');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });
});
