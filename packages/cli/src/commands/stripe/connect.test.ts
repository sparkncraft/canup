import { describe, expect, vi, type Mock } from 'vitest';
import { test, client, output, project, spinner, type MockSpinner } from '#test/fixtures.js';
import { CREATE_KEY_URLS, NOT_CONNECTED_STRIPE_STATUS, mockIsTTY } from '#test/mocks/cli.js';
import { CanupError } from '@canup/contracts';

const { mockReadSecretInput, mockConfirm } = vi.hoisted(() => ({
  mockReadSecretInput: vi.fn(),
  mockConfirm: vi.fn(),
}));

/** What the API answers a test key from another account, on an app whose teams hold test subscriptions. */
const otherTestAccount = () =>
  new CanupError(
    'STRIPE_OTHER_TEST_ACCOUNT',
    "CanUp can't find this app's 2 test subscriptions with this key, so it looks like a key from another Stripe account.",
    409,
  );
const OTHER_ACCOUNT_RISK =
  "This key looks like one from another Stripe account. If you connect it, the teams that hold test subscriptions lose their plan in your app, and you'll have to create your paid plans again. No real money is involved.";

/** What the API answers a live key on an app connected in test mode. */
const LIVE_KEY_ON_TEST_APP =
  "This is a live-mode key, but this app is connected with a test-mode key. To take real payments, use Turn on real payments on the app's Stripe page in the dashboard: it moves your plans to your live Stripe account.";

/** What the API answers a test key on an app connected in live mode. */
const TEST_KEY_ON_LIVE_APP =
  'This is a test-mode key, but this app is connected with a live-mode key. To switch modes, disconnect Stripe, then connect the new key.';

const CHOOSE_KEY =
  "Create a key in Stripe. A test key tries your plans with Stripe's test cards, and nobody is charged. A live key charges real cards. Not sure yet? Start with a test key: you can turn on real payments later in the dashboard.";
const CREATE_KEY_STEPS =
  "Stripe opens in that key's mode, with the key's name and permissions filled in: only the ones CanUp needs. Using several Stripe accounts? Switch to the one for this app in Stripe first. Click Create key, then paste it here.";
const TEST_KEY_MEANING =
  "Test payments: use Stripe's test cards, nobody is charged. When your tests are done, turn on real payments: https://canup.link/apps/test-app-id/config/stripe";
const LIVE_KEY_MEANING = 'Live key: teams pay with real cards as soon as they subscribe.';

/** The last spinner double the command started with `text`. */
function spinnerStartedWith(
  spinner: MockSpinner,
  text: string,
): { succeed: Mock; fail: Mock; stop: Mock } {
  const index = spinner.createSpinner.mock.calls.findLastIndex(([started]) => started === text);
  return spinner.createSpinner.mock.results[index]?.value as {
    succeed: Mock;
    fail: Mock;
    stop: Mock;
  };
}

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
vi.mock('../../ui/prompts.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../ui/prompts.js')>()),
  readSecretInput: mockReadSecretInput,
}));
vi.mock('@inquirer/prompts', () => ({ confirm: mockConfirm }));

async function runConnect(...args: string[]) {
  const { Command } = await import('commander');
  const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');
  const program = new Command();
  registerStripeConnectAction(program.command('stripe'));
  await program.parseAsync(['stripe', 'connect', ...args], { from: 'user' });
}

describe('stripe connect command', () => {
  test('--value, the name 0.2 used, still takes the key', async ({ client }) => {
    mockReadSecretInput.mockImplementation(async (value: string | undefined) => value ?? '');
    client.connectStripe.mockResolvedValue({ connected: true });
    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');
    const program = new Command();
    registerStripeConnectAction(program.command('stripe'));

    await program.parseAsync(['stripe', 'connect', '--value', 'sk_test_old'], { from: 'user' });

    expect(mockReadSecretInput).toHaveBeenCalledWith('sk_test_old', expect.anything());
  });

  test('connects stripe with --key', async ({ client, output, spinner }) => {
    mockReadSecretInput.mockResolvedValue('sk_test_xxx');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'sk_test_xxx'], { from: 'user' });

    expect(mockReadSecretInput).toHaveBeenCalledWith('sk_test_xxx', {
      prompt: 'Enter Stripe API key: ',
    });
    expect(client.connectStripe).toHaveBeenCalledWith('test-app-id', 'sk_test_xxx');
    expect(
      spinnerStartedWith(spinner, 'Connecting Stripe...').succeed,
    ).toHaveBeenCalledExactlyOnceWith('Stripe connected in test mode');
    expect(output.hint).toHaveBeenCalledWith(TEST_KEY_MEANING);
    expect(output.success).not.toHaveBeenCalled();
  });

  test('a full-access test key connects with a note recommending a key with limited access and its link', async ({
    client,
    output,
  }) => {
    mockReadSecretInput.mockResolvedValue('sk_test_full');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'sk_test_full'], { from: 'user' });

    expect(output.hint).toHaveBeenCalledWith(
      `This key can do anything in your Stripe account. A secret key with limited access holds only what CanUp needs, and live mode takes only a key with limited access: ${CREATE_KEY_URLS.test}`,
    );
  });

  test('a limited-access test key connects with no note about key access', async ({
    client,
    output,
  }) => {
    mockReadSecretInput.mockResolvedValue('rk_test_scoped');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'rk_test_scoped'], { from: 'user' });

    expect(output.hint).toHaveBeenCalledExactlyOnceWith(TEST_KEY_MEANING);
  });

  test('a live key connects saying that teams pay with real cards', async ({
    client,
    output,
    spinner,
  }) => {
    client.stripeStatus.mockResolvedValue({ ...NOT_CONNECTED_STRIPE_STATUS, mode: null });
    mockReadSecretInput.mockResolvedValue('rk_live_scoped');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    registerStripeConnectAction(program.command('stripe'));

    await program.parseAsync(['stripe', 'connect', '--key', 'rk_live_scoped'], { from: 'user' });

    expect(
      spinnerStartedWith(spinner, 'Connecting Stripe...').succeed,
    ).toHaveBeenCalledExactlyOnceWith('Stripe connected in live mode');
    expect(output.hint).toHaveBeenCalledExactlyOnceWith(LIVE_KEY_MEANING);
  });

  test('in a terminal, on an app with no key, says what each kind of key does and prints a link for each before asking for one', async ({
    client,
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    mockReadSecretInput.mockResolvedValue('rk_test_created');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect'], { from: 'user' });

    expect(client.stripeStatus).toHaveBeenCalledWith('test-app-id');
    expect(output.info).toHaveBeenCalledWith(CHOOSE_KEY);
    expect(processMocks.log.mock.calls).toEqual([
      [`  Test key: ${CREATE_KEY_URLS.test}`],
      [`  Live key: ${CREATE_KEY_URLS.live}`],
    ]);
    expect(output.hint).toHaveBeenCalledWith(CREATE_KEY_STEPS);
    expect(processMocks.log.mock.invocationCallOrder[0]).toBeLessThan(
      mockReadSecretInput.mock.invocationCallOrder[0]!,
    );
  });

  test('reads the connection behind a spinner before asking for the key', async ({
    client,
    spinner,
  }) => {
    client.stripeStatus.mockResolvedValue({ ...NOT_CONNECTED_STRIPE_STATUS, mode: 'live' });
    mockReadSecretInput.mockResolvedValue('rk_live_next');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect'], { from: 'user' });

    const statusSpin = spinnerStartedWith(spinner, 'Checking Stripe connection...');
    expect(statusSpin.succeed).toHaveBeenCalledExactlyOnceWith('Stripe is connected in live mode');
    expect(statusSpin.succeed.mock.invocationCallOrder[0]).toBeLessThan(
      mockReadSecretInput.mock.invocationCallOrder[0]!,
    );
  });

  test('says plainly that Stripe is not connected, without a checkmark', async ({
    client,
    output,
    spinner,
  }) => {
    client.stripeStatus.mockResolvedValue(NOT_CONNECTED_STRIPE_STATUS);
    mockReadSecretInput.mockResolvedValue('rk_test_next');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect'], { from: 'user' });

    const statusSpin = spinnerStartedWith(spinner, 'Checking Stripe connection...');
    expect(statusSpin.succeed).not.toHaveBeenCalled();
    expect(statusSpin.stop).toHaveBeenCalledOnce();
    expect(output.info).toHaveBeenCalledWith('Stripe is not connected');
    expect(output.info.mock.invocationCallOrder[0]).toBeLessThan(
      mockReadSecretInput.mock.invocationCallOrder[0]!,
    );
  });

  test('on an app connected in live mode, the one link creates a live key, the only kind it takes', async ({
    client,
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    client.stripeStatus.mockResolvedValue({
      ...NOT_CONNECTED_STRIPE_STATUS,
      state: 'healthy',
      maskedKey: 'rk_live_...abcd',
      mode: 'live',
      keyKind: 'restricted',
    });
    mockReadSecretInput.mockResolvedValue('rk_live_replacement');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith(
      'This app is connected in live mode. Create a new live key in Stripe:',
    );
    expect(processMocks.log.mock.calls).toEqual([[`  Live key: ${CREATE_KEY_URLS.live}`]]);
  });

  test('with the key passed in, prints no link and asks for nothing', async ({
    client,
    processMocks,
  }) => {
    using _tty = mockIsTTY(true);
    mockReadSecretInput.mockResolvedValue('rk_test_passed');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'rk_test_passed'], { from: 'user' });

    expect(processMocks.log).not.toHaveBeenCalled();
  });

  test('acquires the key via readSecretInput when no --value flag', async ({ client }) => {
    mockReadSecretInput.mockResolvedValue('sk_test_acquired');
    client.connectStripe.mockResolvedValue({ connected: true });

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect'], { from: 'user' });

    expect(mockReadSecretInput).toHaveBeenCalledWith(undefined, {
      prompt: 'Enter Stripe API key: ',
    });
    expect(client.connectStripe).toHaveBeenCalledWith('test-app-id', 'sk_test_acquired');
  });

  test("a refused key shows the API's sentence saying why", async ({
    client,
    output,
    processMocks,
  }) => {
    mockReadSecretInput.mockResolvedValue('sk_bad');
    client.connectStripe.mockRejectedValue(
      new CanupError('STRIPE_KEY_INVALID', 'Invalid API key', 400),
    );

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'sk_bad'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Invalid API key');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  // Moving an app with only test subscriptions to another Stripe test account
  // takes their plan from the teams that hold them: CanUp asks first.
  describe('a test key from another Stripe account', () => {
    test('in a terminal, asks, then connects leaving the test subscriptions behind', async ({
      client,
      spinner,
    }) => {
      using _tty = mockIsTTY(true);
      mockReadSecretInput.mockResolvedValue('rk_test_other');
      client.connectStripe.mockRejectedValueOnce(otherTestAccount()).mockResolvedValue({});
      mockConfirm.mockResolvedValue(true);

      await runConnect('--value', 'rk_test_other');

      expect(mockConfirm).toHaveBeenCalledExactlyOnceWith({
        message: `${OTHER_ACCOUNT_RISK} Connect it anyway?`,
        default: false,
      });
      expect(client.connectStripe.mock.calls).toEqual([
        ['test-app-id', 'rk_test_other'],
        ['test-app-id', 'rk_test_other', { leaveTestSubscribers: true }],
      ]);
      expect(
        spinnerStartedWith(spinner, 'Connecting Stripe...').succeed,
      ).toHaveBeenCalledExactlyOnceWith('Stripe connected in test mode');
    });

    test('declined, connects nothing', async ({ client, output, processMocks }) => {
      using _tty = mockIsTTY(true);
      mockReadSecretInput.mockResolvedValue('rk_test_other');
      client.connectStripe.mockRejectedValue(otherTestAccount());
      mockConfirm.mockResolvedValue(false);

      await runConnect('--value', 'rk_test_other');

      expect(client.connectStripe).toHaveBeenCalledOnce();
      expect(output.info).toHaveBeenCalledWith('Nothing changed.');
      expect(processMocks.exit).not.toHaveBeenCalled();
    });

    test('--yes answers the question, and only after CanUp asked it', async ({ client }) => {
      using _tty = mockIsTTY(undefined);
      mockReadSecretInput.mockResolvedValue('rk_test_other');
      client.connectStripe.mockRejectedValueOnce(otherTestAccount()).mockResolvedValue({});

      await runConnect('--value', 'rk_test_other', '--yes');

      expect(mockConfirm).not.toHaveBeenCalled();
      expect(client.connectStripe.mock.calls).toEqual([
        ['test-app-id', 'rk_test_other'],
        ['test-app-id', 'rk_test_other', { leaveTestSubscribers: true }],
      ]);
    });

    test('where nobody sees the question and without --yes, says what it would cost and to pass --yes', async ({
      client,
      output,
      processMocks,
    }) => {
      using _tty = mockIsTTY(true, false);
      mockReadSecretInput.mockResolvedValue('rk_test_other');
      client.connectStripe.mockRejectedValue(otherTestAccount());

      await runConnect('--value', 'rk_test_other');

      expect(output.error).toHaveBeenCalledExactlyOnceWith(OTHER_ACCOUNT_RISK);
      expect(output.hint).toHaveBeenCalledWith('To connect it anyway, run it again with `--yes`.');
      expect(processMocks.exit).toHaveBeenCalledExactlyOnceWith(2);
      expect(client.connectStripe).toHaveBeenCalledOnce();
    });

    test('--yes leaves any other refusal as it is', async ({ client, output, processMocks }) => {
      mockReadSecretInput.mockResolvedValue('sk_bad');
      client.connectStripe.mockRejectedValue(
        new CanupError('STRIPE_KEY_INVALID', 'Invalid API key', 400),
      );

      await runConnect('--value', 'sk_bad', '--yes');

      expect(client.connectStripe).toHaveBeenCalledOnce();
      expect(output.error).toHaveBeenCalledWith('Invalid API key');
      expect(processMocks.exit).toHaveBeenCalledWith(1);
    });
  });

  test('a full-access live key is refused with the link the API gives for one with limited access', async ({
    client,
    output,
    processMocks,
  }) => {
    const refusal = `That is an unrestricted live key (sk_live_), which can move your account's money. CanUp takes a restricted live key (rk_live_) with only the permissions it needs. Create one in Stripe with them already turned on: ${CREATE_KEY_URLS.live}`;
    mockReadSecretInput.mockResolvedValue('sk_live_full');
    client.connectStripe.mockRejectedValue(new CanupError('STRIPE_KEY_INVALID', refusal, 400));

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'sk_live_full'], { from: 'user' });

    expect(output.error).toHaveBeenCalledExactlyOnceWith(refusal);
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  /** Run `stripe connect` with `key` on an app connected in `connectedMode`, which the API refuses with `refusal`. */
  async function connectOtherMode(
    client: { stripeStatus: Mock; connectStripe: Mock },
    connectedMode: 'test' | 'live',
    key: string,
    refusal: string,
  ) {
    client.stripeStatus.mockResolvedValue({
      ...NOT_CONNECTED_STRIPE_STATUS,
      state: 'healthy',
      maskedKey: `rk_${connectedMode}_...abcd`,
      mode: connectedMode,
      keyKind: 'restricted',
    });
    mockReadSecretInput.mockResolvedValue(key);
    client.connectStripe.mockRejectedValue(new CanupError('STRIPE_ACCOUNT_MISMATCH', refusal, 400));

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', key], { from: 'user' });
  }

  test("a live key on an app connected in test mode is refused with the API's sentence alone, which points to Turn on real payments", async ({
    client,
    output,
    processMocks,
  }) => {
    await connectOtherMode(client, 'test', 'rk_live_new', LIVE_KEY_ON_TEST_APP);

    expect(output.error).toHaveBeenCalledExactlyOnceWith(LIVE_KEY_ON_TEST_APP);
    expect(output.hint).not.toHaveBeenCalled();
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test("a test key on an app connected in live mode is refused with the API's sentence alone", async ({
    client,
    output,
    processMocks,
  }) => {
    await connectOtherMode(client, 'live', 'rk_test_back', TEST_KEY_ON_LIVE_APP);

    expect(output.error).toHaveBeenCalledExactlyOnceWith(TEST_KEY_ON_LIVE_APP);
    expect(output.hint).not.toHaveBeenCalled();
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('a status read that fails stops before asking for the key', async ({
    client,
    output,
    processMocks,
    spinner,
  }) => {
    client.stripeStatus.mockRejectedValue(new Error('Network timeout'));

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'rk_test_xxx'], { from: 'user' });

    expect(
      spinnerStartedWith(spinner, 'Checking Stripe connection...').fail,
    ).toHaveBeenCalledExactlyOnceWith('Could not check the Stripe connection');
    expect(output.error).toHaveBeenCalledWith('Network timeout');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
    expect(mockReadSecretInput).not.toHaveBeenCalled();
    expect(client.connectStripe).not.toHaveBeenCalled();
  });

  test("a key missing permissions shows the API's sentence naming them", async ({
    client,
    output,
    processMocks,
  }) => {
    const refusal =
      'Your Stripe key is missing these permissions: Prices (write), Subscriptions (read). Edit the key in your Stripe dashboard and turn them on.';
    mockReadSecretInput.mockResolvedValue('sk_test_limited');
    client.connectStripe.mockRejectedValue(new CanupError('STRIPE_PERMISSION_ERROR', refusal, 400));

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'sk_test_limited'], {
      from: 'user',
    });

    expect(output.error).toHaveBeenCalledExactlyOnceWith(refusal);
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('shows generic error message for unknown errors', async ({
    client,
    output,
    processMocks,
  }) => {
    mockReadSecretInput.mockResolvedValue('sk_test_xxx');
    client.connectStripe.mockRejectedValue(new Error('Network timeout'));

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect', '--key', 'sk_test_xxx'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Network timeout');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });

  test('shows error when the acquired value is empty', async ({ client, output, processMocks }) => {
    mockReadSecretInput.mockResolvedValue('');

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');

    const program = new Command();
    const stripe = program.command('stripe');
    registerStripeConnectAction(stripe);

    await program.parseAsync(['stripe', 'connect'], { from: 'user' });

    expect(output.error).toHaveBeenCalledWith('Stripe API key cannot be empty.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
    expect(client.connectStripe).not.toHaveBeenCalled();
  });

  test('without a terminal and without a key, prints the links that create one before the error', async ({
    client,
    output,
    processMocks,
  }) => {
    using _tty = mockIsTTY(undefined);
    mockReadSecretInput.mockResolvedValue('');

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');
    const program = new Command();
    registerStripeConnectAction(program.command('stripe'));
    await program.parseAsync(['stripe', 'connect'], { from: 'user' });

    expect(output.info).toHaveBeenCalledWith(CHOOSE_KEY);
    expect(processMocks.log).toHaveBeenCalledWith(`  Test key: ${CREATE_KEY_URLS.test}`);
    expect(processMocks.log.mock.invocationCallOrder[0]).toBeLessThan(
      output.error.mock.invocationCallOrder[0],
    );
    expect(output.error).toHaveBeenCalledWith('Stripe API key cannot be empty.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
    expect(client.connectStripe).not.toHaveBeenCalled();
  });

  test('in a terminal, the links are printed once', async ({ client: _client, processMocks }) => {
    using _tty = mockIsTTY(true);
    mockReadSecretInput.mockResolvedValue('');

    const { Command } = await import('commander');
    const { registerStripeConnectAction } = await import('../../commands/stripe/connect.js');
    const program = new Command();
    registerStripeConnectAction(program.command('stripe'));
    await program.parseAsync(['stripe', 'connect'], { from: 'user' });

    const linkLines = processMocks.log.mock.calls.filter(
      ([line]) => line === `  Test key: ${CREATE_KEY_URLS.test}`,
    );
    expect(linkLines).toHaveLength(1);
  });
});
