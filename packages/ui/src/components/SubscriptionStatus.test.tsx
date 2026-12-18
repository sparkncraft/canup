import { describe, expect, test as baseTest, vi } from 'vitest';
import { screen, cleanup } from '@testing-library/react';
import { renderWithCanva } from '#test/setup/ui.js';
import { SubscriptionStatus } from './SubscriptionStatus.js';
import { useCustomer } from '../hooks/use-customer.js';
import type { ManageRoute } from '../internal/billing.js';

vi.mock('../hooks/use-customer.js', () => ({ useCustomer: vi.fn() }));
// CTAs (gate + mint) and the manage route are unit-tested in billing.test; here
// we only assert which one renders per state, with the right app name and route.
vi.mock('../internal/billing.js', async (importOriginal) => ({
  manageRoute: (await importOriginal<typeof import('../internal/billing.js')>()).manageRoute,
  ManageSubscriptionLink: ({ appName, route }: { appName: string; route: ManageRoute }) => (
    <div data-testid="manage" data-route={route.via === 'loginPage' ? route.url : route.via}>
      {appName}
    </div>
  ),
  SubscribeLink: ({ appName }: { appName: string }) => <div data-testid="subscribe">{appName}</div>,
}));

const mockUseCustomer = vi.mocked(useCustomer);

const LOGIN_URL = 'https://billing.example.com/p/login/abc';
const GRACE_ENDS_AT = '2026-07-08T00:00:00.000Z';
// The default test locale is English: the medium date the component shows.
const GRACE_END_DATE = new Date(GRACE_ENDS_AT).toLocaleDateString('en', { dateStyle: 'medium' });

function customer(over: Partial<ReturnType<typeof useCustomer>> = {}) {
  return {
    appName: 'Acme',
    subscriptionStatus: 'active',
    planName: null,
    cancelAt: null,
    trialEnd: null,
    graceEndsAt: null,
    billingOwner: 'you',
    billingEmail: null,
    billingAvailable: true,
    portalLoginUrl: null,
    loading: false,
    error: null,
    refresh: vi.fn(),
    ...over,
  } as ReturnType<typeof useCustomer>;
}

const test = baseTest.extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
  mockUseCustomer.mockReturnValue(customer());
  onCleanup(cleanup);
});

describe('SubscriptionStatus', () => {
  test('active: shows subscribed status and a manage CTA', () => {
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're subscribed to Acme.")).toBeTruthy();
    expect(screen.getByTestId('manage').textContent).toBe('Acme');
  });

  test("active with planName reads You're subscribed to App Plan", () => {
    mockUseCustomer.mockReturnValue(customer({ planName: 'Pro' }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're subscribed to Acme Pro.")).toBeTruthy();
  });

  test('active without planName falls back to the app name alone', () => {
    mockUseCustomer.mockReturnValue(customer({ planName: null }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're subscribed to Acme.")).toBeTruthy();
  });

  test('active + cancelAt: shows the cancellation date line', () => {
    mockUseCustomer.mockReturnValue(customer({ cancelAt: '2026-08-01T00:00:00.000Z' }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText(/Subscription ends .*2026/)).toBeTruthy();
  });

  // Every member, owner or teammate, sees the brand's billing email in full. A
  // teammate's manage CTA opens the portal's sign-in page, which asks for that
  // email, so every state with a subscription shows it.
  test.for(
    (['active', 'trialing', 'past_due', 'paused', 'unpaid'] as const).flatMap(
      (subscriptionStatus) =>
        [
          [subscriptionStatus, 'you', 'user@example.com'],
          [subscriptionStatus, 'teammate', 'user@example.com'],
        ] as const,
    ),
  )('%s: %s sees the account %s', ([subscriptionStatus, billingOwner, billingEmail]) => {
    mockUseCustomer.mockReturnValue(
      customer({
        subscriptionStatus,
        planName: 'Pro',
        graceEndsAt: subscriptionStatus === 'past_due' ? GRACE_ENDS_AT : null,
        billingOwner,
        billingEmail,
        portalLoginUrl: LOGIN_URL,
      }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText(`Subscribed as ${billingEmail}.`)).toBeTruthy();
    expect(screen.getByTestId('manage').textContent).toBe('Acme');
  });

  test('past_due keeps the date to update the card by beside the account line', () => {
    mockUseCustomer.mockReturnValue(
      customer({
        subscriptionStatus: 'past_due',
        planName: 'Pro',
        graceEndsAt: GRACE_ENDS_AT,
        billingOwner: 'teammate',
        billingEmail: 'user@example.com',
        portalLoginUrl: LOGIN_URL,
      }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(
      screen.getByText(`Update your card by ${GRACE_END_DATE} to keep Acme Pro.`),
    ).toBeTruthy();
    expect(screen.getByText('Subscribed as user@example.com.')).toBeTruthy();
  });

  test("the owner's manage CTA opens the billing portal", () => {
    mockUseCustomer.mockReturnValue(customer({ portalLoginUrl: LOGIN_URL }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByTestId('manage').dataset.route).toBe('subscribeLink');
  });

  test("a teammate's manage CTA opens the portal's sign-in page", () => {
    mockUseCustomer.mockReturnValue(
      customer({ billingOwner: 'teammate', portalLoginUrl: LOGIN_URL }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByTestId('manage').dataset.route).toBe(LOGIN_URL);
  });

  test('trialing: shows trial status, trial-end date, and a manage CTA', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'trialing', trialEnd: '2026-07-01T00:00:00.000Z' }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're on a trial of Acme.")).toBeTruthy();
    expect(screen.getByText(/Trial ends .*2026/)).toBeTruthy();
    expect(screen.getByTestId('manage').textContent).toBe('Acme');
  });

  test('past_due: renders a critical alert with a manage CTA', () => {
    mockUseCustomer.mockReturnValue(customer({ subscriptionStatus: 'past_due' }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("There's a problem with your Acme payment.")).toBeTruthy();
    expect(screen.getByTestId('manage').textContent).toBe('Acme');
    expect(screen.queryByText(/Update your card/)).toBeNull();
  });

  test.for(['you', 'teammate'] as const)(
    'past_due in its grace period: %s sees the date to update the card by to keep the plan',
    (billingOwner) => {
      mockUseCustomer.mockReturnValue(
        customer({
          subscriptionStatus: 'past_due',
          planName: 'Pro',
          billingOwner,
          graceEndsAt: GRACE_ENDS_AT,
          portalLoginUrl: LOGIN_URL,
        }),
      );
      renderWithCanva(<SubscriptionStatus />);
      expect(
        screen.getByText(`Update your card by ${GRACE_END_DATE} to keep Acme Pro.`),
      ).toBeTruthy();
      expect(screen.getByTestId('manage').textContent).toBe('Acme');
    },
  );

  test('past_due in its grace period without a plan name names the subscription', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'past_due', planName: null, graceEndsAt: GRACE_ENDS_AT }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(
      screen.getByText(`Update your card by ${GRACE_END_DATE} to keep your Acme subscription.`),
    ).toBeTruthy();
  });

  test('past_due with billing unavailable and no sign-in page: the alert stays, without a manage CTA', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'past_due', billingAvailable: false }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("There's a problem with your Acme payment.")).toBeTruthy();
    expect(screen.queryByTestId('manage')).toBeNull();
  });

  test('active with billing unavailable and no sign-in page: shows the status without a manage CTA', () => {
    mockUseCustomer.mockReturnValue(customer({ planName: 'Pro', billingAvailable: false }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're subscribed to Acme Pro.")).toBeTruthy();
    expect(screen.queryByTestId('manage')).toBeNull();
  });

  test.for(['active', 'trialing', 'past_due', 'paused', 'unpaid'] as const)(
    '%s with billing unavailable: the manage CTA opens the sign-in page',
    (subscriptionStatus) => {
      mockUseCustomer.mockReturnValue(
        customer({ subscriptionStatus, billingAvailable: false, portalLoginUrl: LOGIN_URL }),
      );
      renderWithCanva(<SubscriptionStatus />);
      expect(screen.getByTestId('manage').dataset.route).toBe(LOGIN_URL);
    },
  );

  test.for([
    ['paused', 'Your Acme subscription is paused.'],
    ['unpaid', 'Your Acme subscription is on hold because a payment is overdue.'],
  ] as const)(
    '%s: a warning alert names the plan the user is on and a manage CTA',
    ([subscriptionStatus, title]) => {
      mockUseCustomer.mockReturnValue(customer({ subscriptionStatus, planName: 'Free' }));
      renderWithCanva(<SubscriptionStatus />);
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.getByText("You're on Acme Free.")).toBeTruthy();
      expect(screen.getByTestId('manage').textContent).toBe('Acme');
      expect(screen.queryByTestId('subscribe')).toBeNull();
    },
  );

  test('none + billingAvailable: names the free plan the user is on and a subscribe CTA', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'none', planName: 'Starter', billingAvailable: true }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're on Acme Starter.")).toBeTruthy();
    expect(screen.getByTestId('subscribe').textContent).toBe('Acme');
  });

  test('none without a plan name falls back to the generic free plan', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'none', planName: null, billingAvailable: true }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're on the Acme free plan.")).toBeTruthy();
  });

  test('none + billing unavailable: renders nothing', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'none', billingAvailable: false }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.queryByText(/You're on/)).toBeNull();
    expect(screen.queryByTestId('subscribe')).toBeNull();
  });

  test('renders nothing until the app name resolves', () => {
    mockUseCustomer.mockReturnValue(customer({ appName: null }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.queryByText(/subscribed/)).toBeNull();
  });

  test('shows a placeholder (no status text) while loading', () => {
    mockUseCustomer.mockReturnValue(customer({ loading: true, subscriptionStatus: null }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.queryByText(/subscribed/)).toBeNull();
  });
});
