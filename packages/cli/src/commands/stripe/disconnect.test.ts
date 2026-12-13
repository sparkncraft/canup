import { describe, expect, vi } from 'vitest';
import { test, client, output, project } from '#test/fixtures.js';
import { mockIsTTY } from '#test/mocks/cli.js';

const DISCONNECT_QUESTION =
  'Disconnect Stripe? Subscribers keep being billed by Stripe but lose their paid plan until you reconnect the same Stripe account.';

const { mockConfirm } = vi.hoisted(() => ({
  mockConfirm: vi.fn(),
}));

vi.mock('@inquirer/prompts', () => ({ confirm: mockConfirm }));

vi.mock('../../config/require-project.js', () => ({
  requireProject: vi.fn(() => project),
  requireClient: vi.fn(() => ({ ...project, client })),
}));

vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../../ui/output.js', () => output);

async function runDisconnect(...extraArgs: string[]) {
  const { Command } = await import('commander');
  const { registerStripeDisconnectAction } = await import('../../commands/stripe/disconnect.js');

  const program = new Command();
  const stripe = program.command('stripe');
  registerStripeDisconnectAction(stripe);

  await program.parseAsync(['stripe', 'disconnect', ...extraArgs], { from: 'user' });
}

describe('stripe disconnect command', () => {
  test('disconnects with --yes flag (skips confirmation)', async ({ client, output }) => {
    client.disconnectStripe.mockResolvedValue({ disconnected: true });

    await runDisconnect('--yes');

    expect(mockConfirm).not.toHaveBeenCalled();
    expect(client.disconnectStripe).toHaveBeenCalledWith('test-app-id');
    expect(output.success).toHaveBeenCalledWith('Stripe disconnected. Webhook endpoint removed.');
  });

  test('handles API error on disconnect', async ({ client, output, processMocks }) => {
    client.disconnectStripe.mockRejectedValue(new Error('Not connected'));

    await runDisconnect('--yes');

    expect(output.error).toHaveBeenCalledWith('Not connected');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('the prompt names the billing consequence', async ({ client }) => {
    using _tty = mockIsTTY(true);
    mockConfirm.mockResolvedValue(true);

    await runDisconnect();

    expect(mockConfirm).toHaveBeenCalledExactlyOnceWith({
      message: DISCONNECT_QUESTION,
      default: false,
    });
    expect(client.disconnectStripe).toHaveBeenCalledWith('test-app-id');
  });

  test('in a terminal, a confirmed prompt disconnects', async ({ client, output }) => {
    using _tty = mockIsTTY(true);
    mockConfirm.mockResolvedValue(true);
    client.disconnectStripe.mockResolvedValue({ disconnected: true });

    await runDisconnect();

    expect(client.disconnectStripe).toHaveBeenCalledWith('test-app-id');
    expect(output.success).toHaveBeenCalledWith('Stripe disconnected. Webhook endpoint removed.');
  });

  test('a declined prompt prints Nothing changed. and exits 0', async ({
    client,
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    mockConfirm.mockResolvedValue(false);

    await runDisconnect();

    expect(client.disconnectStripe).not.toHaveBeenCalled();
    expect(output.info).toHaveBeenCalledExactlyOnceWith('Nothing changed.');
    expect(processMocks.exit).not.toHaveBeenCalled();
  });

  test('without a TTY and without --yes, nothing changes', async ({
    client,
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(undefined);

    await runDisconnect();

    expect(mockConfirm).not.toHaveBeenCalled();
    expect(client.disconnectStripe).not.toHaveBeenCalled();
    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      'This command changes data and needs confirmation.',
    );
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(1);
  });
});
