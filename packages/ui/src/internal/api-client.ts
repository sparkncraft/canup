import { dropJwt, getJwt } from './jwt-cache.js';
import { BUILD_MODE_HEADER, canvaBuildMode } from './build-mode.js';
import {
  CanupError,
  isCanupError,
  toCanupError,
  unwrapResponse,
  DEFAULT_CANUP_URL,
} from '@canup/contracts';
import type { CreditBalance, Customer, RunResult, SubscribeLinkResult } from '@canup/contracts';

declare global {
  var __canup_url: string | undefined;
}

/** API origin; overridable at runtime via `globalThis.__canup_url` (used in tests). */
export const getBaseUrl = (): string => globalThis.__canup_url ?? DEFAULT_CANUP_URL;

/** How long a request may take before the SDK gives up on it, so a hung connection never leaves a button doing nothing. */
export const REQUEST_TIMEOUT_MS = 15_000;
/**
 * A run's limit: CanUp ends an action's code after 35 seconds and answers with
 * `TIMEOUT_ERROR`, so this only ends a connection that hangs past that.
 */
export const RUN_TIMEOUT_MS = 45_000;

async function send(path: string, options: RequestInit | undefined, signal: AbortSignal) {
  const jwt = await getJwt();
  const buildMode = canvaBuildMode();
  return fetch(`${getBaseUrl()}${path}`, {
    ...options,
    signal,
    headers: {
      ...options?.headers,
      Authorization: `Bearer ${jwt}`,
      // Tells CanUp whether a production or a development build sent the request.
      ...(buildMode ? { [BUILD_MODE_HEADER]: buildMode } : {}),
    },
  });
}

/** Send the request and read its answer, once more after a refused token. */
async function exchange<T>(
  path: string,
  options: RequestInit | undefined,
  signal: AbortSignal,
): Promise<T> {
  let res = await send(path, options, signal);
  // Canva's token can be refused before the expiry it states: ask Canva for a
  // fresh one, once. A refused request did nothing on the server.
  if (res.status === 401) {
    dropJwt();
    res = await send(path, options, signal);
  }
  try {
    return await unwrapResponse<T>(res);
  } catch (err) {
    if (isCanupError(err)) throw err;
    // A proxy or gateway answered in its own format: keep its status, so the
    // error doesn't read as a lost connection.
    throw new CanupError(
      'TRANSPORT_ERROR',
      `The server returned an unexpected response (HTTP ${res.status}).`,
      res.status,
    );
  }
}

/**
 * One call to CanUp, within `timeoutMs` from the start to the last byte of the
 * answer: a server that sends its headers and then stalls is given up on too.
 */
async function request<T>(
  path: string,
  options?: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const abort = new AbortController();
  const givenUp = new Promise<never>((_, reject) => {
    abort.signal.addEventListener(
      'abort',
      () => {
        reject(abort.signal.reason as Error);
      },
      { once: true },
    );
  });
  const timer = setTimeout(() => {
    abort.abort(new Error(`No answer from CanUp within ${timeoutMs / 1000} seconds.`));
  }, timeoutMs);
  try {
    return await Promise.race([exchange<T>(path, options, abort.signal), givenUp]);
  } catch (err) {
    throw toCanupError(abort.signal.aborted ? abort.signal.reason : err);
  } finally {
    clearTimeout(timer);
  }
}

export const fetchCredits = (action: string) => request<CreditBalance>(`/run/${action}/credits`);

/**
 * The current end-user's per-brand customer resource (app-name attribution,
 * subscription status, trial/cancel schedule, the `billingAvailable` CTA flag).
 * Action-independent — one fetch serves every component on the page.
 */
export const fetchCustomer = () => request<Customer>(`/customer`);

/**
 * Mint a fresh subscribe link for the current end-user. Called at click time
 * (not on render) so the short-lived token it embeds is always fresh — there's
 * no URL cached in the component to go stale.
 */
export const fetchSubscribeLink = () =>
  request<SubscribeLinkResult>(`/subscribe/link`, { method: 'POST' });

export const runAction = (action: string, params?: Record<string, unknown>) =>
  request<RunResult>(
    `/run/${action}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ params: params ?? {} }),
    },
    RUN_TIMEOUT_MS,
  );
