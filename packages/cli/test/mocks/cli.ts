import { vi } from 'vitest';
import type { Mock } from 'vitest';
import type { StripeStatusResult } from '@canup/contracts';

/** The Stripe links the API sends for creating a secret key with limited access in each mode. */
export const CREATE_KEY_URLS: StripeStatusResult['createKeyUrls'] = {
  test: 'https://dashboard.stripe.com/test/apikeys/create?name=CanUp&permissions[]=rak_product_write',
  live: 'https://dashboard.stripe.com/apikeys/create?name=CanUp&permissions[]=rak_product_write',
};

/** `GET /v1/apps/:appId/stripe` for an app with no Stripe key. */
export const NOT_CONNECTED_STRIPE_STATUS: StripeStatusResult = {
  state: 'not_connected',
  maskedKey: null,
  webhookUrl: null,
  lastCheckedAt: null,
  missingPermissions: [],
  mode: null,
  keyKind: null,
  createKeyUrls: CREATE_KEY_URLS,
  checkoutSettings: null,
};

/** What setting the icon of the test app answers. */
const ICON_RESULT = {
  iconUrl: 'https://canup.link/icons/AAFtest12345/0123456789abcdef.png',
  color: '#0b7a75',
};

// =============================================================================
// MockCanupClient
// =============================================================================

/**
 * Shape of the mock CanupClient returned by createMockCanupClient.
 * Each method is a vi.fn() mock.
 */
export interface MockCanupClient {
  getMe: Mock;
  revokeUserKey: Mock;
  exchangeCliLoginCode: Mock;
  registerApp: Mock;
  getAppInfo: Mock;
  setAppIcon: Mock;
  listApps: Mock;
  createApiKey: Mock;
  deployAction: Mock;
  createTrackOnlyAction: Mock;
  revokeAppKey: Mock;
  listActions: Mock;
  listActionsWithScript: Mock;
  deleteAction: Mock;
  testCode: Mock;
  listInvocations: Mock;
  getInvocationDetail: Mock;
  setSecret: Mock;
  listSecrets: Mock;
  deleteSecret: Mock;
  addDeps: Mock;
  listDeps: Mock;
  removeDep: Mock;
  clearDeps: Mock;
  getBuildStatus: Mock;
  connectStripe: Mock;
  stripeStatus: Mock;
  disconnectStripe: Mock;
}

/**
 * Re-apply default mock implementations on an existing MockCanupClient.
 * Called after vitest's mockReset clears implementations between tests.
 */
export function resetMockCanupClient(client: MockCanupClient): void {
  client.getMe.mockResolvedValue({
    id: 'usr-1',
    email: 'test@example.com',
    name: 'Test User',
    image: null,
    createdAt: '2026-01-01T00:00:00Z',
  });
  client.revokeUserKey.mockResolvedValue(undefined);
  client.exchangeCliLoginCode.mockResolvedValue({ key: 'cnup_userkey', keyId: 'apikey_test' });
  client.registerApp.mockResolvedValue({
    id: 'AAFtest12345',
    name: 'Test App',
  });
  client.getAppInfo.mockResolvedValue({
    id: 'AAFtest12345',
    name: 'Test App',
    createdAt: '2026-01-01T00:00:00Z',
  });
  client.setAppIcon.mockResolvedValue(ICON_RESULT);
  client.listApps.mockResolvedValue([]);
  client.createApiKey.mockResolvedValue({
    id: 'apikey_project',
    key: 'cnup_testkey_secret',
    prefix: 'cnup_testkey',
  });
  client.deployAction.mockResolvedValue({
    action: {
      id: 'act-1',
      slug: 'test-action',
      language: 'python',
      deployed: true,
      contentHash: 'hash1',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    lambdaReady: true,
  });
  client.createTrackOnlyAction.mockResolvedValue({
    action: {
      id: 'act-2',
      slug: 'test-action',
      language: null,
      deployed: false,
      contentHash: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
    lambdaReady: true,
  });
  client.revokeAppKey.mockResolvedValue(undefined);
  client.listActions.mockResolvedValue([]);
  client.listActionsWithScript.mockResolvedValue([]);
  client.deleteAction.mockResolvedValue({ deleted: 'test-action' });
  client.testCode.mockResolvedValue({
    ok: true,
    data: { result: null, durationMs: 0, printOutput: '' },
  });
  client.listInvocations.mockResolvedValue({ items: [], nextCursor: null });
  client.getInvocationDetail.mockResolvedValue({
    id: 'exec-1',
    actionSlug: 'test-action',
    status: 'success',
    durationMs: 50,
    errorType: null,
    createdAt: '2026-01-01T00:00:00Z',
    source: 'canva',
    detail: null,
  });
  client.setSecret.mockResolvedValue({ name: 'MY_SECRET', created: true, synced: true });
  client.listSecrets.mockResolvedValue([]);
  client.deleteSecret.mockResolvedValue({ deleted: 'MY_SECRET', synced: true });
  client.addDeps.mockResolvedValue({
    cached: false,
    buildId: 'build-1',
    status: 'building',
    packages: [],
  });
  client.listDeps.mockResolvedValue({ packages: [], layerSize: null, layerArn: null });
  client.removeDep.mockResolvedValue({
    deleted: 'express',
    buildId: 'build-1',
    status: 'building',
  });
  client.clearDeps.mockResolvedValue({ cleared: true });
  client.getBuildStatus.mockResolvedValue({
    id: 'build-1',
    status: 'success',
    layerVersionArn: null,
    sizeBytes: null,
    errorMessage: null,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  });
  client.connectStripe.mockResolvedValue({ connected: true });
  client.stripeStatus.mockResolvedValue(NOT_CONNECTED_STRIPE_STATUS);
  client.disconnectStripe.mockResolvedValue({ disconnected: true, subscriptionsCanceled: 0 });
}

/**
 * Mock factory for CanupClient.
 *
 * Returns an object matching all CanupClient public methods as vi.fn() instances.
 * Each method resolves to a sensible default (empty arrays, generic objects).
 * Pass overrides to customize any method's mock implementation.
 */
export function createMockCanupClient(overrides?: Partial<MockCanupClient>): MockCanupClient {
  return {
    // Auth / user
    getMe: vi.fn().mockResolvedValue({
      id: 'usr-1',
      email: 'test@example.com',
      name: 'Test User',
      image: null,
      createdAt: '2026-01-01T00:00:00Z',
    }),
    revokeUserKey: vi.fn().mockResolvedValue(undefined),
    exchangeCliLoginCode: vi.fn().mockResolvedValue({ key: 'cnup_userkey', keyId: 'apikey_test' }),

    // App management
    registerApp: vi.fn().mockResolvedValue({ id: 'AAFtest12345', name: 'Test App' }),
    getAppInfo: vi.fn().mockResolvedValue({
      id: 'AAFtest12345',
      name: 'Test App',
      createdAt: '2026-01-01T00:00:00Z',
    }),
    setAppIcon: vi.fn().mockResolvedValue(ICON_RESULT),
    listApps: vi.fn().mockResolvedValue([]),
    createApiKey: vi.fn().mockResolvedValue({
      id: 'apikey_project',
      key: 'cnup_testkey_secret',
      prefix: 'cnup_testkey',
    }),

    // Actions
    deployAction: vi.fn().mockResolvedValue({
      action: {
        id: 'act-1',
        slug: 'test-action',
        language: 'python',
        deployed: true,
        contentHash: 'hash1',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      lambdaReady: true,
    }),
    createTrackOnlyAction: vi.fn().mockResolvedValue({
      action: {
        id: 'act-2',
        slug: 'test-action',
        language: null,
        deployed: false,
        contentHash: null,
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      lambdaReady: true,
    }),
    revokeAppKey: vi.fn().mockResolvedValue(undefined),
    listActions: vi.fn().mockResolvedValue([]),
    listActionsWithScript: vi.fn().mockResolvedValue([]),
    deleteAction: vi.fn().mockResolvedValue({ deleted: 'test-action' }),
    testCode: vi
      .fn()
      .mockResolvedValue({ ok: true, data: { result: null, durationMs: 0, printOutput: '' } }),

    // Invocation logs
    listInvocations: vi.fn().mockResolvedValue({ items: [], nextCursor: null }),
    getInvocationDetail: vi.fn().mockResolvedValue({
      id: 'exec-1',
      actionSlug: 'test-action',
      status: 'success',
      durationMs: 50,
      errorType: null,
      createdAt: '2026-01-01T00:00:00Z',
      source: 'canva',
      detail: null,
    }),

    // Secrets
    setSecret: vi.fn().mockResolvedValue({ name: 'MY_SECRET', created: true, synced: true }),
    listSecrets: vi.fn().mockResolvedValue([]),
    deleteSecret: vi.fn().mockResolvedValue({ deleted: 'MY_SECRET', synced: true }),

    // Deps
    addDeps: vi.fn().mockResolvedValue({
      cached: false,
      buildId: 'build-1',
      status: 'building',
      packages: [],
    }),
    listDeps: vi.fn().mockResolvedValue({ packages: [], layerSize: null, layerArn: null }),
    removeDep: vi
      .fn()
      .mockResolvedValue({ deleted: 'express', buildId: 'build-1', status: 'building' }),
    clearDeps: vi.fn().mockResolvedValue({ cleared: true }),
    getBuildStatus: vi.fn().mockResolvedValue({
      id: 'build-1',
      status: 'success',
      layerVersionArn: null,
      sizeBytes: null,
      errorMessage: null,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    }),

    // Stripe
    connectStripe: vi.fn().mockResolvedValue({ connected: true }),
    stripeStatus: vi.fn().mockResolvedValue(NOT_CONNECTED_STRIPE_STATUS),
    disconnectStripe: vi.fn().mockResolvedValue({ disconnected: true, subscriptionsCanceled: 0 }),

    ...overrides,
  };
}

// =============================================================================
// MockOutput
// =============================================================================

/**
 * Shape of the mock output returned by createMockOutput.
 */
export interface MockOutput {
  success: Mock;
  error: Mock;
  warn: Mock;
  hint: Mock;
  info: Mock;
  label: Mock;
  dim: Mock;
  patch: Mock;
  formatTable: Mock;
}

/**
 * Re-apply default mock implementations on an existing MockOutput.
 */
export function resetMockOutput(output: MockOutput): void {
  output.dim.mockImplementation((msg: string) => msg);
  output.formatTable.mockImplementation((_headers: string[], _rows: string[][]) => '');
}

/**
 * Mock factory for CLI output helpers (ui/output.ts).
 *
 * Returns all styled output functions as vi.fn() instances.
 * `dim` defaults to a pass-through so string formatting still works in tests.
 */
export function createMockOutput(): MockOutput {
  return {
    success: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    hint: vi.fn(),
    info: vi.fn(),
    label: vi.fn(),
    dim: vi.fn((msg: string) => msg),
    patch: vi.fn(),
    formatTable: vi.fn((_headers: string[], _rows: string[][]) => ''),
  };
}

// =============================================================================
// MockProject
// =============================================================================

/**
 * Shape of the mock project returned by createMockProject.
 */
export interface MockProject {
  config: { appId: string };
  apiKey: string;
  canupDir: string;
  projectRoot: string;
}

/**
 * Mock factory for requireProject() / LoadedProject.
 *
 * Returns a LoadedProject-shaped object with sensible defaults.
 * Pass overrides to customize any field.
 */
export function createMockProject(overrides?: Partial<MockProject>): MockProject {
  return {
    config: { appId: 'test-app-id' },
    apiKey: 'cnup_test_key',
    canupDir: '/project/canup',
    projectRoot: '/project',
    ...overrides,
  };
}

// =============================================================================
// MockSpinner
// =============================================================================

/**
 * Shape of the mock spinner returned by createMockSpinner.
 */
export interface MockSpinner {
  withSpinner: Mock;
  createSpinner: Mock;
}

/**
 * Re-apply default mock implementations on an existing MockSpinner.
 */
export function resetMockSpinner(spinner: MockSpinner): void {
  spinner.withSpinner.mockImplementation(
    async <T>(_text: string, fn: () => Promise<T>, _success?: string): Promise<T> => fn(),
  );
  spinner.createSpinner.mockImplementation((_text: string) => ({
    update: vi.fn(),
    succeed: vi.fn(),
    fail: vi.fn(),
    stop: vi.fn(),
  }));
}

/**
 * Mock factory for withSpinner.
 *
 * The default implementation executes the wrapped function immediately
 * (no spinner UI) and returns its result. This solves the withSpinner
 * re-mock problem -- tests no longer need to individually
 * mock withSpinner in beforeEach after vi.clearAllMocks() clears call counts.
 */
export function createMockSpinner(): MockSpinner {
  return {
    withSpinner: vi.fn(
      async <T>(_text: string, fn: () => Promise<T>, _success?: string): Promise<T> => fn(),
    ),
    createSpinner: vi.fn((_text: string) => ({
      update: vi.fn(),
      succeed: vi.fn(),
      fail: vi.fn(),
      stop: vi.fn(),
    })),
  };
}

// =============================================================================
// Prompt exit — the error @inquirer/prompts rejects with on Ctrl-C
// =============================================================================

/**
 * The error a `@inquirer/prompts` prompt rejects with when the user closes it
 * with Ctrl-C. The class is not exported by `@inquirer/prompts`, so callers
 * recognize it by name.
 */
export function createPromptExitError(): Error {
  return Object.assign(new Error('User force closed the prompt with SIGINT'), {
    name: 'ExitPromptError',
  });
}

// =============================================================================
// MockIsTTY — Disposable helper for the terminal of a command
// =============================================================================

/**
 * Create a Disposable that temporarily overrides isTTY on process.stdin
 * and process.stdout, as a shell does; pass
 * `stdout` too for a coding agent's terminal whose output goes elsewhere.
 *
 * Usage with `using`:
 *   using _tty = mockIsTTY(true);
 *   // both are now terminals
 *   // auto-restored when _tty goes out of scope
 */
export function mockIsTTY(
  value: boolean | undefined,
  stdout: boolean | undefined = value,
): Disposable {
  const streams = [process.stdin, process.stdout];
  const originals = streams.map((stream) => stream.isTTY);
  const set = (stream: object, isTTY: boolean | undefined) =>
    Object.defineProperty(stream, 'isTTY', { value: isTTY, configurable: true });
  set(process.stdin, value);
  set(process.stdout, stdout);
  return {
    [Symbol.dispose]: () => {
      streams.forEach((stream, index) => set(stream, originals[index]));
    },
  };
}
