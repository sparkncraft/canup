import { describe, test as baseTest, expect, vi } from 'vitest';
import { CanupClient } from './api-client.js';
import { RateLimitedError } from './rate-limit.js';
import { CanupError } from '@canup/contracts';

// ──────────────────────────────────────────────
// Fetch mock setup
// ──────────────────────────────────────────────

const mockFetch = vi.fn();

const test = baseTest.extend<{ _fetch: void }>({
  _fetch: [
    async ({}, use) => {
      vi.stubGlobal('fetch', mockFetch);
      await use();
    },
    { auto: true },
  ],
});

/** Wrap data in the standard API success envelope and return a fetch Response-like object. */
function okResponse<T>(data: T) {
  return { ok: true, status: 200, json: () => Promise.resolve({ ok: true, data }) };
}

/** Return an API error envelope wrapped in a fetch Response-like object. */
function errorResponse(code: string, message: string, status = 400) {
  return {
    ok: false,
    status,
    json: () => Promise.resolve({ ok: false, error: { code, message } }),
  };
}

/** A 429 rate-limit envelope, with a `Retry-After` header when one is given. */
function rateLimitedResponse(retryAfter?: string) {
  return {
    ...errorResponse('RATE_LIMITED', 'Too many requests. Try again in 30 s.', 429),
    statusText: 'Too Many Requests',
    headers: new Headers(retryAfter === undefined ? {} : { 'Retry-After': retryAfter }),
  };
}

/** For testCode which returns raw TestResult (not unwrapped). */
function rawResponse(body: unknown, httpOk = true, status = 200) {
  return { ok: httpOk, status, json: () => Promise.resolve(body) };
}

// ──────────────────────────────────────────────
// CanupClient tests
// ──────────────────────────────────────────────

describe('CanupClient', () => {
  // Helper: create a client with defaults for most tests
  function createClient(opts?: { apiUrl?: string; token?: string }) {
    return new CanupClient({ apiUrl: 'https://test.api', token: 'test-token', ...opts });
  }

  // Helper: extract the URL string passed to fetch
  function fetchUrl(): string {
    return mockFetch.mock.calls[0][0] as string;
  }

  // Helper: extract the RequestInit options passed to fetch
  function fetchOpts(): RequestInit & { headers: Record<string, string> } {
    return mockFetch.mock.calls[0][1] as RequestInit & { headers: Record<string, string> };
  }

  // ──── Constructor ────

  describe('constructor', () => {
    test('uses apiUrl from options when provided', async () => {
      mockFetch.mockResolvedValueOnce(
        okResponse({ id: '1', email: 'a@b.c', name: null, image: null, createdAt: '' }),
      );
      const client = new CanupClient({ apiUrl: 'https://custom.test', token: 'tok' });
      await client.getMe();
      expect(fetchUrl()).toMatch(/^https:\/\/custom\.test/);
    });

    test('falls back to CANUP_URL env var', async () => {
      vi.stubEnv('CANUP_URL', 'https://env.test');
      mockFetch.mockResolvedValueOnce(
        okResponse({ id: '1', email: 'a@b.c', name: null, image: null, createdAt: '' }),
      );
      const client = new CanupClient({ token: 'tok' });
      await client.getMe();
      expect(fetchUrl()).toMatch(/^https:\/\/env\.test/);
    });

    test('defaults to https://canup.link when neither option nor env set', async () => {
      mockFetch.mockResolvedValueOnce(
        okResponse({ id: '1', email: 'a@b.c', name: null, image: null, createdAt: '' }),
      );
      const client = new CanupClient({ token: 'tok' });
      await client.getMe();
      expect(fetchUrl()).toMatch(/^https:\/\/canup\.link/);
    });
  });

  // ──── Auth header ────

  describe('auth header', () => {
    test('sends Authorization: Bearer when token is set', async () => {
      mockFetch.mockResolvedValueOnce(
        okResponse({ id: '1', email: 'a@b.c', name: null, image: null, createdAt: '' }),
      );
      const client = createClient();
      await client.getMe();
      expect(fetchOpts().headers.Authorization).toBe('Bearer test-token');
    });

    test('omits Authorization header when no token', async () => {
      mockFetch.mockResolvedValueOnce(
        okResponse({ id: '1', email: 'a@b.c', name: null, image: null, createdAt: '' }),
      );
      const client = new CanupClient({ apiUrl: 'https://test.api' });
      await client.getMe();
      expect(fetchOpts().headers).not.toHaveProperty('Authorization');
    });
  });

  // ──── Content-Type header ────

  describe('content-type header', () => {
    test('always sends Content-Type: application/json', async () => {
      mockFetch.mockResolvedValueOnce(okResponse([]));
      const client = createClient();
      await client.listApps();
      expect(fetchOpts().headers['Content-Type']).toBe('application/json');
    });
  });

  // ──── X-Canup-Client header ────

  describe('X-Canup-Client header', () => {
    test('sends canup-cli/<semver> on JSON requests', async () => {
      mockFetch.mockResolvedValueOnce(okResponse([]));
      const client = createClient();
      await client.listApps();
      expect(fetchOpts().headers['X-Canup-Client']).toMatch(/^canup-cli\/\d+\.\d+\.\d+/);
    });

    test('sends canup-cli/<semver> on the test endpoint', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true, data: { result: null, durationMs: 0, printOutput: '' } }),
      });
      const client = createClient();
      await client.testCode('app-1', 'x', 'python', {});
      expect(fetchOpts().headers['X-Canup-Client']).toMatch(/^canup-cli\/\d+\.\d+\.\d+/);
    });

    test('sends the header even without an auth token', async () => {
      mockFetch.mockResolvedValueOnce(okResponse([]));
      const client = new CanupClient({ apiUrl: 'https://test.api' });
      await client.listApps();
      expect(fetchOpts().headers['X-Canup-Client']).toMatch(/^canup-cli\/\d+\.\d+\.\d+/);
    });
  });

  // ──── Error handling (via request()) ────

  describe('error handling via request()', () => {
    test('throws a CanupError with httpStatus and code on API error envelope', async () => {
      mockFetch.mockResolvedValueOnce(errorResponse('NotFoundError', 'App not found', 404));
      const client = createClient();

      const err = await client.getMe().catch((e: unknown) => e);

      expect(err).toBeInstanceOf(CanupError);
      expect((err as CanupError).message).toBe('App not found');
      expect((err as CanupError).httpStatus).toBe(404);
      expect((err as CanupError).code).toBe('NotFoundError');
    });

    test('error message matches the API error message', async () => {
      mockFetch.mockResolvedValueOnce(errorResponse('ValidationError', 'Invalid input', 422));
      const client = createClient();

      await expect(client.listApps()).rejects.toThrow('Invalid input');
    });

    test('throws when response is not valid JSON', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      });
      const client = createClient();

      await expect(client.getMe()).rejects.toThrow();
    });

    test.for([
      { header: '12', expected: 12 },
      { header: undefined, expected: undefined },
      { header: 'Wed, 21 Oct 2026 07:28:00 GMT', expected: undefined },
    ])('429 carries Retry-After $header as retryAfterSeconds', async ({ header, expected }) => {
      mockFetch.mockResolvedValueOnce(rateLimitedResponse(header));
      const client = createClient();

      const err = await client.listApps().catch((e: unknown) => e);

      expect(err).toBeInstanceOf(RateLimitedError);
      expect((err as RateLimitedError).code).toBe('RATE_LIMITED');
      expect((err as RateLimitedError).httpStatus).toBe(429);
      expect((err as RateLimitedError).retryAfterSeconds).toBe(expected);
    });

    test('a proxy 429 without a JSON body is a rate-limit error', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({ 'Retry-After': '9' }),
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      });
      const client = createClient();

      const err = await client.listApps().catch((e: unknown) => e);

      expect(err).toBeInstanceOf(RateLimitedError);
      expect((err as RateLimitedError).code).toBe('TRANSPORT_ERROR');
      expect((err as RateLimitedError).retryAfterSeconds).toBe(9);
    });

    test.for([
      { name: 'a 401', response: errorResponse('UNAUTHENTICATED', 'Unauthorized', 401) },
      {
        name: 'a 429 that is not a rate limit',
        response: errorResponse('APP_CONCURRENCY_EXCEEDED', 'Too many concurrent runs', 429),
      },
    ])('$name is not a rate-limit error', async ({ response }) => {
      mockFetch.mockResolvedValueOnce(response);
      const client = createClient();

      const err = await client.listApps().catch((e: unknown) => e);

      expect(err).toBeInstanceOf(CanupError);
      expect(err).not.toBeInstanceOf(RateLimitedError);
    });
  });

  // ──── Transport failures (no response) ────

  describe('transport failures', () => {
    /** The rejection Node's fetch produces when no response arrives. */
    function fetchFailed(cause?: Error): TypeError {
      return new TypeError('fetch failed', cause ? { cause } : undefined);
    }

    test('a refused connection throws TRANSPORT_ERROR naming the host and ECONNREFUSED', async () => {
      const failure = fetchFailed(
        Object.assign(new AggregateError([], ''), { code: 'ECONNREFUSED' }),
      );
      mockFetch.mockRejectedValueOnce(failure);
      const client = createClient({ apiUrl: 'https://localhost:4000' });

      const err = await client.listApps().catch((e: unknown) => e);

      expect(err).toBeInstanceOf(CanupError);
      expect((err as CanupError).code).toBe('TRANSPORT_ERROR');
      expect((err as CanupError).message).toBe("Couldn't reach localhost:4000 (ECONNREFUSED).");
      expect((err as CanupError).cause).toBe(failure);
    });

    test.for([
      {
        name: 'an unknown host',
        cause: Object.assign(new Error('getaddrinfo ENOTFOUND test.api'), { code: 'ENOTFOUND' }),
        reason: 'ENOTFOUND',
      },
      {
        name: 'a connect timeout',
        cause: Object.assign(new Error('Connect Timeout Error'), {
          code: 'UND_ERR_CONNECT_TIMEOUT',
        }),
        reason: 'UND_ERR_CONNECT_TIMEOUT',
      },
      { name: 'a cause without a code', cause: new Error('bad port'), reason: 'bad port' },
      { name: 'a failure without a cause', cause: undefined, reason: 'fetch failed' },
    ])('$name is reported with $reason', async ({ cause, reason }) => {
      mockFetch.mockRejectedValue(fetchFailed(cause));
      const client = createClient();

      await expect(client.getMe()).rejects.toThrow(`Couldn't reach test.api (${reason}).`);
    });

    test('an API URL without a host is named in full', async () => {
      mockFetch.mockRejectedValueOnce(fetchFailed(new Error('unknown scheme')));
      const client = createClient({ apiUrl: 'localhost:3000' });

      await expect(client.getMe()).rejects.toThrow(
        "Couldn't reach localhost:3000/v1/me (unknown scheme).",
      );
    });

    test('the test endpoint reports an unreachable host the same way', async () => {
      mockFetch.mockRejectedValueOnce(
        fetchFailed(Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' })),
      );
      const client = createClient();

      const err = await client.testCode('a1', 'code', 'nodejs', {}).catch((e: unknown) => e);

      expect((err as CanupError).code).toBe('TRANSPORT_ERROR');
      expect((err as CanupError).message).toBe("Couldn't reach test.api (ECONNREFUSED).");
    });

    test('an aborted request rethrows the AbortError', async () => {
      const aborted = new DOMException('This operation was aborted', 'AbortError');
      mockFetch.mockRejectedValueOnce(aborted);
      const client = createClient();

      await expect(client.revokeUserKey('apikey_x', { signal: AbortSignal.abort() })).rejects.toBe(
        aborted,
      );
    });
  });

  // ──── Time limits ────

  // A server or proxy that never answers, or sends its headers and then
  // stalls, must not leave a command waiting forever.
  describe('time limits', () => {
    const timedTest = test.extend('timers', { auto: true }, async ({}, { onCleanup }) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      onCleanup(() => {
        vi.useRealTimers();
      });
    });

    /** fetch as Node runs it: pending until the request's signal aborts. */
    function hangingFetch() {
      mockFetch.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener('abort', () => reject(init.signal?.reason));
          }),
      );
    }

    /** Headers that arrive, then a body that never ends. */
    function stalledBody() {
      mockFetch.mockResolvedValue({ ok: true, status: 200, json: () => new Promise(() => {}) });
    }

    async function settleWithin<T>(call: Promise<T>, limitMs: number): Promise<unknown> {
      let settled = false;
      const outcome = call.then(
        () => ((settled = true), null),
        (err: unknown) => ((settled = true), err),
      );
      await vi.advanceTimersByTimeAsync(limitMs - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      return outcome;
    }

    timedTest.for([
      ['a request that never answers', hangingFetch],
      ['an answer that stalls after its headers', stalledBody],
    ] as const)('%s ends after the request time limit', async ([, setUp]) => {
      setUp();
      const { REQUEST_TIMEOUT_MS } = await import('./api-client.js');

      const err = await settleWithin(createClient().listApps(), REQUEST_TIMEOUT_MS);

      expect(err).toBeInstanceOf(CanupError);
      expect(err).toMatchObject({
        code: 'TRANSPORT_ERROR',
        message: `No answer from test.api within ${REQUEST_TIMEOUT_MS / 1000} seconds.`,
      });
    });

    timedTest('a test run has the same limit, its result included', async () => {
      stalledBody();
      const { REQUEST_TIMEOUT_MS } = await import('./api-client.js');

      const err = await settleWithin(
        createClient().testCode('a1', 'code', 'nodejs', {}),
        REQUEST_TIMEOUT_MS,
      );

      expect(err).toMatchObject({ code: 'TRANSPORT_ERROR' });
    });

    // A deploy waits for the action's runtime to be ready on the server.
    timedTest('a deploy has its own, longer limit', async () => {
      hangingFetch();
      const { DEPLOY_TIMEOUT_MS } = await import('./api-client.js');

      const err = await settleWithin(
        createClient().deployAction('a1', 'hello', 'code', 'nodejs'),
        DEPLOY_TIMEOUT_MS,
      );

      expect(err).toMatchObject({
        code: 'TRANSPORT_ERROR',
        message: `No answer from test.api within ${DEPLOY_TIMEOUT_MS / 1000} seconds.`,
      });
    });
  });

  // ──── Transient transport failures (retried reads) ────

  describe('transient transport failures', () => {
    const retryTest = test.extend('timers', async ({}, { onCleanup }) => {
      vi.useFakeTimers();
      onCleanup(() => {
        vi.useRealTimers();
      });
      return {
        advance: async (ms: number) => {
          await vi.advanceTimersByTimeAsync(ms);
        },
        /** Runs `promise` to completion while the retry waits elapse. */
        settle: async <T>(promise: Promise<T>): Promise<T> => {
          const settled = promise.then(
            (value) => ({ value }),
            (error: unknown) => ({ error }),
          );
          await vi.runAllTimersAsync();
          const result = await settled;
          if ('error' in result) throw result.error;
          return result.value;
        },
      };
    });

    function transient(code: string): TypeError {
      return new TypeError('fetch failed', {
        cause: Object.assign(new Error(`connect ${code}`), { code }),
      });
    }

    const USER = { id: '1', email: 'a@b.c', name: null, image: null, createdAt: '' };

    retryTest.for(['ETIMEDOUT', 'ECONNRESET', 'ENETUNREACH'])(
      'a read that fails with %s is sent again and succeeds',
      async (code, { timers }) => {
        mockFetch.mockRejectedValueOnce(transient(code)).mockResolvedValueOnce(okResponse(USER));
        const client = createClient();

        await expect(timers.settle(client.getMe())).resolves.toEqual(USER);
        expect(mockFetch).toHaveBeenCalledTimes(2);
      },
    );

    retryTest(
      'a read that keeps failing is sent three times, then reported',
      async ({ timers }) => {
        mockFetch.mockRejectedValue(transient('ETIMEDOUT'));
        const client = createClient();

        await expect(timers.settle(client.listApps())).rejects.toThrow(
          "Couldn't reach test.api (ETIMEDOUT).",
        );
        expect(mockFetch).toHaveBeenCalledTimes(3);
      },
    );

    retryTest('each retry waits longer than the one before', async ({ timers }) => {
      mockFetch
        .mockRejectedValueOnce(transient('ECONNRESET'))
        .mockRejectedValueOnce(transient('ECONNRESET'))
        .mockResolvedValueOnce(okResponse([]));
      const client = createClient();

      const pending = client.listApps();
      await timers.advance(0);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      await timers.advance(250);
      expect(mockFetch).toHaveBeenCalledTimes(2);
      await timers.advance(250);
      expect(mockFetch).toHaveBeenCalledTimes(2);
      await timers.advance(250);
      expect(mockFetch).toHaveBeenCalledTimes(3);
      await expect(pending).resolves.toEqual([]);
    });

    retryTest.for([
      ['POST', (client: CanupClient) => client.registerApp('canva-1', 'Acme')],
      ['PUT', (client: CanupClient) => client.setSecret('a1', 'KEY', 'value')],
      ['DELETE', (client: CanupClient) => client.deleteSecret('a1', 'KEY')],
    ] as const)('a %s is never sent again', async ([, call], { timers }) => {
      mockFetch.mockRejectedValue(transient('ECONNRESET'));

      await expect(timers.settle(call(createClient()))).rejects.toThrow(
        "Couldn't reach test.api (ECONNRESET).",
      );
      expect(mockFetch).toHaveBeenCalledOnce();
    });

    retryTest('a failure that is not transient is reported at once', async ({ timers }) => {
      mockFetch.mockRejectedValue(transient('ECONNREFUSED'));

      await expect(timers.settle(createClient().getMe())).rejects.toThrow(
        "Couldn't reach test.api (ECONNREFUSED).",
      );
      expect(mockFetch).toHaveBeenCalledOnce();
    });
  });

  // ──── getMe ────

  describe('getMe', () => {
    test('sends GET to /v1/me and returns user info', async () => {
      const user = {
        id: 'u1',
        email: 'a@b.c',
        name: 'Test',
        image: null,
        createdAt: '2026-01-01',
      };
      mockFetch.mockResolvedValueOnce(okResponse(user));
      const client = createClient();
      const result = await client.getMe();

      expect(fetchUrl()).toBe('https://test.api/v1/me');
      expect(fetchOpts().method).toBeUndefined(); // defaults to GET
      expect(result).toEqual(user);
    });
  });

  // ──── revokeUserKey ────

  describe('revokeUserKey', () => {
    test('sends DELETE to /v1/me/api-keys/:keyId with URL encoding', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ revoked: 'apikey_abc' }));
      const client = createClient();
      await client.revokeUserKey('apikey/abc');

      expect(fetchUrl()).toBe('https://test.api/v1/me/api-keys/apikey%2Fabc');
      expect(fetchOpts().method).toBe('DELETE');
    });

    test('forwards AbortSignal to underlying fetch', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ revoked: 'apikey_x' }));
      const client = createClient();
      const ac = new AbortController();
      await client.revokeUserKey('apikey_x', { signal: ac.signal });

      // Aborting the caller's signal must abort the one fetch got, otherwise
      // the timeout in `canup logout` would be decorative.
      const sent = fetchOpts().signal!;
      expect(sent.aborted).toBe(false);
      ac.abort();
      expect(sent.aborted).toBe(true);
    });

    test('AbortError surfaces when the signal aborts before fetch resolves', async () => {
      mockFetch.mockImplementation(async (_url: string, init: RequestInit) => {
        // Simulate fetch honoring the signal: if it's aborted, reject with AbortError.
        if (init.signal?.aborted) {
          const err = new Error('aborted') as Error & { name: string };
          err.name = 'AbortError';
          throw err;
        }
        return okResponse({ revoked: 'apikey_x' });
      });

      const client = createClient();
      const ac = new AbortController();
      ac.abort();

      await expect(client.revokeUserKey('apikey_x', { signal: ac.signal })).rejects.toMatchObject({
        name: 'AbortError',
      });
    });
  });

  // ──── exchangeCliLoginCode ────

  describe('exchangeCliLoginCode', () => {
    test('sends POST to /v1/cli/token with no Authorization header and returns the key', async () => {
      const issued = { key: 'cnup_userkey', keyId: 'apikey_abc' };
      mockFetch.mockResolvedValueOnce(okResponse(issued));
      const client = new CanupClient({ apiUrl: 'https://test.api' });
      const result = await client.exchangeCliLoginCode({
        code: 'login_code',
        codeVerifier: 'verifier',
      });

      expect(fetchUrl()).toBe('https://test.api/v1/cli/token');
      expect(fetchOpts().method).toBe('POST');
      expect(fetchOpts().headers).not.toHaveProperty('Authorization');
      expect(JSON.parse(fetchOpts().body as string)).toEqual({
        code: 'login_code',
        codeVerifier: 'verifier',
      });
      expect(result).toEqual(issued);
    });
  });

  // ──── registerApp ────

  describe('registerApp', () => {
    test('sends POST to /v1/apps with canvaAppId and name', async () => {
      const app = { id: 'AAFcanva123', name: 'My App' };
      mockFetch.mockResolvedValueOnce(okResponse(app));
      const client = createClient();
      const result = await client.registerApp('canva-123', 'My App');

      expect(fetchUrl()).toBe('https://test.api/v1/apps');
      expect(fetchOpts().method).toBe('POST');
      expect(JSON.parse(fetchOpts().body as string)).toEqual({
        canvaAppId: 'canva-123',
        name: 'My App',
      });
      expect(result).toEqual(app);
    });
  });

  // ──── setAppIcon ────

  describe('setAppIcon', () => {
    test('sends the file itself with PUT to the app', async () => {
      const icon = { iconUrl: 'https://test.api/icons/AAFapp/abc.png', color: '#0b7a75' };
      const file = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 255]);
      mockFetch.mockResolvedValueOnce(okResponse(icon));

      const result = await createClient().setAppIcon('AAF/app', file);

      expect(fetchUrl()).toBe('https://test.api/v1/apps/AAF%2Fapp/icon');
      expect(fetchOpts().method).toBe('PUT');
      expect(fetchOpts().headers).toMatchObject({ 'Content-Type': 'application/octet-stream' });
      expect(fetchOpts().body).toEqual(file);
      expect(result).toEqual(icon);
    });
  });

  // ──── listApps ────

  describe('listApps', () => {
    test('sends GET to /v1/apps and returns array', async () => {
      const apps = [{ id: 'AAFapp1', name: 'App1', createdAt: '' }];
      mockFetch.mockResolvedValueOnce(okResponse(apps));
      const client = createClient();
      const result = await client.listApps();

      expect(fetchUrl()).toBe('https://test.api/v1/apps');
      expect(result).toEqual(apps);
    });
  });

  // ──── getAppInfo ────

  describe('getAppInfo', () => {
    test('sends GET to /v1/apps/:appId with URL encoding', async () => {
      const app = { id: 'AAFapp1', name: 'App1', createdAt: '' };
      mockFetch.mockResolvedValueOnce(okResponse(app));
      const client = createClient();
      const result = await client.getAppInfo('app/special');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/app%2Fspecial');
      expect(result).toEqual(app);
    });
  });

  // ──── createApiKey ────

  describe('createApiKey', () => {
    test('sends POST to /v1/apps/:appId/api-keys', async () => {
      const key = { key: 'sk_live_xxx', prefix: 'sk_live' };
      mockFetch.mockResolvedValueOnce(okResponse(key));
      const client = createClient();
      const result = await client.createApiKey('a1', 'production');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/api-keys');
      expect(fetchOpts().method).toBe('POST');
      expect(JSON.parse(fetchOpts().body as string)).toEqual({ name: 'production' });
      expect(result).toEqual(key);
    });
  });

  // ──── deployAction ────

  describe('deployAction', () => {
    test('sends PUT to /v1/apps/:appId/actions/:slug with code and language', async () => {
      const deployed = {
        action: {
          id: 'act1',
          slug: 'greet',
          language: 'nodejs',
          deployed: true,
          contentHash: 'abc123',
          createdAt: '',
          updatedAt: '',
        },
        lambdaReady: true,
      };
      mockFetch.mockResolvedValueOnce(okResponse(deployed));
      const client = createClient();
      const result = await client.deployAction('a1', 'greet', 'console.log("hi")', 'nodejs');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/actions/greet');
      expect(fetchOpts().method).toBe('PUT');
      expect(JSON.parse(fetchOpts().body as string)).toEqual({
        code: 'console.log("hi")',
        language: 'nodejs',
      });
      expect(result).toEqual(deployed);
    });

    test('encodes appId and slug in URL', async () => {
      mockFetch.mockResolvedValueOnce(
        okResponse({
          action: {
            id: '',
            slug: '',
            language: '',
            deployed: false,
            contentHash: null,
            createdAt: '',
            updatedAt: '',
          },
          lambdaReady: false,
        }),
      );
      const client = createClient();
      await client.deployAction('a/1', 's/lug', 'code', 'python');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a%2F1/actions/s%2Flug');
    });
  });

  // ──── listActions ────

  describe('listActions', () => {
    test('sends GET to /v1/apps/:appId/actions', async () => {
      const actions = [
        {
          id: 'act1',
          slug: 'greet',
          language: 'nodejs',
          deployed: true,
          contentHash: null,
          createdAt: '',
          updatedAt: '',
        },
      ];
      mockFetch.mockResolvedValueOnce(okResponse(actions));
      const client = createClient();
      const result = await client.listActions('a1');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/actions');
      expect(result).toEqual(actions);
    });
  });

  // ──── listActionsWithScript ────

  describe('listActionsWithScript', () => {
    test('sends GET to /v1/apps/:appId/actions?include=script', async () => {
      const actions = [
        {
          id: 'act1',
          slug: 'greet',
          language: 'nodejs',
          deployed: true,
          contentHash: null,
          script: 'code',
          createdAt: '',
          updatedAt: '',
        },
      ];
      mockFetch.mockResolvedValueOnce(okResponse(actions));
      const client = createClient();
      const result = await client.listActionsWithScript('a1');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/actions?include=script');
      expect(result).toEqual(actions);
    });
  });

  // ──── deleteAction ────

  describe('deleteAction', () => {
    test('sends DELETE to /v1/apps/:appId/actions/:slug', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ deleted: 'greet' }));
      const client = createClient();
      const result = await client.deleteAction('a1', 'greet');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/actions/greet');
      expect(fetchOpts().method).toBe('DELETE');
      expect(result).toEqual({ deleted: 'greet' });
    });
  });

  // ──── testCode (custom fetch handling) ────

  describe('testCode', () => {
    test('sends POST to /v1/apps/:appId/test with code, language, params', async () => {
      const testResult = { ok: true, data: { result: 42, durationMs: 100, printOutput: '' } };
      mockFetch.mockResolvedValueOnce(rawResponse(testResult));
      const client = createClient();
      const result = await client.testCode('a1', 'console.log(1)', 'nodejs', { x: 1 });

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/test');
      expect(fetchOpts().method).toBe('POST');
      expect(JSON.parse(fetchOpts().body as string)).toEqual({
        code: 'console.log(1)',
        language: 'nodejs',
        params: { x: 1 },
      });
      expect(result).toEqual(testResult);
    });

    test('returns raw TestResult on success (full envelope, not unwrapped)', async () => {
      const testResult = {
        ok: true,
        data: { result: { greeting: 'hi' }, durationMs: 50, printOutput: 'debug' },
      };
      mockFetch.mockResolvedValueOnce(rawResponse(testResult));
      const client = createClient();
      const result = await client.testCode('a1', 'code', 'nodejs', {});

      expect(result).toEqual(testResult);
      expect(result).toHaveProperty('ok', true);
      expect(result).toHaveProperty('data');
    });

    test('sends the action slug in the body', async () => {
      mockFetch.mockResolvedValueOnce(
        rawResponse({ ok: true, data: { result: null, durationMs: 0, printOutput: '' } }),
      );
      const client = createClient();
      await client.testCode('a1', 'code', 'nodejs', { x: 1 }, 'greet');

      expect(JSON.parse(fetchOpts().body as string)).toEqual({
        code: 'code',
        language: 'nodejs',
        params: { x: 1 },
        action: 'greet',
      });
    });

    test('a 422 from the test endpoint is a TestResult', async () => {
      const testError = {
        ok: false,
        error: { type: 'RuntimeError', message: 'boom', durationMs: 10 },
      };
      mockFetch.mockResolvedValueOnce(rawResponse(testError, false, 422));
      const client = createClient();
      const result = await client.testCode('a1', 'code', 'nodejs', {});

      expect(result).toEqual(testError);
      expect(result).toHaveProperty('ok', false);
    });

    test('throws a CanupError on HTTP error with httpStatus and code', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
        json: () => Promise.resolve({ error: { code: 'AuthError', message: 'Invalid token' } }),
      });
      const client = createClient();

      const err = await client.testCode('a1', 'code', 'nodejs', {}).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(CanupError);
      expect((err as CanupError).message).toBe('Invalid token');
      expect((err as CanupError).httpStatus).toBe(401);
      expect((err as CanupError).code).toBe('AuthError');
    });

    test('carries Retry-After on a 429', async () => {
      mockFetch.mockResolvedValueOnce(rateLimitedResponse('7'));
      const client = createClient();

      const err = await client.testCode('a1', 'code', 'nodejs', {}).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(RateLimitedError);
      expect((err as RateLimitedError).retryAfterSeconds).toBe(7);
    });

    test('keeps a 429 that is not a rate limit as a plain CanupError', async () => {
      mockFetch.mockResolvedValueOnce({
        ...errorResponse('APP_MONTHLY_CAP_EXCEEDED', 'Monthly cap reached', 429),
        headers: new Headers({ 'Retry-After': '7' }),
      });
      const client = createClient();

      const err = await client.testCode('a1', 'code', 'nodejs', {}).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(CanupError);
      expect(err).not.toBeInstanceOf(RateLimitedError);
      expect((err as CanupError).code).toBe('APP_MONTHLY_CAP_EXCEEDED');
    });

    test('a non-JSON 502 throws TRANSPORT_ERROR with the unreadable-response text, not Bad Gateway', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 502,
        statusText: 'Bad Gateway',
        json: () => Promise.reject(new SyntaxError('Unexpected token')),
      });
      const client = createClient();

      const err = await client.testCode('a1', 'code', 'nodejs', {}).catch((e: unknown) => e);

      expect(err).toBeInstanceOf(CanupError);
      expect((err as CanupError).message).toBe(
        'The server returned an unreadable response (HTTP 502).',
      );
      expect((err as CanupError).httpStatus).toBe(502);
      expect((err as CanupError).code).toBe('TRANSPORT_ERROR');
    });

    test('sends Authorization header when token is set', async () => {
      mockFetch.mockResolvedValueOnce(
        rawResponse({ ok: true, data: { result: null, durationMs: 0, printOutput: '' } }),
      );
      const client = createClient();
      await client.testCode('a1', 'code', 'nodejs', {});

      expect(fetchOpts().headers.Authorization).toBe('Bearer test-token');
    });

    test('omits Authorization header when no token', async () => {
      mockFetch.mockResolvedValueOnce(
        rawResponse({ ok: true, data: { result: null, durationMs: 0, printOutput: '' } }),
      );
      const client = new CanupClient({ apiUrl: 'https://test.api' });
      await client.testCode('a1', 'code', 'nodejs', {});

      expect(fetchOpts().headers).not.toHaveProperty('Authorization');
    });

    test('encodes appId in URL', async () => {
      mockFetch.mockResolvedValueOnce(
        rawResponse({ ok: true, data: { result: null, durationMs: 0, printOutput: '' } }),
      );
      const client = createClient();
      await client.testCode('a/1', 'code', 'nodejs', {});

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a%2F1/test');
    });
  });

  // ──── listInvocations ────

  describe('listInvocations', () => {
    test('sends GET to /v1/apps/:appId/invocations', async () => {
      const response = { items: [], nextCursor: null };
      mockFetch.mockResolvedValueOnce(okResponse(response));
      const client = createClient();
      await client.listInvocations('a1');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/invocations');
    });

    test('includes action param when slug is provided', async () => {
      const response = { items: [], nextCursor: null };
      mockFetch.mockResolvedValueOnce(okResponse(response));
      const client = createClient();
      await client.listInvocations('a1', 'greet');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/invocations?action=greet');
    });

    test('appends limit and cursor as query params', async () => {
      const response = { items: [], nextCursor: null };
      mockFetch.mockResolvedValueOnce(okResponse(response));
      const client = createClient();
      await client.listInvocations('a1', undefined, { limit: 10, cursor: 'abc123' });

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/invocations?limit=10&cursor=abc123');
    });

    test('appends search as query param when provided', async () => {
      const response = { items: [], nextCursor: null };
      mockFetch.mockResolvedValueOnce(okResponse(response));
      const client = createClient();
      await client.listInvocations('a1', undefined, { search: 'timeout error' });

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/invocations?search=timeout+error');
    });

    test('returns paginated log entries', async () => {
      const response = {
        items: [
          {
            id: 'h1',
            actionSlug: 'greet',
            status: 'success',
            durationMs: 100,
            errorType: null,
            createdAt: '2026-01-01T00:00:00Z',
            source: 'canva',
            canvaUserId: 'user-1',
            canvaBrandId: 'brand-1',
          },
        ],
        nextCursor: 'next-page',
      };
      mockFetch.mockResolvedValueOnce(okResponse(response));
      const client = createClient();
      const result = await client.listInvocations('a1');

      expect(result).toEqual(response);
    });
  });

  // ──── getInvocationDetail ────

  describe('getInvocationDetail', () => {
    test('sends GET to /v1/apps/:appId/invocations/:id', async () => {
      const detail = {
        id: 'h1',
        actionSlug: 'greet',
        status: 'success',
        durationMs: 50,
        errorType: null,
        createdAt: '2026-01-01T00:00:00Z',
        source: 'canva',
        canvaUserId: 'user-1',
        canvaBrandId: 'brand-1',
        detail: null,
      };
      mockFetch.mockResolvedValueOnce(okResponse(detail));
      const client = createClient();
      const result = await client.getInvocationDetail('a1', 'h1');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/invocations/h1');
      expect(result).toEqual(detail);
    });
  });

  // ──── setSecret ────

  describe('setSecret', () => {
    test('sends PUT to /v1/apps/:appId/secrets/:name with value', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ name: 'API_KEY', created: true, synced: true }));
      const client = createClient();
      const result = await client.setSecret('a1', 'API_KEY', 'secret-value');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/secrets/API_KEY');
      expect(fetchOpts().method).toBe('PUT');
      expect(JSON.parse(fetchOpts().body as string)).toEqual({ value: 'secret-value' });
      expect(result).toEqual({ name: 'API_KEY', created: true, synced: true });
    });
  });

  // ──── listSecrets ────

  describe('listSecrets', () => {
    test('sends GET to /v1/apps/:appId/secrets', async () => {
      const secrets = [{ name: 'API_KEY', maskedValue: '****', updatedAt: '' }];
      mockFetch.mockResolvedValueOnce(okResponse(secrets));
      const client = createClient();
      const result = await client.listSecrets('a1');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/secrets');
      expect(result).toEqual(secrets);
    });
  });

  // ──── deleteSecret ────

  describe('deleteSecret', () => {
    test('sends DELETE to /v1/apps/:appId/secrets/:name', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ deleted: 'API_KEY', synced: true }));
      const client = createClient();
      const result = await client.deleteSecret('a1', 'API_KEY');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/secrets/API_KEY');
      expect(fetchOpts().method).toBe('DELETE');
      expect(result).toEqual({ deleted: 'API_KEY', synced: true });
    });
  });

  // ──── addDeps ────

  describe('addDeps', () => {
    test('sends POST to /v1/apps/:appId/deps/:language with packages', async () => {
      const depsResult = {
        cached: false,
        buildId: 'b1',
        status: 'building',
        packages: [],
        layerSize: null,
      };
      mockFetch.mockResolvedValueOnce(okResponse(depsResult));
      const client = createClient();
      const result = await client.addDeps('a1', 'nodejs', [{ name: 'express', version: '4.18.2' }]);

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/deps/nodejs');
      expect(fetchOpts().method).toBe('POST');
      expect(JSON.parse(fetchOpts().body as string)).toEqual({
        packages: [{ name: 'express', version: '4.18.2' }],
      });
      expect(result).toEqual(depsResult);
    });
  });

  // ──── listDeps ────

  describe('listDeps', () => {
    test('sends GET to /v1/apps/:appId/deps/:language', async () => {
      const depsResult = { packages: [], layerSize: null, layerArn: null };
      mockFetch.mockResolvedValueOnce(okResponse(depsResult));
      const client = createClient();
      const result = await client.listDeps('a1', 'nodejs');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/deps/nodejs');
      expect(result).toEqual(depsResult);
    });
  });

  // ──── removeDep ────

  describe('removeDep', () => {
    test('sends DELETE to /v1/apps/:appId/deps/:language/:packageName', async () => {
      mockFetch.mockResolvedValueOnce(
        okResponse({ deleted: 'express', buildId: 'b2', status: 'building' }),
      );
      const client = createClient();
      const result = await client.removeDep('a1', 'nodejs', 'express');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/deps/nodejs/express');
      expect(fetchOpts().method).toBe('DELETE');
      expect(result).toEqual({ deleted: 'express', buildId: 'b2', status: 'building' });
    });
  });

  // ──── clearDeps ────

  describe('clearDeps', () => {
    test('sends DELETE to /v1/apps/:appId/deps/:language', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ cleared: true }));
      const client = createClient();
      const result = await client.clearDeps('a1', 'python');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/deps/python');
      expect(fetchOpts().method).toBe('DELETE');
      expect(result).toEqual({ cleared: true });
    });
  });

  // ──── getBuildStatus ────

  describe('getBuildStatus', () => {
    test('sends GET to /v1/apps/:appId/deps/:language/builds/:buildId', async () => {
      const status = {
        id: 'b1',
        status: 'success',
        layerVersionArn: 'arn:aws:...',
        sizeBytes: 1024,
        errorMessage: null,
        createdAt: '',
        updatedAt: '',
      };
      mockFetch.mockResolvedValueOnce(okResponse(status));
      const client = createClient();
      const result = await client.getBuildStatus('a1', 'nodejs', 'b1');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/deps/nodejs/builds/b1');
      expect(result).toEqual(status);
    });
  });

  // ──── connectStripe ────

  describe('connectStripe', () => {
    test('sends PUT to /v1/apps/:appId/stripe/api-key with apiKey', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ connected: true }));
      const client = createClient();
      const result = await client.connectStripe('a1', 'sk_test_xxx');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/stripe/api-key');
      expect(fetchOpts().method).toBe('PUT');
      expect(JSON.parse(fetchOpts().body as string)).toEqual({ apiKey: 'sk_test_xxx' });
      expect(result).toEqual({ connected: true });
    });
  });

  // ──── stripeStatus ────

  describe('stripeStatus', () => {
    test('sends GET to /v1/apps/:appId/stripe', async () => {
      const status = {
        state: 'healthy',
        maskedKey: 'sk_test_****xxx',
        lastCheckedAt: '2026-06-01T00:00:00.000Z',
      };
      mockFetch.mockResolvedValueOnce(okResponse(status));
      const client = createClient();
      const result = await client.stripeStatus('a1');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/stripe');
      expect(result).toEqual(status);
    });
  });

  // ──── disconnectStripe ────

  describe('disconnectStripe', () => {
    test('sends DELETE to /v1/apps/:appId/stripe', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ disconnected: true, subscriptionsCanceled: 0 }));
      const client = createClient();
      const result = await client.disconnectStripe('a1');

      expect(fetchUrl()).toBe('https://test.api/v1/apps/a1/stripe');
      expect(fetchOpts().method).toBe('DELETE');
      expect(result).toEqual({ disconnected: true, subscriptionsCanceled: 0 });
    });

    test('asks to cancel renewing subscriptions at period end when told to', async () => {
      mockFetch.mockResolvedValueOnce(okResponse({ disconnected: true, subscriptionsCanceled: 2 }));
      const client = createClient();
      const result = await client.disconnectStripe('a1', { cancelSubscriptionsAtPeriodEnd: true });

      expect(fetchUrl()).toBe(
        'https://test.api/v1/apps/a1/stripe?cancelSubscriptionsAtPeriodEnd=true',
      );
      expect(fetchOpts().method).toBe('DELETE');
      expect(result).toEqual({ disconnected: true, subscriptionsCanceled: 2 });
    });
  });
});
