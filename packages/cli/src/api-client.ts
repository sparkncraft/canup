/**
 * HTTP client for the CanUp API.
 *
 * Uses native fetch (Node.js 18+). Wire shapes come from `@canup/contracts`, the
 * published contract every endpoint serializes — the client casts responses to
 * those types rather than re-declaring them. All app-scoped methods take an
 * appId and build app-scoped URLs. The API returns camelCase natively, so there
 * is no client-side key mapping.
 */

import type {
  Action,
  ApiKeyCreateResult,
  App,
  AppListItem,
  Build,
  CliTokenRequest,
  CliTokenResult,
  CursorPage,
  DeleteActionResult,
  DeployActionResult,
  DepsClearResult,
  ExecutionResult,
  InvocationDetail,
  InvocationSummary,
  PackageList,
  PackageRemoveResult,
  PackageSpec,
  PackagesAddResult,
  RegisterAppResult,
  RevokeApiKeyResult,
  SecretDeleteResult,
  SecretEntry,
  SecretSetResult,
  StripeConnectResult,
  StripeDisconnectResult,
  StripeStatusResult,
  TestResult,
  User,
} from '@canup/contracts';
import { CLI_USER_AGENT } from './version.js';
import {
  CanupError,
  isCanupError,
  unwrapResponse,
  DEFAULT_CANUP_URL,
  API_VERSION,
} from '@canup/contracts';
import { isRateLimitError, RateLimitedError } from './rate-limit.js';

const RETRY_AFTER_HEADER = 'Retry-After';

/** An icon is sent as the file itself; the API reads its format from the bytes. */
const ICON_CONTENT_TYPE = 'application/octet-stream';

/** `Retry-After` in its delta-seconds form; the HTTP-date form is not used by the API. */
const RETRY_AFTER_SECONDS_PATTERN = /^\d+$/;

function parseRetryAfterSeconds(header: string | null): number | undefined {
  const value = header?.trim();
  return value && RETRY_AFTER_SECONDS_PATTERN.test(value) ? Number(value) : undefined;
}

/** On a rate-limited 429 response, attach the `Retry-After` header to the API error. */
function withRetryAfter(err: CanupError, res: Response): CanupError {
  if (res.status !== 429 || !isRateLimitError(err)) return err;
  return new RateLimitedError(err, parseRetryAfterSeconds(res.headers.get(RETRY_AFTER_HEADER)));
}

/**
 * How long a request may take, from sending it to the last byte of its answer,
 * so a server that never answers, or stalls mid-answer, doesn't leave a command
 * waiting forever. It covers a test run: CanUp stops an action at 35 seconds.
 */
export const REQUEST_TIMEOUT_MS = 60_000;

/** A deploy's limit: the server waits until the action's runtime is ready. */
export const DEPLOY_TIMEOUT_MS = 180_000;

/** Methods safe to send again after a request got no response: they change nothing on the server. */
const RETRYABLE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD']);

/** Network failures that are often transient: a stalled or dropped connection, a flapping route. */
const RETRYABLE_TRANSPORT_CODES: ReadonlySet<string> = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'ENETUNREACH',
  'UND_ERR_CONNECT_TIMEOUT',
]);

/** How many times a retryable request is sent again before its failure is reported. */
const MAX_TRANSPORT_RETRIES = 2;

/** The wait before the first retry; each later retry waits twice as long. */
const TRANSPORT_RETRY_BASE_DELAY_MS = 250;

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Node's fetch rejects with `TypeError('fetch failed')` and puts the reason in
 * `cause`: an error code such as `ECONNREFUSED`, `ENOTFOUND` or
 * `UND_ERR_CONNECT_TIMEOUT` when there is one.
 */
function transportFailureCode(err: unknown): string | undefined {
  const cause = err instanceof Error ? err.cause : undefined;
  return cause instanceof Error && 'code' in cause && typeof cause.code === 'string'
    ? cause.code
    : undefined;
}

/** Why a request got no response: its error code, otherwise a message (`bad port`). */
function transportFailureReason(err: unknown): string {
  const code = transportFailureCode(err);
  if (code) return code;
  const cause = err instanceof Error ? err.cause : undefined;
  if (cause instanceof Error) return cause.message;
  return err instanceof Error ? err.message : String(err);
}

/** The host a request went to, or the whole URL when it has none (a `CANUP_URL` without a scheme). */
function hostOf(url: string): string {
  return (URL.canParse(url) && new URL(url).host) || url;
}

/** What setting an app's icon answers. */
export interface AppIconResult {
  /** Where the icon is served from. */
  iconUrl: string;
  /** The color the app's users see: the developer's own, else the icon's, `#rrggbb`. */
  color: string | null;
}

export class CanupClient {
  private apiUrl: string;
  private token?: string;

  constructor(options?: { apiUrl?: string; token?: string }) {
    this.apiUrl = options?.apiUrl ?? process.env.CANUP_URL ?? DEFAULT_CANUP_URL;
    this.token = options?.token;
  }

  /**
   * Get the current user's info.
   * Requires a valid session cookie or user-level api key.
   */
  async getMe(): Promise<User> {
    return this.request<User>(`/${API_VERSION}/me`);
  }

  /**
   * Revoke a user-level API key by id. Used by `canup logout` and a repeated
   * `canup login` to remove the exact key stored on this machine without
   * touching keys on other devices.
   *
   * The optional `signal` lets callers bound the request (see auth/revoke.ts).
   */
  async revokeUserKey(keyId: string, init?: { signal?: AbortSignal }): Promise<void> {
    await this.request<RevokeApiKeyResult>(
      `/${API_VERSION}/me/api-keys/${encodeURIComponent(keyId)}`,
      { method: 'DELETE', signal: init?.signal },
    );
  }

  /**
   * Redeem the one-time code from the `canup login` browser redirect for a
   * user-level API key, proving it with the PKCE verifier. The request needs
   * no token, so call this on a client created without one.
   */
  async exchangeCliLoginCode(body: CliTokenRequest): Promise<CliTokenResult> {
    return this.request<CliTokenResult>(`/${API_VERSION}/cli/token`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  // ──────────────────────────────────────────────
  // App management (session auth)
  // ──────────────────────────────────────────────

  /**
   * Register or upsert an app by Canva App ID.
   * Requires session auth.
   */
  async registerApp(canvaAppId: string, name: string): Promise<RegisterAppResult> {
    return this.request<RegisterAppResult>(`/${API_VERSION}/apps`, {
      method: 'POST',
      body: JSON.stringify({ canvaAppId, name }),
    });
  }

  /**
   * List all apps for the current user.
   * Requires session auth (used by init picker before API key exists).
   */
  async listApps(): Promise<AppListItem[]> {
    return this.request<AppListItem[]>(`/${API_VERSION}/apps`);
  }

  /**
   * Get app info by ID.
   * Requires API key auth.
   */
  async getAppInfo(appId: string): Promise<App> {
    return this.request<App>(`/${API_VERSION}/apps/${encodeURIComponent(appId)}`);
  }

  /**
   * Set an app's icon from a PNG or JPG file.
   * Requires API key auth.
   */
  async setAppIcon(appId: string, file: Uint8Array): Promise<AppIconResult> {
    return this.request<AppIconResult>(`/${API_VERSION}/apps/${encodeURIComponent(appId)}/icon`, {
      method: 'PUT',
      headers: { 'Content-Type': ICON_CONTENT_TYPE },
      body: new Uint8Array(file),
    });
  }

  /**
   * Create an API key for an app.
   * Requires session auth.
   */
  async createApiKey(appId: string, name?: string): Promise<ApiKeyCreateResult> {
    return this.request<ApiKeyCreateResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/api-keys`,
      {
        method: 'POST',
        body: JSON.stringify({ name }),
      },
    );
  }

  // ──────────────────────────────────────────────
  // Action management (API key auth, app-scoped)
  // ──────────────────────────────────────────────

  /**
   * Deploy an action (create or update).
   *
   * `lambdaReady: false` is a soft-success — the action row is saved (so
   * the caller can retry deployment), but per-language Lambda provisioning
   * threw. Retrying `deployAction(...)` will re-attempt.
   */
  async deployAction(
    appId: string,
    slug: string,
    code: string,
    language: string,
  ): Promise<DeployActionResult> {
    return this.request<DeployActionResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/actions/${encodeURIComponent(slug)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ code, language }),
      },
      DEPLOY_TIMEOUT_MS,
    );
  }

  /**
   * Create a track-only action: CanUp counts its runs and the Canva app runs
   * the feature itself, so it carries no code.
   */
  async createTrackOnlyAction(appId: string, slug: string): Promise<DeployActionResult> {
    return this.request<DeployActionResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/actions/${encodeURIComponent(slug)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ code: null, language: null }),
      },
    );
  }

  /**
   * Revoke one of an app's API keys. An app key may revoke only itself, so
   * `canup logout` sends each stored project key to revoke its own row.
   */
  async revokeAppKey(appId: string, keyId: string, init?: { signal?: AbortSignal }): Promise<void> {
    await this.request<RevokeApiKeyResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/api-keys/${encodeURIComponent(keyId)}`,
      { method: 'DELETE', signal: init?.signal },
    );
  }

  /**
   * List all actions for the app.
   */
  async listActions(appId: string): Promise<Action[]> {
    return this.request<Action[]>(`/${API_VERSION}/apps/${encodeURIComponent(appId)}/actions`);
  }

  /**
   * List all actions with their script content included.
   * Used by the pull command to download action scripts.
   */
  async listActionsWithScript(appId: string): Promise<Action[]> {
    return this.request<Action[]>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/actions?include=script`,
    );
  }

  /**
   * Delete an action by slug.
   */
  async deleteAction(appId: string, slug: string): Promise<DeleteActionResult> {
    return this.request<DeleteActionResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/actions/${encodeURIComponent(slug)}`,
      { method: 'DELETE' },
    );
  }

  /**
   * Execute inline code against an app's Lambda runtime without deploying it.
   *
   * Used by `canup actions test` (sends a local file) and `canup actions run`
   * (fetches the deployed code first, then invokes it through the same endpoint).
   * `action` names the action the run is listed under in its runs.
   *
   * A failed run returns HTTP 422 with { ok: false, error: { ... } } — a
   * valid test result, not an API failure. Any other status is unwrapped like
   * every other endpoint.
   */
  async testCode(
    appId: string,
    code: string,
    language: 'python' | 'nodejs',
    params: unknown,
    action?: string,
  ): Promise<TestResult> {
    const url = `${this.apiUrl}/${API_VERSION}/apps/${encodeURIComponent(appId)}/test`;
    return this.withinTimeLimit(url, undefined, REQUEST_TIMEOUT_MS, async (signal) => {
      const res = await this.send(url, {
        method: 'POST',
        headers: this.defaultHeaders(),
        body: JSON.stringify({ code, language, params, action }),
        signal,
      });

      if (res.status === 422) {
        return (await res.json()) as TestResult;
      }

      return { ok: true, data: await this.unwrap<ExecutionResult>(res) };
    });
  }

  // ──────────────────────────────────────────────
  // Invocations (API key auth, app-scoped)
  // ──────────────────────────────────────────────

  /**
   * List invocations for an app, optionally filtered by action slug.
   * Uses cursor-based pagination.
   */
  async listInvocations(
    appId: string,
    slug?: string,
    options?: { limit?: number; cursor?: string; search?: string },
  ): Promise<CursorPage<InvocationSummary>> {
    const params = new URLSearchParams();
    if (slug) params.set('action', slug);
    if (options?.limit !== undefined) params.set('limit', String(options.limit));
    if (options?.cursor) params.set('cursor', options.cursor);
    if (options?.search) params.set('search', options.search);

    const query = params.toString();
    return this.request(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/invocations${query ? `?${query}` : ''}`,
    );
  }

  /**
   * Get detailed info about a single invocation.
   */
  async getInvocationDetail(appId: string, id: string): Promise<InvocationDetail> {
    return this.request(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/invocations/${encodeURIComponent(id)}`,
    );
  }

  // ──────────────────────────────────────────────
  // Secrets management (API key auth, app-scoped)
  // ──────────────────────────────────────────────

  /**
   * Set (create or update) a secret.
   */
  async setSecret(appId: string, name: string, value: string): Promise<SecretSetResult> {
    return this.request<SecretSetResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/secrets/${encodeURIComponent(name)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ value }),
      },
    );
  }

  /**
   * List all secrets for the app (values masked).
   * Response is camelCase from server.
   */
  async listSecrets(appId: string): Promise<SecretEntry[]> {
    return this.request(`/${API_VERSION}/apps/${encodeURIComponent(appId)}/secrets`);
  }

  /**
   * Delete a secret by name.
   */
  async deleteSecret(appId: string, name: string): Promise<SecretDeleteResult> {
    return this.request<SecretDeleteResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/secrets/${encodeURIComponent(name)}`,
      { method: 'DELETE' },
    );
  }

  // ──────────────────────────────────────────────
  // Deps management (API key auth, app-scoped)
  // ──────────────────────────────────────────────

  /**
   * Add packages and trigger a layer build.
   * Returns cached: true if content hash matches (no build needed).
   */
  async addDeps(
    appId: string,
    language: string,
    packages: PackageSpec[],
  ): Promise<PackagesAddResult> {
    return this.request<PackagesAddResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/deps/${encodeURIComponent(language)}`,
      {
        method: 'POST',
        body: JSON.stringify({ packages }),
      },
    );
  }

  /**
   * List installed packages for an app+language.
   */
  async listDeps(appId: string, language: string): Promise<PackageList> {
    return this.request<PackageList>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/deps/${encodeURIComponent(language)}`,
    );
  }

  /**
   * Remove a single package by name.
   * May trigger a rebuild if packages remain.
   */
  async removeDep(
    appId: string,
    language: string,
    packageName: string,
  ): Promise<PackageRemoveResult> {
    return this.request<PackageRemoveResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/deps/${encodeURIComponent(language)}/${encodeURIComponent(packageName)}`,
      { method: 'DELETE' },
    );
  }

  /**
   * Clear all packages for an app+language and detach the layer.
   */
  async clearDeps(appId: string, language: string): Promise<DepsClearResult> {
    return this.request<DepsClearResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/deps/${encodeURIComponent(language)}`,
      { method: 'DELETE' },
    );
  }

  /**
   * Poll build status for a specific build.
   */
  async getBuildStatus(appId: string, language: string, buildId: string): Promise<Build> {
    return this.request<Build>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/deps/${encodeURIComponent(language)}/builds/${encodeURIComponent(buildId)}`,
    );
  }

  // ──────────────────────────────────────────────
  // Stripe management (API key auth, app-scoped)
  // ──────────────────────────────────────────────

  /**
   * Connect a Stripe API key to an app.
   * Validates the key, checks permissions, creates webhook endpoint.
   * `leaveTestSubscribers` connects a test key from another Stripe account,
   * which CanUp first refuses with `STRIPE_OTHER_TEST_ACCOUNT`.
   */
  async connectStripe(
    appId: string,
    apiKey: string,
    options: { leaveTestSubscribers?: boolean } = {},
  ): Promise<StripeConnectResult> {
    return this.request<StripeConnectResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/stripe/api-key`,
      { method: 'PUT', body: JSON.stringify({ apiKey, ...options }) },
    );
  }

  /**
   * Get Stripe connection status for an app.
   */
  async stripeStatus(appId: string): Promise<StripeStatusResult> {
    return this.request(`/${API_VERSION}/apps/${encodeURIComponent(appId)}/stripe`);
  }

  /**
   * Disconnect Stripe from an app.
   * Removes webhook endpoint and clears stored key. With
   * `cancelSubscriptionsAtPeriodEnd`, first sets every subscription that would
   * renew to end at the end of its current period.
   */
  async disconnectStripe(
    appId: string,
    options: { cancelSubscriptionsAtPeriodEnd?: boolean } = {},
  ): Promise<StripeDisconnectResult> {
    const params = new URLSearchParams();
    if (options.cancelSubscriptionsAtPeriodEnd)
      params.set('cancelSubscriptionsAtPeriodEnd', 'true');

    const query = params.toString();
    return this.request<StripeDisconnectResult>(
      `/${API_VERSION}/apps/${encodeURIComponent(appId)}/stripe${query ? `?${query}` : ''}`,
      {
        method: 'DELETE',
      },
    );
  }

  // ──────────────────────────────────────────────
  // Internal HTTP layer
  // ──────────────────────────────────────────────

  /**
   * Headers attached to every CanUp API request.
   *
   * Every new `fetch` site in this class must build its headers via this
   * helper so the bearer + the `X-Canup-Client` identifier travel together.
   * The server emits `cli.*` analytics events keyed on this header.
   */
  private defaultHeaders(extra?: Record<string, string>): Record<string, string> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Canup-Client': CLI_USER_AGENT,
      ...extra,
    };
    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }
    return headers;
  }

  /**
   * Make an authenticated request to the CanUp API.
   */
  private async request<T>(
    path: string,
    options?: RequestInit,
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<T> {
    const url = `${this.apiUrl}${path}`;
    return this.withinTimeLimit(url, options?.signal, timeoutMs, async (signal) => {
      const res = await this.send(url, {
        ...options,
        headers: this.defaultHeaders(options?.headers as Record<string, string> | undefined),
        signal,
      });
      return this.unwrap<T>(res);
    });
  }

  /**
   * Run one exchange with `url` within `timeoutMs`, reading the answer
   * included. The exchange gets a signal that aborts at the limit or when the
   * caller's `signal` does; a caller's abort still ends it with the
   * `AbortError`, the limit with a TRANSPORT_ERROR.
   */
  private async withinTimeLimit<T>(
    url: string,
    signal: AbortSignal | null | undefined,
    timeoutMs: number,
    exchange: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const limit = new AbortController();
    const combined = signal ? AbortSignal.any([signal, limit.signal]) : limit.signal;
    const givenUp = new Promise<never>((_, reject) => {
      limit.signal.addEventListener(
        'abort',
        () => {
          reject(
            new CanupError(
              'TRANSPORT_ERROR',
              `No answer from ${hostOf(url)} within ${timeoutMs / 1000} seconds.`,
            ),
          );
        },
        { once: true },
      );
    });
    const timer = setTimeout(() => {
      limit.abort();
    }, timeoutMs);
    try {
      return await Promise.race([exchange(combined), givenUp]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * The CLI's only `fetch` call, so every request fails the same way when no
   * response arrives. A read that hits a transient network failure is sent
   * again, waiting longer each time, before the failure is reported; a write
   * never is, since the server may have applied it. An `AbortError` passes
   * through for callers that bound a request with a signal.
   */
  private async send(url: string, init: RequestInit): Promise<Response> {
    const retries = RETRYABLE_METHODS.has((init.method ?? 'GET').toUpperCase())
      ? MAX_TRANSPORT_RETRIES
      : 0;
    for (let attempt = 0; ; attempt++) {
      try {
        return await fetch(url, init);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') throw err;
        const code = transportFailureCode(err);
        if (attempt < retries && code !== undefined && RETRYABLE_TRANSPORT_CODES.has(code)) {
          await delay(TRANSPORT_RETRY_BASE_DELAY_MS * 2 ** attempt);
          continue;
        }
        throw new CanupError(
          'TRANSPORT_ERROR',
          `Couldn't reach ${hostOf(url)} (${transportFailureReason(err)}).`,
          undefined,
          { cause: err },
        );
      }
    }
  }

  private async unwrap<T>(res: Response): Promise<T> {
    try {
      return await unwrapResponse<T>(res);
    } catch (err) {
      throw isCanupError(err) ? withRetryAfter(err, res) : err;
    }
  }
}
