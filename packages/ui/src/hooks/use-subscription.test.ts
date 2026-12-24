import { describe, expect, test as baseTest, vi } from 'vitest';
import { renderHook, waitFor, cleanup, act } from '@testing-library/react';
import { getPlatformInfo } from '@canva/platform';
import { useSubscription } from './use-subscription.js';
import { GRACE_END_RELOAD_DELAY_MS } from '../internal/subscription-state.js';
import { fetchCustomer } from '../internal/api-client.js';
import { openBilling } from '../internal/billing.js';
import { queryClient, customerKey, allCreditsKey } from '../internal/query.js';
import { acquire } from '../internal/realtime.js';
import type { Customer } from '@canup/contracts';

vi.mock('@canva/platform', () => ({
  getPlatformInfo: vi.fn(),
  requestOpenExternalUrl: vi.fn(),
}));
vi.mock('../internal/api-client.js', () => ({
  fetchCustomer: vi.fn(),
  fetchSubscribeLink: vi.fn(),
  getBaseUrl: vi.fn(),
}));
vi.mock('../internal/jwt-cache.js', () => ({
  getJwt: vi.fn().mockResolvedValue('mock-jwt'),
}));
// The hook only ref-counts the shared SSE connection (acquire → release). The
// actual SSE → cache handling lives in realtime.ts and is tested there; here we
// just stub the lifecycle.
vi.mock('../internal/realtime.js', () => ({
  acquire: vi.fn(),
}));

const mockGetPlatformInfo = vi.mocked(getPlatformInfo);
const mockFetchCustomer = vi.mocked(fetchCustomer);
const mockAcquire = vi.mocked(acquire);
const release = vi.fn();

const mockCustomer: Customer = {
  appName: 'Acme',
  subscriptionStatus: 'active',
  planName: 'Pro',
  cancelAt: null,
  trialEnd: null,
  graceEndsAt: null,
  billingOwner: 'you',
  billingEmail: 'subscriber@example.com',
  billingAvailable: true,
  portalLoginUrl: 'https://billing.example.com/p/login/abc',
};

const test = baseTest.extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
  queryClient.clear();
  mockGetPlatformInfo.mockReturnValue({ canAcceptPayments: true });
  mockFetchCustomer.mockResolvedValue(mockCustomer);
  mockAcquire.mockReturnValue(release); // re-apply impl after global mockReset
  onCleanup(cleanup);
});

describe('useSubscription', () => {
  test('returns null fields, loading: true initially', () => {
    const { result } = renderHook(() => useSubscription());

    expect(result.current.appName).toBeNull();
    expect(result.current.status).toBeNull();
    expect(result.current.planName).toBeNull();
    expect(result.current.endsAt).toBeNull();
    expect(result.current.trialEndsAt).toBeNull();
    expect(result.current.graceEndsAt).toBeNull();
    expect(result.current.billingEmail).toBeNull();
    expect(result.current.canOpenBilling).toBe(false);
    expect(result.current.openBilling).toBe(openBilling);
    expect(result.current.loading).toBe(true);
    expect(result.current.error).toBeNull();
    expect(typeof result.current.refetch).toBe('function');
    expect(result.current).not.toHaveProperty('refresh');
  });

  // An app may list it in a useEffect's dependencies: a new function on every
  // render would run that effect, and load again, in a loop.
  test('refetch and openBilling are the same functions on every render', async () => {
    const { result, rerender } = renderHook(() => useSubscription());
    const { refetch, openBilling } = result.current;
    await waitFor(() => {
      expect(result.current.appName).toBe('Acme');
    });
    rerender();
    expect(result.current.refetch).toBe(refetch);
    expect(result.current.openBilling).toBe(openBilling);
  });

  test('fetches the subscription on mount and exposes its fields', async () => {
    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.appName).toBe('Acme');
    });

    expect(mockFetchCustomer).toHaveBeenCalledOnce();
    expect(result.current.status).toBe('active');
    expect(result.current.billingEmail).toBe('subscriber@example.com');
    expect(result.current.canOpenBilling).toBe(true);
    expect(result.current.loading).toBe(false);
  });

  test.for([
    [
      'nothing to open: no subscription and no Stripe connection',
      true,
      { subscriptionStatus: 'none', billingAvailable: false, portalLoginUrl: null },
      false,
    ],
    ['a subscriber with only the sign-in page', true, { billingAvailable: false }, true],
    ["Canva's iOS app, which forbids payment pages", false, {}, false],
  ] as const)(
    'canOpenBilling is false or true for %s',
    async ([, canAcceptPayments, over, expected]) => {
      mockGetPlatformInfo.mockReturnValue({ canAcceptPayments });
      mockFetchCustomer.mockResolvedValue({ ...mockCustomer, ...over });

      const { result } = renderHook(() => useSubscription());

      await waitFor(() => {
        expect(result.current.appName).toBe('Acme');
      });
      expect(result.current.canOpenBilling).toBe(expected);
    },
  );

  test('exposes the plan name, null when there is no subscription', async () => {
    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.planName).toBe('Pro');
    });

    queryClient.setQueryData<Customer>(customerKey(), {
      ...mockCustomer,
      subscriptionStatus: 'none',
      planName: null,
    });

    await waitFor(() => {
      expect(result.current.status).toBe('none');
    });
    expect(result.current.planName).toBeNull();
  });

  test('surfaces the trial and cancellation dates as trialEndsAt and endsAt', async () => {
    mockFetchCustomer.mockResolvedValue({
      ...mockCustomer,
      subscriptionStatus: 'trialing',
      trialEnd: '2026-07-01T00:00:00Z',
      cancelAt: '2026-08-01T00:00:00Z',
    });

    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.status).toBe('trialing');
    });
    expect(result.current.trialEndsAt).toBe('2026-07-01T00:00:00Z');
    expect(result.current.endsAt).toBe('2026-08-01T00:00:00Z');
  });

  test('surfaces graceEndsAt while past due', async () => {
    mockFetchCustomer.mockResolvedValue({
      ...mockCustomer,
      subscriptionStatus: 'past_due',
      graceEndsAt: '2099-07-08T00:00:00Z',
    });

    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.status).toBe('past_due');
    });
    expect(result.current.graceEndsAt).toBe('2099-07-08T00:00:00Z');
  });

  test.for([
    ['active', null, true],
    ['trialing', null, true],
    ['past_due', 'in its grace', true],
    ['past_due', 'after its grace', false],
    ['paused', null, false],
    ['unpaid', null, false],
    ['none', null, false],
  ] as const)('hasPaidPlan for %s %s is %s', async ([subscriptionStatus, grace, paid]) => {
    const graceEndsAt =
      grace == null
        ? null
        : new Date(
            Date.now() + (grace === 'in its grace' ? 86_400_000 : -86_400_000),
          ).toISOString();
    mockFetchCustomer.mockResolvedValue({ ...mockCustomer, subscriptionStatus, graceEndsAt });

    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
    });
    expect(result.current.hasPaidPlan).toBe(paid);
  });

  test('a past-due subscription whose grace has ended is unpaid', async () => {
    mockFetchCustomer.mockResolvedValue({
      ...mockCustomer,
      subscriptionStatus: 'past_due',
      graceEndsAt: new Date(Date.now() - 1000).toISOString(),
    });

    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.status).toBe('unpaid');
    });
    expect(result.current.hasPaidPlan).toBe(false);
  });

  // CanUp sends no event when a grace period runs out, so the hook turns to
  // unpaid by itself at that moment.
  test('the grace running out while the app is open turns the status to unpaid', async () => {
    mockFetchCustomer.mockResolvedValue({
      ...mockCustomer,
      subscriptionStatus: 'past_due',
      graceEndsAt: new Date(Date.now() + 300).toISOString(),
    });

    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.status).toBe('past_due');
    });
    expect(result.current.hasPaidPlan).toBe(true);
    const callsBefore = mockFetchCustomer.mock.calls.length;
    await waitFor(
      () => {
        expect(result.current.status).toBe('unpaid');
      },
      { timeout: 2000 },
    );
    expect(result.current.hasPaidPlan).toBe(false);
    expect(mockFetchCustomer.mock.calls.length).toBe(callsBefore);
  });

  // The credits an action gives depend on the plan, so they load again with
  // the subscription once the grace is over. The reload waits a moment past
  // graceEndsAt: a device clock a few seconds ahead of CanUp's would otherwise
  // ask while CanUp still grants the paid plan, and keep its credits.
  test('the subscription and the credits load again a moment after the grace ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    try {
      mockFetchCustomer.mockResolvedValue({
        ...mockCustomer,
        subscriptionStatus: 'past_due',
        graceEndsAt: new Date(Date.now() + 1000).toISOString(),
      });
      using invalidate = vi.spyOn(queryClient, 'invalidateQueries');
      const { result } = renderHook(() => useSubscription());
      await act(() => vi.advanceTimersByTimeAsync(0));
      expect(result.current.status).toBe('past_due');

      await act(() => vi.advanceTimersByTimeAsync(1001));
      expect(result.current.status).toBe('unpaid');
      expect(invalidate).not.toHaveBeenCalled();

      await act(() => vi.advanceTimersByTimeAsync(GRACE_END_RELOAD_DELAY_MS));
      expect(invalidate).toHaveBeenCalledWith({ queryKey: customerKey() });
      expect(invalidate).toHaveBeenCalledWith({ queryKey: allCreditsKey() });
    } finally {
      vi.useRealTimers();
    }
  });

  test('a subscription whose grace ended before it loaded is not loaded again', async () => {
    mockFetchCustomer.mockResolvedValue({
      ...mockCustomer,
      subscriptionStatus: 'past_due',
      graceEndsAt: new Date(Date.now() - 60_000).toISOString(),
    });
    using invalidate = vi.spyOn(queryClient, 'invalidateQueries');

    const { result } = renderHook(() => useSubscription());
    await waitFor(() => {
      expect(result.current.status).toBe('unpaid');
    });
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(invalidate).not.toHaveBeenCalled();
    expect(mockFetchCustomer).toHaveBeenCalledOnce();
  });

  test('hasPaidPlan is false until the subscription loads', () => {
    mockFetchCustomer.mockReturnValue(new Promise(() => {}));

    const { result } = renderHook(() => useSubscription());

    expect(result.current.hasPaidPlan).toBe(false);
  });

  test('refetch() loads the subscription again', async () => {
    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.appName).toBe('Acme');
    });

    const callsBefore = mockFetchCustomer.mock.calls.length;
    mockFetchCustomer.mockResolvedValue({ ...mockCustomer, subscriptionStatus: 'trialing' });

    result.current.refetch();

    await waitFor(() => {
      expect(mockFetchCustomer.mock.calls.length).toBeGreaterThan(callsBefore);
    });
    await waitFor(() => {
      expect(result.current.status).toBe('trialing');
    });
  });

  test('live updates land via the customer cache (realtime.ts writes it, the hook reads it)', async () => {
    const { result } = renderHook(() => useSubscription());

    await waitFor(() => {
      expect(result.current.status).toBe('active');
    });

    queryClient.setQueryData<Customer>(customerKey(), {
      ...mockCustomer,
      subscriptionStatus: 'none',
      billingOwner: null,
      billingEmail: null,
      portalLoginUrl: null,
    });

    await waitFor(() => {
      expect(result.current.status).toBe('none');
    });
    expect(result.current.billingEmail).toBeNull();
  });

  test('exposes error as CanupError when fetch fails after retries', async () => {
    using _warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetchCustomer.mockRejectedValue(new Error('Network error'));

    const { result } = renderHook(() => useSubscription());

    await waitFor(
      () => {
        expect(result.current.loading).toBe(false);
      },
      { timeout: 5000 },
    );

    expect(result.current.appName).toBeNull();
    expect(result.current.error).not.toBeNull();
    expect(result.current.error!.code).toBe('TRANSPORT_ERROR');
  });

  test('warns when the fetch fails, so the cause is diagnosable', async () => {
    using warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockFetchCustomer.mockRejectedValue(new Error('Network error'));

    renderHook(() => useSubscription());

    await waitFor(() => expect(warn).toHaveBeenCalled(), { timeout: 5000 });
    expect(String(warn.mock.calls[0]?.[0])).toContain('[canup]');
  });

  test('acquires the shared SSE connection on mount and releases on unmount', () => {
    const { unmount } = renderHook(() => useSubscription());
    expect(mockAcquire).toHaveBeenCalledOnce();

    unmount();
    expect(release).toHaveBeenCalledOnce();
  });
});
