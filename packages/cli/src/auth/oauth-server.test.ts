import { Server } from 'node:net';
import { describe, expect, vi } from 'vitest';
import { test as baseTest } from 'vitest';
import {
  LoginRefusedBySystemError,
  LoginCancelledError,
  startCallbackServer,
  type CallbackServerResult,
} from './oauth-server.js';

const STATE = 'nonce123';
const NOT_FOR_THIS_LOGIN = 'not for the login in progress';
const ONE_MINUTE_MS = 60 * 1000;
const NINE_MINUTES_MS = 9 * ONE_MINUTE_MS;

async function sendCallback(
  port: number,
  query: Record<string, string>,
): Promise<{ status: number; html: string }> {
  const res = await fetch(`http://127.0.0.1:${port}/callback?${new URLSearchParams(query)}`);
  return { status: res.status, html: await res.text() };
}

const test = baseTest
  .extend('server', async ({}, { onCleanup }) => {
    const ref: { current: CallbackServerResult | null } = { current: null };
    onCleanup(async () => {
      if (ref.current) {
        await sendCallback(ref.current.port, { error: 'cleanup', state: STATE }).catch(() => {});
        await ref.current.callbackPromise.catch(() => {});
        ref.current.close();
      }
    });
    return ref;
  })
  .extend('timers', async ({}, { onCleanup }) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onCleanup(() => {
      vi.useRealTimers();
    });
  });

describe('OAuth Callback Server', () => {
  test('starts and listens on 127.0.0.1 with an assigned port', async ({ server }) => {
    server.current = await startCallbackServer(STATE);
    expect(server.current.port).toBeGreaterThan(0);
    expect(server.current.callbackPromise).toBeInstanceOf(Promise);
    expect(typeof server.current.close).toBe('function');
  });

  test('resolves with the code when the callback carries the expected state', async ({
    server,
  }) => {
    server.current = await startCallbackServer(STATE);

    const { status, html } = await sendCallback(server.current.port, {
      code: 'login_code',
      state: STATE,
    });

    expect(status).toBe(200);
    expect(html).toContain('You’re signed in');
    await expect(server.current.callbackPromise).resolves.toEqual({ code: 'login_code' });
  });

  test('the page is styled for light and dark, readable on a phone, and loads nothing else', async ({
    server,
  }) => {
    server.current = await startCallbackServer(STATE);

    const { html } = await sendCallback(server.current.port, { code: 'login_code', state: STATE });

    expect(html).toContain('<meta name="viewport"');
    expect(html).toContain('color-scheme: light dark');
    expect(html).toContain('@media (prefers-color-scheme: dark)');
    expect(html).toContain('<title>You’re signed in · CanUp</title>');
    expect(html).not.toMatch(/<link|<script|src=|url\(/);
  });

  test.for([
    ['a login', { code: 'login_code', state: STATE }, 'success'],
    ['a cancelled login', { error: 'access_denied', state: STATE }, 'neutral'],
    ['a failed login', { error: 'server_error', state: STATE }, 'error'],
  ] as const)(
    'the page for %s shows its outcome as an icon',
    async ([, params, tone], { server }) => {
      server.current = await startCallbackServer(STATE);

      const { html } = await sendCallback(server.current.port, params);

      expect(html).toContain(`<svg class="icon ${tone}"`);
    },
  );

  test('a callback without state is a bad request', async ({ server }) => {
    server.current = await startCallbackServer(STATE);

    const { status, html } = await sendCallback(server.current.port, { code: 'login_code' });

    expect(status).toBe(400);
    expect(html).toContain(NOT_FOR_THIS_LOGIN);
  });

  test('a code with the wrong state is ignored and the login keeps waiting', async ({ server }) => {
    server.current = await startCallbackServer(STATE);

    const ignored = await sendCallback(server.current.port, {
      code: 'other_code',
      state: 'other-login',
    });
    expect(ignored.status).toBe(400);
    expect(ignored.html).toContain(NOT_FOR_THIS_LOGIN);

    await sendCallback(server.current.port, { code: 'login_code', state: STATE });
    await expect(server.current.callbackPromise).resolves.toEqual({ code: 'login_code' });
  });

  test('a cancel with the wrong state is ignored and the login keeps waiting', async ({
    server,
  }) => {
    server.current = await startCallbackServer(STATE);

    const ignored = await sendCallback(server.current.port, {
      error: 'access_denied',
      state: 'other-login',
    });
    expect(ignored.status).toBe(400);
    expect(ignored.html).toContain(NOT_FOR_THIS_LOGIN);

    await sendCallback(server.current.port, { code: 'login_code', state: STATE });
    await expect(server.current.callbackPromise).resolves.toEqual({ code: 'login_code' });
  });

  test('a callback without code is a bad request and keeps waiting', async ({ server }) => {
    server.current = await startCallbackServer(STATE);

    const bad = await sendCallback(server.current.port, { state: STATE });
    expect(bad.status).toBe(400);

    await sendCallback(server.current.port, { code: 'login_code', state: STATE });
    await expect(server.current.callbackPromise).resolves.toEqual({ code: 'login_code' });
  });

  test('a callback carrying token= is a bad request', async ({ server }) => {
    server.current = await startCallbackServer(STATE);

    const { status } = await sendCallback(server.current.port, {
      token: 'cnup_userkey',
      keyId: 'apikey_xyz',
      state: STATE,
    });

    expect(status).toBe(400);
  });

  test('a cancelled login rejects with exactly "Login cancelled."', async ({ server }) => {
    server.current = await startCallbackServer(STATE);

    const { status, html } = await sendCallback(server.current.port, {
      error: 'access_denied',
      state: STATE,
    });

    expect(status).toBe(200);
    expect(html).toContain('Login cancelled');

    const err = await server.current.callbackPromise.catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LoginCancelledError);
    expect((err as Error).message).toBe('Login cancelled.');
  });

  test('rejects on any other error and shows it escaped', async ({ server }) => {
    server.current = await startCallbackServer(STATE);

    const { status, html } = await sendCallback(server.current.port, {
      error: '<b>server_error</b>',
      state: STATE,
    });

    expect(status).toBe(200);
    expect(html).toContain('Login failed');
    expect(html).toContain('&lt;b&gt;server_error&lt;/b&gt;');

    await expect(server.current.callbackPromise).rejects.toThrow(
      'OAuth error: <b>server_error</b>',
    );
  });

  test('a system that refuses to listen, as a sandbox does, is explained', async () => {
    vi.spyOn(Server.prototype, 'listen').mockImplementation(function (this: Server) {
      queueMicrotask(() => {
        this.emit('error', Object.assign(new Error('listen EPERM'), { code: 'EPERM' }));
      });
      return this;
    });

    await expect(startCallbackServer(STATE)).rejects.toThrow(LoginRefusedBySystemError);
  });

  test('returns 404 for non-callback paths', async ({ server }) => {
    server.current = await startCallbackServer(STATE);

    const res = await fetch(`http://127.0.0.1:${server.current.port}/other`);
    expect(res.status).toBe(404);
    await res.text();
  });

  test('still waiting after 9 minutes; times out at 10 with a message that says 10 minutes', async ({
    server,
    timers: _,
  }) => {
    server.current = await startCallbackServer(STATE);
    let settled = false;
    server.current.callbackPromise.then(
      () => (settled = true),
      () => (settled = true),
    );

    await vi.advanceTimersByTimeAsync(NINE_MINUTES_MS);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(ONE_MINUTE_MS);
    await expect(server.current.callbackPromise).rejects.toThrow(
      'Login timed out. No callback received within 10 minutes.',
    );
  });
});
