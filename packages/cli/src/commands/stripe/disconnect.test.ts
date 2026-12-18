import { describe, expect, vi, type Mock } from 'vitest';
import { test, client, output, project, spinner, type MockSpinner } from '#test/fixtures.js';
import { mockIsTTY } from '#test/mocks/cli.js';

const DISCONNECTED = 'Stripe disconnected. Webhook endpoint removed.';

const DISCONNECT_QUESTION =
  "Disconnect Stripe? Subscribers keep their plan until their current billing period ends, plus a few days' grace, then get the free plan until you reconnect the same Stripe account. Stripe keeps renewing and charging them.";

const DISCONNECT_AND_CANCEL_QUESTION =
  'Disconnect Stripe and cancel every renewing subscription at the end of its current period? Subscribers keep their plan until then and are not billed again.';

const { mockConfirm } = vi.hoisted(() => ({
  mockConfirm: vi.fn(),
}));

vi.mock('@inquirer/prompts', () => ({ confirm: mockConfirm }));

vi.mock('../../config/require-project.js', () => ({
  requireAccountClient: vi.fn(() => ({ config: project.config, client })),
}));

vi.mock('../../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../../ui/output.js', () => output);
vi.mock('../../ui/spinner.js', () => spinner);

/** The spinner double the command started. */
function startedSpinner(spinner: MockSpinner): { succeed: Mock; fail: Mock } {
  return spinner.createSpinner.mock.results[0]?.value as { succeed: Mock; fail: Mock };
}

async function runDisconnect(...extraArgs: string[]) {
  const { Command } = await import('commander');
  const { registerStripeDisconnectAction } = await import('../../commands/stripe/disconnect.js');

  const program = new Command();
  const stripe = program.command('stripe');
  registerStripeDisconnectAction(stripe);

  await program.parseAsync(['stripe', 'disconnect', ...extraArgs], { from: 'user' });
}

describe('stripe disconnect command', () => {
  test('disconnects with --yes flag (skips confirmation), behind a spinner', async ({
    client,
    spinner,
  }) => {
    client.disconnectStripe.mockResolvedValue({ disconnected: true, subscriptionsCanceled: 0 });

    await runDisconnect('--yes');

    expect(mockConfirm).not.toHaveBeenCalled();
    expect(spinner.createSpinner).toHaveBeenCalledExactlyOnceWith('Disconnecting Stripe...');
    expect(client.disconnectStripe).toHaveBeenCalledWith('test-app-id', {
      cancelSubscriptionsAtPeriodEnd: false,
    });
    expect(startedSpinner(spinner).succeed).toHaveBeenCalledExactlyOnceWith(DISCONNECTED);
  });

  test('--cancel-subscriptions asks to cancel renewals and reports how many it set to end', async ({
    client,
    output,
    spinner,
  }) => {
    using _tty = mockIsTTY(true);
    mockConfirm.mockResolvedValue(true);
    client.disconnectStripe.mockResolvedValue({ disconnected: true, subscriptionsCanceled: 3 });

    await runDisconnect('--cancel-subscriptions');

    expect(mockConfirm).toHaveBeenCalledExactlyOnceWith({
      message: DISCONNECT_AND_CANCEL_QUESTION,
      default: false,
    });
    expect(spinner.createSpinner).toHaveBeenCalledExactlyOnceWith(
      'Disconnecting Stripe and canceling renewals...',
    );
    expect(client.disconnectStripe).toHaveBeenCalledWith('test-app-id', {
      cancelSubscriptionsAtPeriodEnd: true,
    });
    expect(startedSpinner(spinner).succeed).toHaveBeenCalledExactlyOnceWith(DISCONNECTED);
    expect(output.info).toHaveBeenCalledExactlyOnceWith(
      '3 subscriptions set to end at the end of the current period.',
    );
  });

  test('--cancel-subscriptions names a single subscription in the singular', async ({
    client,
    output,
  }) => {
    client.disconnectStripe.mockResolvedValue({ disconnected: true, subscriptionsCanceled: 1 });

    await runDisconnect('--cancel-subscriptions', '--yes');

    expect(output.info).toHaveBeenCalledExactlyOnceWith(
      '1 subscription set to end at the end of the current period.',
    );
  });

  test('without --cancel-subscriptions, prints no cancellation count', async ({ output }) => {
    await runDisconnect('--yes');

    expect(output.info).not.toHaveBeenCalled();
  });

  test('handles API error on disconnect', async ({ client, output, processMocks, spinner }) => {
    client.disconnectStripe.mockRejectedValue(new Error('Not connected'));

    await runDisconnect('--yes');

    expect(startedSpinner(spinner).fail).toHaveBeenCalledExactlyOnceWith('Disconnect failed');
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
    expect(client.disconnectStripe).toHaveBeenCalledWith('test-app-id', {
      cancelSubscriptionsAtPeriodEnd: false,
    });
  });

  test('in a terminal, a confirmed prompt disconnects', async ({ client, spinner }) => {
    using _tty = mockIsTTY(true);
    mockConfirm.mockResolvedValue(true);
    client.disconnectStripe.mockResolvedValue({ disconnected: true, subscriptionsCanceled: 0 });

    await runDisconnect();

    expect(client.disconnectStripe).toHaveBeenCalledWith('test-app-id', {
      cancelSubscriptionsAtPeriodEnd: false,
    });
    expect(startedSpinner(spinner).succeed).toHaveBeenCalledExactlyOnceWith(DISCONNECTED);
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
    expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
  });
});
