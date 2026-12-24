import { describe, expect, test as baseTest, vi } from 'vitest';
import { useState } from 'react';
import { screen, cleanup, fireEvent, act } from '@testing-library/react';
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
// The clock every test runs at: a past-due subscription's grace runs until
// GRACE_ENDS_AT, and ended at GRACE_ENDED_AT.
const NOW = '2026-07-01T12:00:00.000Z';
const GRACE_ENDS_AT = '2026-07-08T00:00:00.000Z';
const GRACE_ENDED_AT = '2026-06-24T00:00:00.000Z';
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
    refetch: vi.fn(),
  };
}

const test = baseTest
  .extend('_clock', { auto: true }, ({}, { onCleanup }) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(NOW);
    onCleanup(() => vi.useRealTimers());
  })
  .extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
    mockUseCustomer.mockReturnValue(customer());
    onCleanup(() => {
      cleanup();
      // Canva's alerts announce through live regions they add to the page and
      // keep: an announcement must not leak into the next test's queries.
      document.body.replaceChildren();
    });
  });

describe('SubscriptionStatus', () => {
  test('active: shows subscribed status and a manage CTA', () => {
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're subscribed to Acme.")).toBeTruthy();
    expect(screen.getByTestId('manage').textContent).toBe('Acme');
  });

  // Canva's guidelines name the app with the plan ("You're subscribed to App
  // Name Pro"); a plan whose name already holds the app's, as whole words,
  // doesn't repeat it.
  test.for([
    ['Acme', 'Pro', 'Acme Pro'],
    ['Acme', 'Acme Pro', 'Acme Pro'],
    ['Acme', 'ACME pro', 'ACME pro'],
    ['Acme', 'Pro for Acme', 'Pro for Acme'],
    ['Acme', 'Acmeville Pro', 'Acme Acmeville Pro'],
    ['Acme', 'MyAcme Pro', 'Acme MyAcme Pro'],
    ['C++ Tools', 'C++ Tools Pro', 'C++ Tools Pro'],
    ['C++ Tools', 'Pro', 'C++ Tools Pro'],
    // The same accented name, composed in one and decomposed in the other.
    ['Caf\u00e9', 'Cafe\u0301 Pro', 'Cafe\u0301 Pro'],
    // A combining mark after the name makes a longer word.
    ['\u0915\u0932', '\u0915\u0932\u093e Pro', '\u0915\u0932 \u0915\u0932\u093e Pro'],
    // Japanese, Chinese and Thai write words without spaces between them.
    ['写真ラボ', '写真ラボプロ', '写真ラボプロ'],
    ['照片实验室', '照片实验室专业版', '照片实验室专业版'],
    ['แล็บ', 'แล็บโปร', 'แล็บโปร'],
    // A name joined to the next word with a capital still names the app.
    ['Lab', 'LabPro', 'LabPro'],
    ['Lab', 'Labyrinth', 'Lab Labyrinth'],
    // Spaces are compared, not counted.
    ['My  App', 'My App Pro', 'My App Pro'],
  ] as const)(
    'app %s on plan %s reads "You\'re subscribed to %s."',
    ([appName, planName, named]) => {
      mockUseCustomer.mockReturnValue(customer({ appName, planName }));
      renderWithCanva(<SubscriptionStatus />);
      expect(screen.getByText(`You're subscribed to ${named}.`)).toBeTruthy();
    },
  );

  test('without a subscription, a plan named after the app names it once', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'none', planName: 'Acme Free', billingAvailable: true }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're on Acme Free.")).toBeTruthy();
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

  // A cancelled trial (Stripe sets cancel_at_period_end, so cancelAt is the
  // trial's end) doesn't turn into a paid subscription: the user must know.
  test('a cancelled trial says the subscription will not start', () => {
    mockUseCustomer.mockReturnValue(
      customer({
        subscriptionStatus: 'trialing',
        trialEnd: '2026-07-01T00:00:00.000Z',
        cancelAt: '2026-07-01T00:00:00.000Z',
      }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText(/Trial ends .*2026/)).toBeTruthy();
    expect(screen.getByText("Your subscription won't start after the trial.")).toBeTruthy();
  });

  test('a trial cancelled to end early shows the earlier date', () => {
    mockUseCustomer.mockReturnValue(
      customer({
        subscriptionStatus: 'trialing',
        trialEnd: '2026-07-01T12:00:00.000Z',
        cancelAt: '2026-06-20T12:00:00.000Z',
      }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText(/Trial ends Jun 20, 2026/)).toBeTruthy();
  });

  test('a trial that will convert says nothing about not starting', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'trialing', trialEnd: '2026-07-01T00:00:00.000Z' }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.queryByText(/won't start/)).toBeNull();
  });

  // CanUp computes the grace end and sends no event when it passes: the panel
  // turns to the on-hold state by itself, at that moment.
  test('a grace that ends while the panel is open turns it to on hold', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    vi.setSystemTime(NOW);
    const graceEndsAt = new Date(Date.parse(NOW) + 60_000).toISOString();
    mockUseCustomer.mockReturnValue(customer({ subscriptionStatus: 'past_due', graceEndsAt }));

    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("There's a problem with your Acme payment.")).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_001);
    });

    expect(screen.getByText(/on hold/)).toBeTruthy();
  });

  test('past_due in its grace period: renders a critical alert with a manage CTA', () => {
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'past_due', graceEndsAt: GRACE_ENDS_AT }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("There's a problem with your Acme payment.")).toBeTruthy();
    expect(screen.getByTestId('manage').textContent).toBe('Acme');
    expect(screen.queryByText(/on hold/)).toBeNull();
  });

  // Once the grace has ended the user is on the free plan until the payment
  // goes through, which CanUp shows as it does an unpaid subscription. Without
  // a grace end there is no grace: the plan is already gone.
  test.for([
    ['ended', GRACE_ENDED_AT],
    ['ending now', NOW],
    ['missing', null],
  ] as const)(
    'past_due with its grace %s: on hold, the free plan meanwhile, and how to get it back',
    ([, graceEndsAt]) => {
      mockUseCustomer.mockReturnValue(
        customer({
          subscriptionStatus: 'past_due',
          planName: 'Free',
          graceEndsAt,
          billingEmail: 'user@example.com',
        }),
      );
      renderWithCanva(<SubscriptionStatus />);
      expect(
        screen.getByText('Your Acme subscription is on hold because a payment is overdue.'),
      ).toBeTruthy();
      expect(screen.getByText("You're on Free.")).toBeTruthy();
      expect(screen.getByText("Pay what's overdue to get your subscription back.")).toBeTruthy();
      expect(screen.getByTestId('manage').textContent).toBe('Acme');
      expect(screen.getByText('Subscribed as user@example.com.')).toBeTruthy();
      expect(screen.queryByText("There's a problem with your Acme payment.")).toBeNull();
      expect(screen.queryByText(/Update your card by/)).toBeNull();
    },
  );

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
      customer({
        subscriptionStatus: 'past_due',
        graceEndsAt: GRACE_ENDS_AT,
        billingEmail: 'user@example.com',
      }),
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
      ['unpaid', 'manage'],
      ['none', 'subscribe'],
    ] as const)('%s leaves its %s link out', ([subscriptionStatus, link]) => {
      mockUseCustomer.mockReturnValue(
        customer({
          subscriptionStatus,
          graceEndsAt: subscriptionStatus === 'past_due' ? GRACE_ENDS_AT : null,
        }),
      );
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
      customer({
        subscriptionStatus: 'past_due',
        graceEndsAt: GRACE_ENDS_AT,
        billingAvailable: false,
      }),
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
        customer({
          subscriptionStatus,
          graceEndsAt: subscriptionStatus === 'past_due' ? GRACE_ENDS_AT : null,
          billingAvailable: false,
          portalLoginUrl: LOGIN_URL,
        }),
      );
      renderWithCanva(<SubscriptionStatus />);
      expect(screen.getByTestId('manage').dataset.route).toBe(LOGIN_URL);
    },
  );

  // Paying what is overdue always makes the subscription active again, so an
  // unpaid one says how to get it back; whether paying resumes a paused one
  // depends on the app's Stripe settings, so that one doesn't.
  // The alert's title names the app, so the plan line after it doesn't.
  test.for([
    ['paused', 'Your Acme subscription is paused.', false],
    ['unpaid', 'Your Acme subscription is on hold because a payment is overdue.', true],
  ] as const)(
    '%s: a warning alert names the plan the user is on and a manage CTA',
    ([subscriptionStatus, title, saysHowToRestore]) => {
      mockUseCustomer.mockReturnValue(customer({ subscriptionStatus, planName: 'Free' }));
      renderWithCanva(<SubscriptionStatus />);
      expect(screen.getByText(title)).toBeTruthy();
      expect(screen.getByText("You're on Free.")).toBeTruthy();
      expect(screen.queryByText("Pay what's overdue to get your subscription back.") != null).toBe(
        saysHowToRestore,
      );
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

  // A subscription Stripe ended over a failed payment: the user learns why the
  // paid plan is gone, above the way back.
  test('none after a failed payment ended the subscription says why, above the way back', () => {
    mockUseCustomer.mockReturnValue(
      customer({
        subscriptionStatus: 'none',
        planName: 'Free',
        billingAvailable: true,
        endedAfterFailedPayment: true,
      } as Partial<Customer>),
    );
    renderWithCanva(<SubscriptionStatus />);
    const text = document.body.textContent;
    const why = text.indexOf("Your Acme subscription ended because a payment didn't go through.");
    expect(why).toBeGreaterThanOrEqual(0);
    expect(text.indexOf("You're on Acme Free.")).toBeGreaterThan(why);
    expect(screen.getByTestId('subscribe').textContent).toBe('Acme');
  });

  test('none after a failed payment, with billing unavailable, still says why', () => {
    mockUseCustomer.mockReturnValue(
      customer({
        subscriptionStatus: 'none',
        planName: 'Free',
        billingAvailable: false,
        endedAfterFailedPayment: true,
      } as Partial<Customer>),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(
      screen.getByText("Your Acme subscription ended because a payment didn't go through."),
    ).toBeTruthy();
    expect(screen.queryByTestId('subscribe')).toBeNull();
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

  test('the app gone at a refresh replaces the last status', () => {
    mockUseCustomer.mockReturnValue(
      customer({ error: new CanupError('APP_NOT_FOUND', 'App not found', 404) }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText('This app is no longer available.')).toBeTruthy();
    expect(screen.queryByText("You're subscribed to Acme.")).toBeNull();
  });

  test('a failed background refresh keeps the last status', () => {
    mockUseCustomer.mockReturnValue(
      customer({ error: new CanupError('TRANSPORT_ERROR', 'Failed to fetch') }),
    );
    renderWithCanva(<SubscriptionStatus />);
    expect(screen.getByText("You're subscribed to Acme.")).toBeTruthy();
  });
});
