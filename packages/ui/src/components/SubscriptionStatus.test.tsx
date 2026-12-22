import { describe, expect, test as baseTest, vi } from 'vitest';
import { useState } from 'react';
import { screen, cleanup, fireEvent } from '@testing-library/react';
import { renderWithCanva } from '#test/setup/ui.js';
import { SubscriptionStatus } from './SubscriptionStatus.js';
import { useCustomer, type CustomerState } from '../internal/customer.js';
import type { BillingRoute } from '../internal/billing.js';
import { useReportOnScreen } from '../internal/on-screen.js';
import { CanupError } from '@canup/contracts';
import type { Customer } from '@canup/contracts';

vi.mock('../internal/customer.js', () => ({ useCustomer: vi.fn() }));
// CTAs (gate + mint) and the billing route are unit-tested in billing.test; here
// we only assert which one renders per state, with the right app name and route.
vi.mock('../internal/billing.js', async (importOriginal) => ({
  billingRoute: (await importOriginal<typeof import('../internal/billing.js')>()).billingRoute,
  ManageSubscriptionLink: ({ appName, route }: { appName: string; route: BillingRoute }) => (
    <div data-testid="manage" data-route={route.via === 'loginPage' ? route.url : route.via}>
      {appName}
    </div>
  ),
  SubscribeLink: ({ appName }: { appName: string }) => <div data-testid="subscribe">{appName}</div>,
}));

const mockUseCustomer = vi.mocked(useCustomer);

/** Whether `later` comes after `earlier` in the document. */
const follows = (later: Element, earlier: Element) =>
  Boolean(earlier.compareDocumentPosition(later) & Node.DOCUMENT_POSITION_FOLLOWING);

const LOGIN_URL = 'https://billing.example.com/p/login/abc';
const GRACE_ENDS_AT = '2026-07-08T00:00:00.000Z';
// The default test locale is English: the medium date the component shows.
const GRACE_END_DATE = new Date(GRACE_ENDS_AT).toLocaleDateString('en', { dateStyle: 'medium' });

/** The billing state, loaded unless `loaded: false`; the rest overrides its fields. */
function customer({
  loaded = true,
  loading = false,
  error = null,
  ...over
}: Partial<Customer> & {
  loaded?: boolean;
  loading?: boolean;
  error?: CanupError | null;
} = {}): CustomerState {
  return {
    customer: loaded
      ? {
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
          ...over,
        }
      : null,
    loading,
    error,
    refresh: vi.fn(),
  };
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

  test("active with planName reads You're subscribed to the plan as named", () => {
    mockUseCustomer.mockReturnValue(customer({ planName: 'Pro' }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're subscribed to Pro.")).toBeTruthy();
  });

  test('a plan named after the app names the app once', () => {
    mockUseCustomer.mockReturnValue(customer({ planName: 'Acme Pro' }));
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
      screen.getByText(`Update your card by ${GRACE_END_DATE} to keep your subscription.`),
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
        screen.getByText(`Update your card by ${GRACE_END_DATE} to keep your subscription.`),
      ).toBeTruthy();
      expect(screen.getByTestId('manage').textContent).toBe('Acme');
    },
  );

  test('past_due: the alert names the app once in its message, in the title', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'past_due', planName: 'Pro', graceEndsAt: GRACE_ENDS_AT }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getAllByText(/Acme/).map((el) => el.textContent)).toEqual([
      "There's a problem with your Acme payment.",
      'Acme',
    ]);
  });

  test('past_due: the account line follows the manage CTA', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'past_due', billingEmail: 'user@example.com' }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(
      follows(screen.getByText('Subscribed as user@example.com.'), screen.getByTestId('manage')),
    ).toBe(true);
  });

  test('a scheduled end reads before the manage CTA', () => {
    mockUseCustomer.mockReturnValue(customer({ cancelAt: '2027-01-19T00:00:00.000Z' }));
    renderWithCanva(<SubscriptionStatus />);
    expect(follows(screen.getByTestId('manage'), screen.getByText(/Subscription ends/))).toBe(true);
  });

  describe('beside an out-of-credits alert that carries the link', () => {
    function CreditsAlertWithLink() {
      useReportOnScreen('creditsResolution');
      return null;
    }

    test.for([
      ['active', 'manage'],
      ['trialing', 'manage'],
      ['past_due', 'manage'],
      ['paused', 'manage'],
      ['none', 'subscribe'],
    ] as const)('%s leaves its %s link out', ([subscriptionStatus, link]) => {
      mockUseCustomer.mockReturnValue(customer({ subscriptionStatus }));
      renderWithCanva(
        <>
          <CreditsAlertWithLink />
          <SubscriptionStatus />
        </>,
      );
      expect(screen.queryByTestId(link)).toBeNull();
    });

    test('the link comes back once the alert is gone', () => {
      function Panel() {
        const [alertShown, setAlertShown] = useState(true);
        return (
          <>
            {alertShown ? <CreditsAlertWithLink /> : null}
            <button onClick={() => setAlertShown(false)}>Refill</button>
            <SubscriptionStatus />
          </>
        );
      }
      mockUseCustomer.mockReturnValue(customer());
      renderWithCanva(<Panel />);
      expect(screen.queryByTestId('manage')).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: 'Refill' }));
      expect(screen.getByTestId('manage')).toBeTruthy();
    });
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
    expect(screen.getByText("You're subscribed to Pro.")).toBeTruthy();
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
      expect(screen.getByText("You're on Free.")).toBeTruthy();
      expect(screen.getByTestId('manage').textContent).toBe('Acme');
      expect(screen.queryByTestId('subscribe')).toBeNull();
    },
  );

  test('none + billingAvailable: names the free plan the user is on and a subscribe CTA', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'none', planName: 'Starter', billingAvailable: true }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're on Starter.")).toBeTruthy();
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

  test('renders nothing until the billing state resolves', () => {
    mockUseCustomer.mockReturnValue(customer({ loaded: false }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.queryByText(/subscribed/)).toBeNull();
  });

  test('shows a placeholder (no status text) while loading', () => {
    mockUseCustomer.mockReturnValue(customer({ loaded: false, loading: true }));
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.queryByText(/subscribed/)).toBeNull();
  });

  test('a failed load shows the failure line and Try again instead of the placeholder', () => {
    mockUseCustomer.mockReturnValue(
      customer({ loaded: false, error: new CanupError('INTERNAL_ERROR', 'boom', 500) }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("Couldn't load billing details.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  test('an app CanUp no longer knows says so', () => {
    mockUseCustomer.mockReturnValue(
      customer({ loaded: false, error: new CanupError('APP_NOT_FOUND', 'App not found', 404) }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText('This app is no longer available.')).toBeTruthy();
  });

  test('a failed background refresh keeps the last status', () => {
    mockUseCustomer.mockReturnValue(
      customer({ error: new CanupError('TRANSPORT_ERROR', 'Failed to fetch') }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're subscribed to Acme.")).toBeTruthy();
  });
});
