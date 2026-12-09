import { EventEmitter } from 'node:events';
import { describe, expect, vi, type Mock } from 'vitest';
import { CanupError, type CliTokenRequest } from '@canup/contracts';
import { test as baseTest, output, client, tokenStore } from '#test/fixtures.js';
import { LoginCancelledError } from './oauth-server.js';
import { challengeFor } from './pkce.js';

const { mockStartCallbackServer, mockOpen } = vi.hoisted(() => ({
  mockStartCallbackServer: vi.fn(),
  mockOpen: vi.fn(),
}));

vi.mock('../auth/oauth-server.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./oauth-server.js')>()),
  startCallbackServer: mockStartCallbackServer,
}));

vi.mock('../auth/token-store.js', () => tokenStore);

vi.mock('../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

vi.mock('../ui/output.js', () => output);

vi.mock('open', () => ({
  default: mockOpen,
}));

/**
 * Set up for every test, used or not: the mock API client's default responses
 * (its fixture applies them; `mockReset` clears them between tests), captured
 * console output for the printed login URL, and a browser opener: `open`
 * resolves with the process it spawned.
 */
const test = baseTest.extend<{ sharedMocks: void; opener: EventEmitter }>({
  sharedMocks: [
    async ({ client: _, processMocks: _processMocks }, use) => {
      await use();
    },
    { auto: true },
  ],
  opener: [
    async ({}, use) => {
      const opener = new EventEmitter();
      mockOpen.mockResolvedValue(opener);
      await use(opener);
    },
    { auto: true },
  ],
});

const PORT = 4444;
const LOGIN_CODE = 'login_code';

interface CapturedUrl {
  href: string;
  params: URLSearchParams;
}

function captureOpenedUrl(): CapturedUrl {
  const arg = mockOpen.mock.calls[0]?.[0];
  if (typeof arg !== 'string') throw new Error('open() was not called with a string URL');
  const url = new URL(arg);
  return { href: arg, params: url.searchParams };
}

/** A callback server that receives the approved login's code. */
function approvingCallbackServer(close: Mock = vi.fn()) {
  return {
    port: PORT,
    callbackPromise: Promise.resolve({ code: LOGIN_CODE }),
    close,
  };
}

function exchangedRequest(exchange: Mock): CliTokenRequest {
  return exchange.mock.calls[0]?.[0] as CliTokenRequest;
}

describe('performLogin', () => {
  test('opens browser at <apiUrl>/cli/login with port, host, and state', async ({ output: o }) => {
    vi.stubEnv('CANUP_URL', 'https://test.api');
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer());

    const { performLogin } = await import('../auth/perform-login.js');
    await performLogin();

    const captured = captureOpenedUrl();
    expect(captured.href).toMatch(/^https:\/\/test\.api\/cli\/login\?/);
    expect(captured.params.get('port')).toBe(String(PORT));
    expect(captured.params.get('host')).not.toBeNull(); // os.hostname() is best-effort
    expect(captured.params.get('state')).toBeTruthy();
    expect(o.info).toHaveBeenCalledWith('Opening browser for GitHub login...');
  });

  test('opens /cli/login with code_challenge = S256(verifier) and method S256', async ({
    client: c,
  }) => {
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer());

    const { performLogin } = await import('../auth/perform-login.js');
    await performLogin();

    const { codeVerifier } = exchangedRequest(c.exchangeCliLoginCode);
    const captured = captureOpenedUrl();
    expect(captured.params.get('code_challenge')).toBe(challengeFor(codeVerifier));
    expect(captured.params.get('code_challenge_method')).toBe('S256');
    expect(captured.href).not.toContain(codeVerifier);
  });

  test('exchanges the callback code with the verifier and saves the key from the token response', async ({
    client: c,
  }) => {
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer());
    c.exchangeCliLoginCode.mockResolvedValue({ key: 'cnup_exchanged', keyId: 'apikey_exchanged' });

    const { performLogin } = await import('../auth/perform-login.js');
    await performLogin();

    expect(c.exchangeCliLoginCode).toHaveBeenCalledWith({
      code: LOGIN_CODE,
      codeVerifier: expect.any(String),
    });
    expect(tokenStore.saveCredentials).toHaveBeenCalledWith({
      userKey: 'cnup_exchanged',
      keyId: 'apikey_exchanged',
    });
  });

  test('saves credentials and prints "Logged in as <email>." on success', async ({
    output: o,
    client: c,
  }) => {
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer());
    c.exchangeCliLoginCode.mockResolvedValue({ key: 'cnup_real', keyId: 'apikey_real' });
    c.getMe.mockResolvedValue({
      id: 'u1',
      email: 'dev@example.com',
      name: 'Dev',
      image: null,
      createdAt: '2026-01-01T00:00:00Z',
    });

    const { performLogin } = await import('../auth/perform-login.js');
    const result = await performLogin();

    expect(tokenStore.saveCredentials).toHaveBeenCalledWith({
      userKey: 'cnup_real',
      keyId: 'apikey_real',
    });
    expect(result).toEqual({ userKey: 'cnup_real', keyId: 'apikey_real' });
    expect(o.success).toHaveBeenCalledWith('Logged in as dev@example.com.');
  });

  test('the callback server expects the state sent to the login page', async () => {
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer());

    const { performLogin } = await import('../auth/perform-login.js');
    await performLogin();

    const sentState = captureOpenedUrl().params.get('state');
    expect(sentState).toBeTruthy();
    expect(mockStartCallbackServer).toHaveBeenCalledWith(sentState);
  });

  test('a cancelled login rejects with exactly `Login cancelled.` and saves nothing', async ({
    client: c,
  }) => {
    mockStartCallbackServer.mockImplementation(async () => ({
      port: PORT,
      callbackPromise: Promise.reject(new LoginCancelledError()),
      close: vi.fn(),
    }));

    const { performLogin } = await import('../auth/perform-login.js');

    await expect(performLogin()).rejects.toThrow(/^Login cancelled\.$/);
    expect(c.exchangeCliLoginCode).not.toHaveBeenCalled();
    expect(tokenStore.saveCredentials).not.toHaveBeenCalled();
  });

  test('a rejected login code surfaces the API error and saves nothing', async ({ client: c }) => {
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer());
    const rejected = new CanupError(
      'INVALID_CLI_LOGIN_CODE',
      'This login code is invalid, expired or already used. Run `canup login` again.',
      400,
    );
    c.exchangeCliLoginCode.mockRejectedValue(rejected);

    const { performLogin } = await import('../auth/perform-login.js');

    await expect(performLogin()).rejects.toBe(rejected);
    expect(tokenStore.saveCredentials).not.toHaveBeenCalled();
  });

  test('prints the login URL even when the browser opens', async ({ processMocks }) => {
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer());

    const { performLogin } = await import('../auth/perform-login.js');
    await performLogin();

    expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining(captureOpenedUrl().href));
  });

  test('when open rejects, the login still completes from the callback', async ({
    processMocks,
  }) => {
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer());
    mockOpen.mockRejectedValue(new Error('No browser found'));

    const { performLogin } = await import('../auth/perform-login.js');
    await performLogin();

    expect(processMocks.log).toHaveBeenCalledWith(expect.stringContaining('/cli/login'));
    expect(tokenStore.saveCredentials).toHaveBeenCalled();
  });

  test('when the opener emits an error, the login neither crashes nor stops waiting', async ({
    opener,
  }) => {
    let deliverCallback!: (callback: { code: string }) => void;
    mockStartCallbackServer.mockImplementation(async () => ({
      port: PORT,
      callbackPromise: new Promise<{ code: string }>((resolve) => {
        deliverCallback = resolve;
      }),
      close: vi.fn(),
    }));

    const { performLogin } = await import('../auth/perform-login.js');
    const login = performLogin();
    await vi.waitFor(() => expect(mockOpen).toHaveBeenCalled());

    expect(() => opener.emit('error', new Error('spawn xdg-open ENOENT'))).not.toThrow();

    deliverCallback({ code: LOGIN_CODE });
    await login;
    expect(tokenStore.saveCredentials).toHaveBeenCalled();
  });

  test('a bad CANUP_URL rejects and closes the callback server', async () => {
    vi.stubEnv('CANUP_URL', 'not a url');
    const closeFn = vi.fn();
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer(closeFn));

    const { performLogin } = await import('../auth/perform-login.js');

    await expect(performLogin()).rejects.toThrow('Invalid URL');
    expect(closeFn).toHaveBeenCalled();
  });

  test('closes the callback server after receiving the result', async ({ client: c }) => {
    const closeFn = vi.fn();
    mockStartCallbackServer.mockImplementation(async () => approvingCallbackServer(closeFn));
    c.getMe.mockResolvedValue({
      id: 'u1',
      email: 'a@b',
      name: null,
      image: null,
      createdAt: '2026-01-01',
    });

    const { performLogin } = await import('../auth/perform-login.js');
    await performLogin();

    expect(closeFn).toHaveBeenCalled();
  });
});
