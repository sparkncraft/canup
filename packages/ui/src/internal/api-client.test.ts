import {
  describe,
  test as baseTest,
  expect,
  vi,
  beforeAll,
  afterAll,
  afterEach,
  onTestFinished,
} from 'vitest';
import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { CanupError } from '@canup/contracts';

function createMockJwt(exp: number): string {
  const header = btoa(JSON.stringify({ alg: 'RS256' }));
  const payload = btoa(JSON.stringify({ exp, aud: 'test-app', userId: 'u1', brandId: 'b1' }));
  return `${header}.${payload}.signature`;
}

const TEST_TOKEN = createMockJwt(Math.floor(Date.now() / 1000) + 3600);
const BASE_URL = 'http://test-canup.local';

const { mockGetJwt, mockDropJwt } = vi.hoisted(() => ({
  mockGetJwt: vi.fn(),
  mockDropJwt: vi.fn(),
}));
vi.mock('../internal/jwt-cache.js', () => ({
  getJwt: mockGetJwt,
  dropJwt: mockDropJwt,
}));
const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const test = baseTest.extend<{ _setup: void }>({
  _setup: [
    async ({}, use) => {
      mockGetJwt.mockResolvedValue(TEST_TOKEN);
      vi.stubGlobal('__canup_url', BASE_URL);
      await use();
    },
    { auto: true },
  ],
});

describe('api-client', () => {
  const getModule = async () => import('../internal/api-client.js');

  describe('runAction', () => {
    test('sends POST with params and Authorization header', async () => {
      let capturedHeaders: Headers | null = null;
      let capturedBody: unknown = null;

      server.use(
        http.post(`${BASE_URL}/run/my-action`, async ({ request }) => {
          capturedHeaders = request.headers;
          capturedBody = await request.json();
          return HttpResponse.json({ ok: true, data: { result: 'done', durationMs: 42 } });
        }),
      );

      const { runAction } = await getModule();
      await runAction('my-action', { prompt: 'hello' });

      expect(capturedHeaders!.get('Authorization')).toBe(`Bearer ${TEST_TOKEN}`);
      expect(capturedHeaders!.get('Content-Type')).toBe('application/json');
      expect(capturedBody).toEqual({ params: { prompt: 'hello' } });
    });

    test('sends { params: {} } when no params provided', async () => {
      let capturedBody: unknown = null;

      server.use(
        http.post(`${BASE_URL}/run/my-action`, async ({ request }) => {
          capturedBody = await request.json();
          return HttpResponse.json({
            ok: true,
            data: {
              credits: {
                quota: 100,
                used: 5,
                remaining: 95,
                resetAt: null,
                interval: 'monthly',
              },
              result: 'ok',
            },
          });
        }),
      );

      const { runAction } = await getModule();
      await runAction('my-action');

      expect(capturedBody).toEqual({ params: {} });
    });

    test('returns RunResult { credits, result } on success', async () => {
      const credits = {
        quota: 100,
        used: 5,
        remaining: 95,
        resetAt: null,
        interval: 'monthly',
      };
      server.use(
        http.post(`${BASE_URL}/run/my-action`, () =>
          HttpResponse.json({
            ok: true,
            data: { credits, result: { imageUrl: 'https://example.com/img.png' } },
          }),
        ),
      );

      const { runAction } = await getModule();
      const result = await runAction('my-action');

      expect(result).toEqual({
        credits,
        result: { imageUrl: 'https://example.com/img.png' },
      });
    });

    test('throws CanupError with code + message from a CREDITS_EXHAUSTED error envelope', async () => {
      server.use(
        http.post(`${BASE_URL}/run/my-action`, () =>
          HttpResponse.json(
            { ok: false, error: { code: 'CREDITS_EXHAUSTED', message: 'Credits exhausted' } },
            { status: 403 },
          ),
        ),
      );

      const { runAction } = await getModule();

      try {
        await runAction('my-action');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(CanupError);
        expect((err as CanupError).code).toBe('CREDITS_EXHAUSTED');
        expect((err as CanupError).message).toBe('Credits exhausted');
      }
    });

    test('throws CanupError with code ACTION_NOT_FOUND on 404', async () => {
      server.use(
        http.post(`${BASE_URL}/run/missing`, () =>
          HttpResponse.json(
            { ok: false, error: { code: 'ACTION_NOT_FOUND', message: 'Action not found' } },
            { status: 404 },
          ),
        ),
      );

      const { runAction } = await getModule();

      try {
        await runAction('missing');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(CanupError);
        expect((err as CanupError).code).toBe('ACTION_NOT_FOUND');
      }
    });
  });

  describe('fetchCredits', () => {
    test('sends GET with Authorization header', async () => {
      let capturedHeaders: Headers | null = null;

      server.use(
        http.get(`${BASE_URL}/run/my-action/credits`, ({ request }) => {
          capturedHeaders = request.headers;
          return HttpResponse.json({
            ok: true,
            data: {
              quota: 100,
              used: 5,
              remaining: 95,
              resetAt: null,
              interval: 'monthly',
            },
          });
        }),
      );

      const { fetchCredits } = await getModule();
      await fetchCredits('my-action');

      expect(capturedHeaders!.get('Authorization')).toBe(`Bearer ${TEST_TOKEN}`);
    });

    test('returns CreditBalance on success', async () => {
      server.use(
        http.get(`${BASE_URL}/run/my-action/credits`, () =>
          HttpResponse.json({
            ok: true,
            data: {
              quota: 100,
              used: 5,
              remaining: 95,
              resetAt: '2026-04-01T00:00:00Z',
              interval: 'monthly',
            },
          }),
        ),
      );

      const { fetchCredits } = await getModule();
      const result = await fetchCredits('my-action');

      expect(result).toEqual({
        quota: 100,
        used: 5,
        remaining: 95,
        resetAt: '2026-04-01T00:00:00Z',
        interval: 'monthly',
      });
    });

    test('throws CanupError on error', async () => {
      server.use(
        http.get(`${BASE_URL}/run/my-action/credits`, () =>
          HttpResponse.json(
            { ok: false, error: { code: 'HTTP_ERROR', message: 'Unauthorized' } },
            { status: 401 },
          ),
        ),
      );

      const { fetchCredits } = await getModule();

      try {
        await fetchCredits('my-action');
        expect.fail('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(CanupError);
        expect((err as CanupError).code).toBe('HTTP_ERROR');
      }
    });
  });

  describe('fetchCustomer', () => {
    const sampleCustomer = {
      appName: 'Acme',
      subscriptionStatus: 'active' as const,
      planName: 'Pro',
      cancelAt: null,
      trialEnd: null,
      graceEndsAt: null,
      billingOwner: 'you' as const,
      billingEmail: 'subscriber@example.com',
      billingAvailable: true,
      portalLoginUrl: 'https://billing.example.com/login',
    };

    test('sends GET /customer with Authorization header and returns the Customer', async () => {
      let capturedHeaders: Headers | null = null;

      server.use(
        http.get(`${BASE_URL}/customer`, ({ request }) => {
          capturedHeaders = request.headers;
          return HttpResponse.json({ ok: true, data: sampleCustomer });
        }),
      );

      const { fetchCustomer } = await getModule();
      const result = await fetchCustomer();

      expect(capturedHeaders!.get('Authorization')).toBe(`Bearer ${TEST_TOKEN}`);
      expect(result).toEqual(sampleCustomer);
    });

    test('throws CanupError on error', async () => {
      server.use(
        http.get(`${BASE_URL}/customer`, () =>
          HttpResponse.json(
            { ok: false, error: { code: 'HTTP_ERROR', message: 'Unauthorized' } },
            { status: 401 },
          ),
        ),
      );

      const { fetchCustomer } = await getModule();

      await expect(fetchCustomer()).rejects.toBeInstanceOf(CanupError);
    });
  });

  describe('fetchSubscribeLink', () => {
    test('POSTs with Authorization header and returns { url }', async () => {
      let capturedMethod: string | null = null;
      let capturedHeaders: Headers | null = null;

      server.use(
        http.post(`${BASE_URL}/subscribe/link`, ({ request }) => {
          capturedMethod = request.method;
          capturedHeaders = request.headers;
          return HttpResponse.json({ ok: true, data: { url: `${BASE_URL}/subscribe/abc123` } });
        }),
      );

      const { fetchSubscribeLink } = await getModule();
      const result = await fetchSubscribeLink();

      expect(capturedMethod).toBe('POST');
      expect(capturedHeaders!.get('Authorization')).toBe(`Bearer ${TEST_TOKEN}`);
      expect(result).toEqual({ url: `${BASE_URL}/subscribe/abc123` });
    });

    test('throws CanupError on error', async () => {
      server.use(
        http.post(`${BASE_URL}/subscribe/link`, () =>
          HttpResponse.json(
            { ok: false, error: { code: 'HTTP_ERROR', message: 'Unauthorized' } },
            { status: 401 },
          ),
        ),
      );

      const { fetchSubscribeLink } = await getModule();

      await expect(fetchSubscribeLink()).rejects.toBeInstanceOf(CanupError);
    });
  });

  describe('build mode header', () => {
    test.for(['production', 'development'] as const)(
      'tells CanUp the app is a %s build',
      async (nodeEnv) => {
        vi.stubEnv('NODE_ENV', nodeEnv);
        let capturedHeaders: Headers | null = null;
        server.use(
          http.get(`${BASE_URL}/run/my-action/credits`, ({ request }) => {
            capturedHeaders = request.headers;
            return HttpResponse.json({ ok: true, data: null });
          }),
        );

        const { fetchCredits } = await getModule();
        await fetchCredits('my-action');

        expect(capturedHeaders!.get('X-CanUp-Build')).toBe(nodeEnv);
      },
    );

    test('is left out when the build mode is unknown', async () => {
      vi.stubEnv('NODE_ENV', undefined);
      let capturedHeaders: Headers | null = null;
      server.use(
        http.post(`${BASE_URL}/subscribe/link`, ({ request }) => {
          capturedHeaders = request.headers;
          return HttpResponse.json({ ok: true, data: { url: `${BASE_URL}/subscribe/abc123` } });
        }),
      );

      const { fetchSubscribeLink } = await getModule();
      await fetchSubscribeLink();

      expect(capturedHeaders!.has('X-CanUp-Build')).toBe(false);
      expect(capturedHeaders!.get('Authorization')).toBe(`Bearer ${TEST_TOKEN}`);
    });
  });

  describe('a refused token', () => {
    // Canva's token can be refused before the expiry it states: the SDK drops
    // it and asks Canva for a fresh one, once.
    test('a 401 drops the cached token and retries once with a fresh one', async () => {
      const FRESH_TOKEN = createMockJwt(Math.floor(Date.now() / 1000) + 7200);
      mockGetJwt.mockResolvedValueOnce(TEST_TOKEN).mockResolvedValueOnce(FRESH_TOKEN);
      const seen: (string | null)[] = [];
      server.use(
        http.get(`${BASE_URL}/run/my-action/credits`, ({ request }) => {
          seen.push(request.headers.get('Authorization'));
          return seen.length === 1
            ? HttpResponse.json(
                { ok: false, error: { code: 'INVALID_JWT', message: 'Token rejected' } },
                { status: 401 },
              )
            : HttpResponse.json({ ok: true, data: { used: 0 } });
        }),
      );

      const { fetchCredits } = await getModule();

      await expect(fetchCredits('my-action')).resolves.toEqual({ used: 0 });
      expect(seen).toEqual([`Bearer ${TEST_TOKEN}`, `Bearer ${FRESH_TOKEN}`]);
      expect(mockDropJwt).toHaveBeenCalledTimes(1);
    });

    test('a second 401 is the answer', async () => {
      let requests = 0;
      server.use(
        http.get(`${BASE_URL}/run/my-action/credits`, () => {
          requests += 1;
          return HttpResponse.json(
            { ok: false, error: { code: 'INVALID_JWT', message: 'Token rejected' } },
            { status: 401 },
          );
        }),
      );

      const { fetchCredits } = await getModule();

      await expect(fetchCredits('my-action')).rejects.toMatchObject({
        code: 'INVALID_JWT',
        httpStatus: 401,
      });
      expect(requests).toBe(2);
    });
  });

  // A proxy or gateway in front of CanUp answers in its own format: the error
  // keeps the HTTP status, so it doesn't read as a lost connection.
  test.for([
    [
      'JSON without the CanUp envelope',
      () => HttpResponse.json({ message: 'bad gateway' }, { status: 502 }),
    ],
    ['an HTML page', () => new HttpResponse('<h1>Bad gateway</h1>', { status: 502 })],
  ] as const)('a 502 with %s keeps its status', async ([, respond]) => {
    server.use(http.post(`${BASE_URL}/run/my-action`, respond));

    const { runAction } = await getModule();

    await expect(runAction('my-action')).rejects.toMatchObject({
      code: 'TRANSPORT_ERROR',
      httpStatus: 502,
    });
  });

  describe('a request that never answers', () => {
    test.for([
      ['fetchCustomer', 'get', '/customer'],
      ['fetchSubscribeLink', 'post', '/subscribe/link'],
      ['runAction', 'post', '/run/my-action'],
    ] as const)('%s gives up after its time limit', async ([fn, method, path]) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      server.use(http[method](`${BASE_URL}${path}`, () => delay('infinite')));
      const mod = await getModule();
      const limit = fn === 'runAction' ? mod.RUN_TIMEOUT_MS : mod.REQUEST_TIMEOUT_MS;

      let settled = false;
      const outcome = (fn === 'runAction' ? mod.runAction('my-action') : mod[fn]()).then(
        () => {
          settled = true;
          return null;
        },
        (err: unknown) => {
          settled = true;
          return err;
        },
      );
      await vi.advanceTimersByTimeAsync(limit - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      expect(await outcome).toMatchObject({ code: 'TRANSPORT_ERROR' });
    });
  });

  // A server or proxy can send the headers and then stall mid-body: the time
  // limit covers reading the answer, not only its arrival.
  describe('an answer that stalls after its headers', () => {
    test.for([
      ['fetchCredits', 'get', '/run/my-action/credits'],
      ['fetchCustomer', 'get', '/customer'],
      ['fetchSubscribeLink', 'post', '/subscribe/link'],
      ['runAction', 'post', '/run/my-action'],
    ] as const)('%s gives up after its time limit', async ([fn, method, path]) => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      onTestFinished(() => {
        vi.useRealTimers();
      });
      server.use(
        http[method](
          `${BASE_URL}${path}`,
          () =>
            new HttpResponse(
              new ReadableStream({
                start(controller) {
                  controller.enqueue(new TextEncoder().encode('{"ok":true,"data":'));
                },
              }),
              { status: 200, headers: { 'Content-Type': 'application/json' } },
            ),
        ),
      );
      const mod = await getModule();
      const limit = fn === 'runAction' ? mod.RUN_TIMEOUT_MS : mod.REQUEST_TIMEOUT_MS;

      let settled = false;
      const call =
        fn === 'runAction'
          ? mod.runAction('my-action')
          : fn === 'fetchCredits'
            ? mod.fetchCredits('my-action')
            : mod[fn]();
      const outcome = call.then(
        () => {
          settled = true;
          return null;
        },
        (err: unknown) => {
          settled = true;
          return err;
        },
      );
      await vi.advanceTimersByTimeAsync(limit - 1);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1);

      expect(await outcome).toMatchObject({
        code: 'TRANSPORT_ERROR',
        message: `No answer from CanUp within ${limit / 1000} seconds.`,
      });
    });
  });

  describe('base URL', () => {
    test('defaults to https://canup.link when __canup_url is not set', async () => {
      vi.stubGlobal('__canup_url', undefined);

      server.use(
        http.post('https://canup.link/run/my-action', () =>
          HttpResponse.json({ ok: true, data: { result: 'default', durationMs: 1 } }),
        ),
      );

      vi.resetModules();
      const { runAction } = await import('../internal/api-client.js');
      const result = await runAction('my-action');

      expect(result).toEqual({ result: 'default', durationMs: 1 });
    });

    test('uses globalThis.__canup_url override when set', async () => {
      vi.stubGlobal('__canup_url', 'http://custom-url.local');

      server.use(
        http.post(`http://custom-url.local/run/my-action`, () =>
          HttpResponse.json({ ok: true, data: { result: 'ok', durationMs: 1 } }),
        ),
      );

      const { runAction } = await getModule();
      const result = await runAction('my-action');

      expect(result).toEqual({ result: 'ok', durationMs: 1 });
    });
  });
});
