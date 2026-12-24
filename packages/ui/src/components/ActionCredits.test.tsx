import { describe, expect, test as baseTest, vi } from 'vitest';
import { screen, cleanup, render } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { TestAppUiProvider } from '@canva/app-ui-kit';
import { renderWithCanva } from '#test/setup/ui.js';
import { ActionCredits } from './ActionCredits.js';
import { useCredits } from '../hooks/use-credits.js';
import type { Credits } from '../hooks/use-credits.js';
import { useCustomer, type CustomerState } from '../internal/customer.js';
import type { BillingRoute } from '../internal/billing.js';
import { useIsOnScreen } from '../internal/on-screen.js';
import { CanupError } from '@canup/contracts';
import type { Customer } from '@canup/contracts';

vi.mock('../hooks/use-credits.js', () => ({ useCredits: vi.fn() }));
vi.mock('../internal/customer.js', () => ({ useCustomer: vi.fn() }));
// The CTAs (gate + mint) and the billing route are unit-tested in billing.test;
// here we only assert which one ActionCredits renders, with the right app name
// and route.
vi.mock('../internal/billing.js', async (importOriginal) => {
  const billing = await importOriginal<typeof import('../internal/billing.js')>();
  return {
    billingRoute: billing.billingRoute,
    holdsSubscription: billing.holdsSubscription,
    BuyCreditsLink: ({ appName }: { appName: string }) => (
      <div data-testid="buy-credits">{appName}</div>
    ),
    ManageSubscriptionLink: ({ appName, route }: { appName: string; route: BillingRoute }) => (
      <div data-testid="manage" data-route={route.via === 'loginPage' ? route.url : route.via}>
        {appName}
      </div>
    ),
  };
});

const mockUseCredits = vi.mocked(useCredits);
const mockUseCustomer = vi.mocked(useCustomer);

const LOGIN_URL = 'https://billing.example.com/p/login/abc';

function credits(over: Partial<Credits> = {}): ReturnType<typeof useCredits> {
  const balance: Credits = {
    limit: 100,
    used: 88,
    remaining: 12,
    resetsAt: null,
    interval: 'monthly',
    ...over,
  };
  return {
    credits: balance,
    loading: false,
    // Mirror the real hook's derivation so the stub stays faithful.
    exhausted: balance.remaining === 0,
    error: null,
    refetch: vi.fn(),
  };
}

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

const test = baseTest.extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
  mockUseCredits.mockReturnValue(credits());
  mockUseCustomer.mockReturnValue(customer());
  onCleanup(cleanup);
});

describe('ActionCredits', () => {
  test('shows the credits used of the quota, counts bolded, attributed with the app name', () => {
    renderWithCanva(<ActionCredits action="generate" />);
    // credits() defaults to a monthly interval — the cadence reads as an adjective.
    // The count lives in its own (bold) spans, so assert the assembled text.
    expect(screen.getByText(/^Used /).textContent).toBe('Used 88 of 100 Acme monthly credits');
    // Each count value is emphasized in its own span, per Canva's pattern.
    expect(screen.getByText('88')).toBeTruthy();
    expect(screen.getByText('100')).toBeTruthy();
  });

  test.for([
    ['daily', 'daily'],
    ['weekly', 'weekly'],
    ['monthly', 'monthly'],
  ] as const)('folds the %s cadence into the credit noun', ([interval, word]) => {
    mockUseCredits.mockReturnValue(credits({ interval }));
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText(/^Used /).textContent).toBe(`Used 88 of 100 Acme ${word} credits`);
  });

  test.for(['lifetime', null] as const)(
    'omits the cadence word when credits do not refresh (%s)',
    (interval) => {
      mockUseCredits.mockReturnValue(credits({ interval }));
      renderWithCanva(<ActionCredits action="generate" />);
      expect(screen.getByText(/^Used /).textContent).toBe('Used 88 of 100 Acme credits');
      expect(screen.queryByText(/daily|weekly|monthly|lifetime/)).toBeNull();
    },
  );

  test.for([
    ['monthly', 'Used 0 of 1 Acme monthly credit'],
    ['lifetime', 'Used 0 of 1 Acme credit'],
  ] as const)('a quota of one credit says credit, not credits (%s)', ([interval, text]) => {
    mockUseCredits.mockReturnValue(credits({ limit: 1, used: 0, remaining: 1, interval }));
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText(/^Used /).textContent).toBe(text);
  });

  test('large counts are grouped as the locale writes them', () => {
    mockUseCredits.mockReturnValue(credits({ limit: 1_000_000, used: 1234, remaining: 998_766 }));
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText(/^Used /).textContent).toBe(
      'Used 1,234 of 1,000,000 Acme monthly credits',
    );
  });

  // Canva's locales, as Canva sends them. The noun agrees with the number next
  // to it, by each language's plural rules: the quota in most languages, the
  // credits used in Italian and French ("3 crediti su 10"). Polish and Romanian
  // have more than two forms.
  test.for([
    ['pl-PL', 0, 1, 'Wykorzystano 0 z 1 miesięcznego kredytu Acme'],
    ['pl-PL', 0, 3, 'Wykorzystano 0 z 3 miesięcznych kredytów Acme'],
    ['pl-PL', 0, 5, 'Wykorzystano 0 z 5 miesięcznych kredytów Acme'],
    ['ro-RO', 0, 1, 'Ai folosit 0 din 1 credit Acme lunar'],
    ['ro-RO', 0, 2, 'Ai folosit 0 din 2 credite Acme lunare'],
    ['ro-RO', 0, 20, 'Ai folosit 0 din 20 de credite Acme lunare'],
    ['fr-FR', 0, 1, 'Vous avez utilisé 0 crédit Acme mensuel sur 1'],
    ['fr-FR', 3, 10, 'Vous avez utilisé 3 crédits Acme mensuels sur 10'],
    ['it-IT', 1, 10, 'Hai usato 1 credito mensile Acme su 10'],
    ['it-IT', 3, 10, 'Hai usato 3 crediti mensili Acme su 10'],
    ['it-IT', 0, 1, 'Hai usato 0 crediti mensili Acme su 1'],
    ['es-ES', 0, 1, 'Has usado 0 de 1 crédito mensual de Acme'],
    ['es-ES', 0, 1_000_000, 'Has usado 0 de 1.000.000 de créditos mensuales de Acme'],
    ['pt-BR', 0, 1, 'Você usou 0 de 1 crédito mensal do Acme'],
    ['de-DE', 0, 1_000_000, '0 von 1.000.000 monatlichen Acme-Credits verbraucht'],
    ['nl-NL', 0, 1, '0 van 1 maandelijkse Acme-credit gebruikt'],
    ['sv-SE', 0, 1, 'Du har använt 0 av 1 månatlig Acme-kredit'],
  ] as const)('in %s, %i of %i reads "%s"', ([locale, used, quota, text]) => {
    mockUseCredits.mockReturnValue(credits({ limit: quota, used, remaining: quota - used }));
    const { container } = render(
      <IntlProvider locale={locale}>
        <TestAppUiProvider>
          <ActionCredits action="generate" />
        </TestAppUiProvider>
      </IntlProvider>,
    );
    expect(container.textContent).toBe(text);
  });

  test('exhausted and unsubscribed still shows Get more credits', () => {
    mockUseCredits.mockReturnValue(
      credits({ used: 100, remaining: 0, resetsAt: '2026-06-15T00:00:00.000Z' }),
    );
    mockUseCustomer.mockReturnValue(customer({ subscriptionStatus: 'none' }));
    renderWithCanva(<ActionCredits action="generate" />);

    expect(screen.getByText("You're out of Acme credits.")).toBeTruthy();
    expect(screen.getByText(/Credits refresh .*2026/)).toBeTruthy();
    expect(screen.getByTestId('buy-credits').textContent).toBe('Acme');
    expect(screen.queryByTestId('manage')).toBeNull();
  });

  test('exhausted before Stripe is connected shows the status without a link that cannot sell', () => {
    mockUseCredits.mockReturnValue(credits({ used: 100, remaining: 0 }));
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'none', billingAvailable: false }),
    );
    renderWithCanva(<ActionCredits action="generate" />);

    expect(screen.getByText("You're out of Acme credits.")).toBeTruthy();
    expect(screen.queryByTestId('buy-credits')).toBeNull();
    expect(screen.queryByTestId('manage')).toBeNull();
  });

  describe('tells the status block whether its alert carries the link', () => {
    function LinkOnScreen() {
      return <div data-testid="probe">{String(useIsOnScreen('creditsResolution'))}</div>;
    }

    test.for([
      ['out of credits, with a link', { used: 100, remaining: 0 }, true, 'true'],
      ['out of credits, nothing to sell', { used: 100, remaining: 0 }, false, 'false'],
      ['credits left', {}, true, 'false'],
    ] as const)('%s', ([, balance, billingAvailable, expected]) => {
      mockUseCredits.mockReturnValue(credits(balance));
      mockUseCustomer.mockReturnValue(customer({ subscriptionStatus: 'none', billingAvailable }));
      renderWithCanva(
        <>
          <ActionCredits action="generate" />
          <LinkOnScreen />
        </>,
      );
      expect(screen.getByTestId('probe').textContent).toBe(expected);
    });
  });

  test('the bold counts raise no React key warning', () => {
    using consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderWithCanva(<ActionCredits action="generate" />);
    expect(consoleError).not.toHaveBeenCalled();
  });

  test.for(['active', 'trialing', 'past_due', 'paused', 'unpaid'] as const)(
    'exhausted while holding a subscription (%s) shows Manage subscription, not Get more credits',
    (subscriptionStatus) => {
      mockUseCredits.mockReturnValue(
        credits({ used: 100, remaining: 0, resetsAt: '2026-06-15T00:00:00.000Z' }),
      );
      mockUseCustomer.mockReturnValue(customer({ subscriptionStatus }));
      renderWithCanva(<ActionCredits action="generate" />);

      expect(screen.getByText("You're out of Acme credits.")).toBeTruthy();
      expect(screen.getByText(/Credits refresh .*2026/)).toBeTruthy();
      expect(screen.getByTestId('manage').textContent).toBe('Acme');
      expect(screen.queryByTestId('buy-credits')).toBeNull();
    },
  );

  test('exhausted while a teammate holds the subscription links to the sign-in page', () => {
    mockUseCredits.mockReturnValue(credits({ used: 100, remaining: 0 }));
    mockUseCustomer.mockReturnValue(
      customer({
        subscriptionStatus: 'active',
        billingOwner: 'teammate',
        portalLoginUrl: LOGIN_URL,
      }),
    );
    renderWithCanva(<ActionCredits action="generate" />);

    expect(screen.getByTestId('manage').dataset.route).toBe(LOGIN_URL);
    expect(screen.queryByTestId('buy-credits')).toBeNull();
  });

  test('exhausted while holding a subscription, with billing unavailable, links to the sign-in page', () => {
    mockUseCredits.mockReturnValue(credits({ used: 100, remaining: 0 }));
    mockUseCustomer.mockReturnValue(
      customer({
        subscriptionStatus: 'active',
        billingAvailable: false,
        portalLoginUrl: LOGIN_URL,
      }),
    );
    renderWithCanva(<ActionCredits action="generate" />);

    expect(screen.getByTestId('manage').dataset.route).toBe(LOGIN_URL);
    expect(screen.queryByTestId('buy-credits')).toBeNull();
  });

  test('exhausted while holding a subscription, with billing unavailable and no sign-in page, shows no link', () => {
    mockUseCredits.mockReturnValue(credits({ used: 100, remaining: 0 }));
    mockUseCustomer.mockReturnValue(
      customer({ subscriptionStatus: 'active', billingAvailable: false }),
    );
    renderWithCanva(<ActionCredits action="generate" />);

    expect(screen.getByText("You're out of Acme credits.")).toBeTruthy();
    expect(screen.queryByTestId('manage')).toBeNull();
    expect(screen.queryByTestId('buy-credits')).toBeNull();
  });

  test('renders nothing for a pure-subscription action (quota null)', () => {
    mockUseCredits.mockReturnValue(credits({ limit: null }));
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.queryByText(/credits/)).toBeNull();
  });

  test('renders nothing until the billing state resolves (no unattributed surface)', () => {
    mockUseCustomer.mockReturnValue(customer({ loaded: false }));
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.queryByText(/credits/)).toBeNull();
  });

  test('shows a placeholder (no credit text) while loading', () => {
    mockUseCredits.mockReturnValue({ ...credits(), credits: null, loading: true });
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.queryByText(/credits/)).toBeNull();
  });

  test('a failed balance shows the failure line and Try again instead of the placeholder', () => {
    mockUseCredits.mockReturnValue({
      ...credits(),
      credits: null,
      exhausted: false,
      error: new CanupError('INTERNAL_ERROR', 'boom', 500),
    });
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText("Couldn't load your credits.")).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  test('a failed customer shows the failure line, even while the balance loads', () => {
    mockUseCredits.mockReturnValue({ ...credits(), credits: null, loading: true });
    mockUseCustomer.mockReturnValue(
      customer({ loaded: false, error: new CanupError('TRANSPORT_ERROR', 'Failed to fetch') }),
    );
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText("Couldn't load your credits.")).toBeTruthy();
  });

  test('an app CanUp no longer knows says so', () => {
    mockUseCredits.mockReturnValue({
      ...credits(),
      credits: null,
      exhausted: false,
      error: new CanupError('APP_NOT_FOUND', 'App not found', 404),
    });
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText('This app is no longer available.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('an action without a credit limit renders nothing, even if the customer failed', () => {
    mockUseCredits.mockReturnValue(credits({ limit: null }));
    mockUseCustomer.mockReturnValue(
      customer({ loaded: false, error: new CanupError('INTERNAL_ERROR', 'boom', 500) }),
    );
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.queryByText("Couldn't load your credits.")).toBeNull();
  });

  // Deleted or renamed while the panel is open: the next refresh says so, and
  // no retry can bring it back, so the last balance would mislead.
  test.for([
    [
      'the action',
      new CanupError('ACTION_NOT_FOUND', "Action 'generate' not found", 404),
      "This feature isn't available.",
    ],
    [
      'the app',
      new CanupError('APP_NOT_FOUND', 'App not found', 404),
      'This app is no longer available.',
    ],
  ] as const)('%s gone at a refresh replaces the last balance', ([, error, text]) => {
    mockUseCredits.mockReturnValue({ ...credits(), error });
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText(/^Used /)).toBeNull();
  });

  test('the app gone at a refresh of the customer replaces the last balance', () => {
    mockUseCustomer.mockReturnValue(
      customer({ error: new CanupError('APP_NOT_FOUND', 'App not found', 404) }),
    );
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText('This app is no longer available.')).toBeTruthy();
    expect(screen.queryByText(/^Used /)).toBeNull();
  });

  test('a failed background refresh keeps the last balance', () => {
    mockUseCredits.mockReturnValue({
      ...credits(),
      error: new CanupError('TRANSPORT_ERROR', 'Failed to fetch'),
    });
    mockUseCustomer.mockReturnValue(
      customer({ error: new CanupError('TRANSPORT_ERROR', 'Failed to fetch') }),
    );
    renderWithCanva(<ActionCredits action="generate" />);
    expect(screen.getByText(/^Used /)).toBeTruthy();
    expect(screen.queryByText("Couldn't load your credits.")).toBeNull();
  });
});
