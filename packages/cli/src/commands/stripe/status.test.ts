import { describe, expect, vi } from 'vitest';
import { test, client, output, project } from '#test/fixtures.js';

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

describe('stripe status command', () => {
  test('shows connected status with masked key and health', async ({
    client,
    output,
    processMocks,
  }) => {
    client.stripeStatus.mockResolvedValue({
      state: 'healthy',
      maskedKey: 'sk_test_...xxxx',
      lastCheckedAt: new Date(2026, 5, 1, 9, 30).toISOString(),
    });

    const { Command } = await import('commander');
    const { registerStripeStatusAction } = await import('../../commands/stripe/status.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeStatusAction(stripe);

    await program.parseAsync(['stripe', 'status'], { from: 'user' });

    expect(processMocks.log).toHaveBeenCalledWith('Stripe: Connected');
    expect(output.label).toHaveBeenCalledWith('API Key', 'sk_test_...xxxx');
    expect(output.label).toHaveBeenCalledWith('Health', 'Healthy');
    expect(output.label).toHaveBeenCalledWith('Last checked', '2026-06-01 09:30');
  });

  test('shows not connected status with hint', async ({ client, output, processMocks }) => {
    client.stripeStatus.mockResolvedValue({
      state: 'not_connected',
      maskedKey: null,
      lastCheckedAt: null,
    });

    const { Command } = await import('commander');
    const { registerStripeStatusAction } = await import('../../commands/stripe/status.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeStatusAction(stripe);

    await program.parseAsync(['stripe', 'status'], { from: 'user' });

    expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('Not connected'));
    expect(output.hint).toHaveBeenCalledWith(
      expect.stringContaining('npx @canup/cli stripe connect'),
    );
  });

  test('warns and prompts to reconnect when the stored key is invalid', async ({
    client,
    output,
    processMocks,
  }) => {
    client.stripeStatus.mockResolvedValue({
      state: 'key_invalid',
      maskedKey: null,
      lastCheckedAt: '2026-06-01T00:00:00.000Z',
      mode: 'live',
      goLive: { state: 'unavailable', reason: 'already_live' },
    });

    const { Command } = await import('commander');
    const { registerStripeStatusAction } = await import('../../commands/stripe/status.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeStatusAction(stripe);

    await program.parseAsync(['stripe', 'status'], { from: 'user' });

    expect(processMocks.log).toHaveBeenCalledWith('Stripe: Connected');
    expect(output.warn).toHaveBeenCalledWith(expect.stringContaining('rejected'));
    expect(output.hint).toHaveBeenCalledExactlyOnceWith(
      'Run `npx @canup/cli stripe connect` with a working key.',
    );
  });

  // The two cases where the key's mode alone would mislead: a move to real
  // payments still running, and a key Stripe now rejects.
  const ODD_CASES = [
    {
      name: 'a move to real payments in progress',
      status: {
        state: 'healthy',
        mode: 'test',
        goLive: {
          state: 'in_progress',
          startedAt: '2026-12-24T10:00:00.000Z',
          created: 3,
          total: 8,
        },
      },
      line: 'Payments: moving to real payments, 3 of 8 plans and prices created. Nobody can pay for real until it finishes.',
      hint: 'Follow it in the dashboard: https://canup.link/apps/test-app-id/config/stripe',
    },
    {
      name: 'a live key Stripe rejects',
      status: {
        state: 'key_invalid',
        mode: 'live',
        goLive: { state: 'unavailable', reason: 'already_live' },
      },
      line: 'Payments: stopped. Stripe rejects your live key, so nobody can subscribe.',
      hint: 'Run `npx @canup/cli stripe connect` with a working key.',
    },
    {
      name: 'a test key Stripe rejects',
      status: { state: 'key_invalid', mode: 'test', goLive: { state: 'available' } },
      line: 'Payments: stopped. Stripe rejects your test key, so nobody can try your plans.',
      hint: 'Run `npx @canup/cli stripe connect` with a working key.',
    },
  ] as const;

  test.for(ODD_CASES)(
    '$name says so',
    async ({ status, line, hint }, { client, output, processMocks }) => {
      client.stripeStatus.mockResolvedValue({
        maskedKey: null,
        lastCheckedAt: null,
        missingPermissions: [],
        ...status,
      });

      const { Command } = await import('commander');
      const { registerStripeStatusAction } = await import('../../commands/stripe/status.js');
      const program = new Command();
      registerStripeStatusAction(program.command('stripe'));
      await program.parseAsync(['stripe', 'status'], { from: 'user' });

      expect(processMocks.log).toHaveBeenCalledWith(line);
      expect(output.hint).toHaveBeenCalledExactlyOnceWith(hint);
      expect(processMocks.log).not.toHaveBeenCalledWith(
        expect.stringMatching(/^Payments: (test|real)/),
      );
    },
  );

  test('permission_missing lists each missing permission and the next step', async ({
    client,
    output,
    processMocks,
  }) => {
    client.stripeStatus.mockResolvedValue({
      state: 'permission_missing',
      maskedKey: 'rk_test_...xxxx',
      lastCheckedAt: null,
      missingPermissions: [
        { resource: 'Prices', access: 'write' },
        { resource: 'Customers', access: 'read' },
      ],
    });

    const { Command } = await import('commander');
    const { registerStripeStatusAction } = await import('../../commands/stripe/status.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeStatusAction(stripe);

    await program.parseAsync(['stripe', 'status'], { from: 'user' });

    expect(output.warn).toHaveBeenCalledExactlyOnceWith('Your Stripe key is missing permissions:');
    expect(processMocks.log).toHaveBeenCalledWith('  Prices (write)');
    expect(processMocks.log).toHaveBeenCalledWith('  Customers (read)');
    expect(output.hint).toHaveBeenCalledExactlyOnceWith(
      'Turn these back on for this key in Stripe, then recheck in the dashboard (Config, Stripe).',
    );
  });

  test('handles API error', async ({ client, output, processMocks }) => {
    client.stripeStatus.mockRejectedValue(new Error('Network timeout'));

    const { Command } = await import('commander');
    const { registerStripeStatusAction } = await import('../../commands/stripe/status.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeStatusAction(stripe);

    await program.parseAsync(['stripe', 'status'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Network timeout');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  // A developer can finish every step and release the app on a test key:
  // the status says so, with the page that turns on real payments.
  test.for([
    { mode: 'test', line: 'Payments: test. Nobody can pay for real yet.', link: true },
    { mode: 'live', line: 'Payments: real.', link: false },
  ] as const)(
    'a $mode key says "$line"',
    async ({ mode, line, link }, { client, output, processMocks }) => {
      client.stripeStatus.mockResolvedValue({
        state: 'healthy',
        maskedKey: `rk_${mode}_...xxxx`,
        lastCheckedAt: null,
        mode,
        goLive:
          mode === 'test'
            ? { state: 'available' }
            : { state: 'unavailable', reason: 'already_live' },
      });

      const { Command } = await import('commander');
      const { registerStripeStatusAction } = await import('../../commands/stripe/status.js');
      const program = new Command();
      registerStripeStatusAction(program.command('stripe'));
      await program.parseAsync(['stripe', 'status'], { from: 'user' });

      expect(processMocks.log).toHaveBeenCalledWith(line);
      if (link) {
        expect(output.hint).toHaveBeenCalledWith(
          'Turn on real payments in the dashboard: https://canup.link/apps/test-app-id/config/stripe',
        );
      } else {
        expect(output.hint).not.toHaveBeenCalled();
      }
    },
  );

  test.for([
    ['test', 'test'],
    ['live', 'real'],
    [null, null],
  ] as const)(
    '--json with a %s key says payments are %s',
    async ([mode, payments], { client, processMocks }) => {
      client.stripeStatus.mockResolvedValue({
        state: mode ? 'healthy' : 'not_connected',
        maskedKey: null,
        lastCheckedAt: null,
        mode,
      });

      const { Command } = await import('commander');
      const { registerStripeStatusAction } = await import('../../commands/stripe/status.js');
      const program = new Command();
      registerStripeStatusAction(program.command('stripe'));
      await program.parseAsync(['stripe', 'status', '--json'], { from: 'user' });

      expect(JSON.parse(String(processMocks.log.mock.calls[0]?.[0]))).toMatchObject({ payments });
    },
  );
});
