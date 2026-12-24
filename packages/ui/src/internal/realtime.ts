import { EventSource } from 'eventsource';
import type { RealtimeEvent } from '@canup/contracts';
import { dropJwt, getJwt } from './jwt-cache.js';
import { getBaseUrl } from './api-client.js';
import { queryClient, allCreditsKey, creditKey, customerKey } from './query.js';

/**
 * One SSE connection shared by the whole SDK consumer. Every mounted hook calls
 * `acquire()` to keep it open; the connection opens on the first acquire and
 * closes on the last release.
 *
 * Incoming messages are routed by event type. A `credits` event writes the new
 * per-action balance into the query cache; a `customer` event writes the new
 * per-brand customer resource. Both target the same module-level client the
 * rest of the SDK reads, so `useCredits` / `useCustomer` re-render without
 * supplying a handler. Unknown event types are dropped, so an older SDK quietly
 * ignores events a newer server adds.
 *
 * Events published while the stream is down are not replayed, so every
 * reconnect (the library's own or a reopen after the stream closed) refetches
 * the credits and customer once; the first connection does not.
 */

const REOPEN_DELAY_MS = 5_000;
/** A refused token: tried again with a fresh one, slowly, so a refusal that lasts doesn't loop. */
const AUTH_REFUSED_STATUSES = new Set([401, 403]);
const AUTH_REOPEN_DELAY_MS = 60_000;

/**
 * Last accepted publish timestamp per stream, to reject out-of-order SSE
 * deliveries: the network can reorder messages, and without this a stale
 * snapshot could overwrite a fresh one. ISO-8601 strings sort lexically in time
 * order, so a string compare suffices. A missing `at` bypasses the guard —
 * degrade gracefully rather than drop the update.
 *
 * Credits are keyed by action (each action has its own balance stream); the
 * customer stream has no action, so it gets a single scalar guard.
 */
const lastAtByAction = new Map<string, string>();
let lastCustomerAt: string | undefined;

let subscribers = 0;
let connection: EventSource | null = null;
let reopenTimer: ReturnType<typeof setTimeout> | undefined;
let hasOpened = false;

/**
 * Handle one raw SSE message: parse it, then route by event type. Exported so
 * the routing is unit-testable without standing up a live EventSource.
 */
export function handleServerEvent(data: unknown): void {
  if (typeof data !== 'string') return;
  let event: unknown;
  try {
    event = JSON.parse(data);
  } catch (err) {
    console.warn('[canup] ignoring unparseable SSE message', err);
    return;
  }
  if (typeof event !== 'object' || event === null) return;

  switch ((event as { type?: unknown }).type) {
    case 'credits':
      applyCreditsUpdate(event as Extract<RealtimeEvent, { type: 'credits' }>);
      break;
    case 'customer':
      applyCustomerUpdate(event as Extract<RealtimeEvent, { type: 'customer' }>);
      break;
    default:
      break; // unknown event type — drop (forward-compat)
  }
}

function applyCreditsUpdate(event: Extract<RealtimeEvent, { type: 'credits' }>): void {
  if (event.at) {
    const prev = lastAtByAction.get(event.action);
    if (prev && event.at < prev) return; // out-of-order delivery — ignore
    lastAtByAction.set(event.action, event.at);
  }
  queryClient.setQueryData(creditKey(event.action), event.balance);
}

function applyCustomerUpdate(event: Extract<RealtimeEvent, { type: 'customer' }>): void {
  if (event.at) {
    if (lastCustomerAt && event.at < lastCustomerAt) return; // out-of-order delivery — ignore
    lastCustomerAt = event.at;
  }
  queryClient.setQueryData(customerKey(), event.customer);
}

function open(): void {
  if (connection || subscribers === 0) return;

  const url = `${getBaseUrl()}/events`;
  connection = new EventSource(url, {
    fetch: async (input, init) => {
      const token = await getJwt();
      return fetch(input, {
        ...init,
        headers: { ...init?.headers, Authorization: `Bearer ${token}` },
      });
    },
  });

  connection.addEventListener('open', () => {
    if (hasOpened) refetchMissedUpdates();
    hasOpened = true;
  });

  connection.addEventListener('message', (ev: MessageEvent<unknown>) => {
    handleServerEvent(ev.data);
  });

  connection.addEventListener('error', (ev) => {
    const code = (ev as ErrorEvent & { code?: number }).code;
    if (connection?.readyState === EventSource.CLOSED) {
      connection = null;
      const refused = code != null && AUTH_REFUSED_STATUSES.has(code);
      if (refused) dropJwt();
      reopenTimer = setTimeout(
        () => {
          if (subscribers > 0) open();
        },
        refused ? AUTH_REOPEN_DELAY_MS : REOPEN_DELAY_MS,
      );
    }
    // readyState === CONNECTING: the library is already retrying; do nothing.
  });
}

function refetchMissedUpdates(): void {
  void queryClient.invalidateQueries({ queryKey: allCreditsKey() });
  void queryClient.invalidateQueries({ queryKey: customerKey() });
}

function close(): void {
  if (reopenTimer) {
    clearTimeout(reopenTimer);
    reopenTimer = undefined;
  }
  if (connection) {
    connection.close();
    connection = null;
  }
}

/**
 * Keep the shared SSE connection open while the caller is mounted. The first
 * call opens it; the returned release closes it once the last subscriber lets
 * go.
 */
export function acquire(): () => void {
  subscribers += 1;
  open();
  return () => {
    subscribers -= 1;
    if (subscribers === 0) close();
  };
}

// ─── Test-only helpers ──────────────────────────────────────

export function _reset(): void {
  close();
  subscribers = 0;
  hasOpened = false;
  lastAtByAction.clear();
  lastCustomerAt = undefined;
}

export function _isConnected(): boolean {
  return connection !== null;
}
