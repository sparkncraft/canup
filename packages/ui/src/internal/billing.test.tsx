import { describe, expect, test as baseTest, vi } from 'vitest';
import { screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { renderWithCanva } from '#test/setup/ui.js';
import { getPlatformInfo, requestOpenExternalUrl } from '@canva/platform';
import { fetchSubscribeLink } from './api-client.js';
import { BuyCreditsLink, SubscribeLink, ManageSubscriptionLink, manageRoute } from './billing.js';

vi.mock('@canva/platform', () => ({
  getPlatformInfo: vi.fn(),
  requestOpenExternalUrl: vi.fn(),
}));
vi.mock('./api-client.js', () => ({
  fetchSubscribeLink: vi.fn(),
  getBaseUrl: vi.fn(() => 'https://canup.link'),
}));

const mockGetPlatformInfo = vi.mocked(getPlatformInfo);
const mockRequestOpen = vi.mocked(requestOpenExternalUrl);
const mockFetchSubscribeLink = vi.mocked(fetchSubscribeLink);

const LOGIN_URL = 'https://billing.example.com/p/login/abc';

const test = baseTest.extend('_rtl', { auto: true }, async ({}, { onCleanup }) => {
  mockGetPlatformInfo.mockReturnValue({ canAcceptPayments: true });
  mockRequestOpen.mockResolvedValue({ status: 'completed' } as never);
  mockFetchSubscribeLink.mockResolvedValue({ url: 'https://x/subscribe/abc' });
  onCleanup(cleanup);
});

describe('billing CTAs', () => {
  test('BuyCreditsLink renders the attributed label', () => {
    renderWithCanva(<BuyCreditsLink appName="Acme" />);
    expect(screen.getByText('Get more Acme credits')).toBeTruthy();
  });

  test('SubscribeLink renders the attributed label', () => {
    renderWithCanva(<SubscribeLink appName="Acme" />);
    expect(screen.getByText('Subscribe to Acme')).toBeTruthy();
  });

  test('ManageSubscriptionLink renders the attributed label', () => {
    renderWithCanva(<ManageSubscriptionLink appName="Acme" route={{ via: 'subscribeLink' }} />);
    expect(screen.getByText('Manage Acme subscription')).toBeTruthy();
  });

  test('the link href is the base URL', () => {
    renderWithCanva(<SubscribeLink appName="Acme" />);
    expect(screen.getByText('Subscribe to Acme').closest('a')?.getAttribute('href')).toBe(
      'https://canup.link',
    );
  });

  test.for([
    ['BuyCreditsLink', <BuyCreditsLink appName="Acme" />],
    ['SubscribeLink', <SubscribeLink appName="Acme" />],
    [
      'ManageSubscriptionLink',
      <ManageSubscriptionLink appName="Acme" route={{ via: 'subscribeLink' }} />,
    ],
    [
      'ManageSubscriptionLink to the sign-in page',
      <ManageSubscriptionLink appName="Acme" route={{ via: 'loginPage', url: LOGIN_URL }} />,
    ],
  ] as const)(
    '%s gives way to the web-browser line when the surface forbids payments',
    ([, billingCta]) => {
      mockGetPlatformInfo.mockReturnValue({ canAcceptPayments: false });
      renderWithCanva(billingCta);
      expect(screen.queryByRole('link')).toBeNull();
      expect(screen.getByText('Open this app in a web browser to manage your plan.')).toBeTruthy();
    },
  );

  test('clicking mints a fresh link and opens it externally', async () => {
    renderWithCanva(<BuyCreditsLink appName="Acme" />);
    fireEvent.click(screen.getByText('Get more Acme credits'));

    await waitFor(() => expect(mockFetchSubscribeLink).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(mockRequestOpen).toHaveBeenCalledWith({ url: 'https://x/subscribe/abc' }),
    );
    expect(screen.queryByText(/Couldn't open billing/)).toBeNull();
  });

  test('drops a second click while a mint is in flight', async () => {
    let resolve: (v: { url: string }) => void = () => {};
    mockFetchSubscribeLink.mockReturnValue(new Promise<{ url: string }>((r) => (resolve = r)));

    renderWithCanva(<BuyCreditsLink appName="Acme" />);
    const link = screen.getByText('Get more Acme credits');
    fireEvent.click(link);
    fireEvent.click(link); // in-flight → dropped

    resolve({ url: 'https://x/subscribe/abc' });
    await waitFor(() => expect(mockFetchSubscribeLink).toHaveBeenCalledOnce());
  });

  test('a mint error surfaces an inline error and leaves the CTA in place', async () => {
    mockFetchSubscribeLink.mockRejectedValueOnce(new Error('network'));
    renderWithCanva(<BuyCreditsLink appName="Acme" />);
    fireEvent.click(screen.getByText('Get more Acme credits'));

    await waitFor(() => expect(mockFetchSubscribeLink).toHaveBeenCalledOnce());
    expect(mockRequestOpen).not.toHaveBeenCalled();
    // The CTA stays put and the user gets a visible, retryable error — never a
    // dead, silent click.
    expect(screen.getByText("Couldn't open billing. Please try again.")).toBeTruthy();
    expect(screen.getByText('Get more Acme credits')).toBeTruthy();
  });

  test('managing through the sign-in page opens it as is, without minting a link', async () => {
    renderWithCanva(
      <ManageSubscriptionLink appName="Acme" route={{ via: 'loginPage', url: LOGIN_URL }} />,
    );
    const link = screen.getByText('Manage Acme subscription');
    expect(link.closest('a')?.getAttribute('href')).toBe(LOGIN_URL);
    fireEvent.click(link);

    await waitFor(() => expect(mockRequestOpen).toHaveBeenCalledWith({ url: LOGIN_URL }));
    expect(mockFetchSubscribeLink).not.toHaveBeenCalled();
  });

  test('a sign-in page that fails to open surfaces an inline error and leaves the CTA in place', async () => {
    mockRequestOpen.mockRejectedValueOnce(new Error('blocked'));
    renderWithCanva(
      <ManageSubscriptionLink appName="Acme" route={{ via: 'loginPage', url: LOGIN_URL }} />,
    );
    fireEvent.click(screen.getByText('Manage Acme subscription'));

    expect(await screen.findByText("Couldn't open billing. Please try again.")).toBeTruthy();
    expect(screen.getByText('Manage Acme subscription')).toBeTruthy();
  });
});

describe('manageRoute', () => {
  test.for([
    // The owner opens the billing portal directly while billing works.
    ['the owner', 'you', true, LOGIN_URL, { via: 'subscribeLink' }],
    // A teammate signs in with the billing email; the portal session is the owner's.
    ['a teammate', 'teammate', true, LOGIN_URL, { via: 'loginPage', url: LOGIN_URL }],
    // Without a working Stripe key nobody can get a portal session: the sign-in page still works.
    [
      'the owner while billing is unavailable',
      'you',
      false,
      LOGIN_URL,
      { via: 'loginPage', url: LOGIN_URL },
    ],
    [
      'a teammate while billing is unavailable',
      'teammate',
      false,
      LOGIN_URL,
      { via: 'loginPage', url: LOGIN_URL },
    ],
    // No sign-in page: the minted link, as long as billing works.
    ['a teammate with no sign-in page', 'teammate', true, null, { via: 'subscribeLink' }],
    ['anyone with no known owner', null, true, null, { via: 'subscribeLink' }],
    ['the owner with neither', 'you', false, null, null],
    ['a teammate with neither', 'teammate', false, null, null],
  ] as const)('%s', ([, billingOwner, billingAvailable, portalLoginUrl, expected]) => {
    expect(manageRoute({ billingOwner, billingAvailable, portalLoginUrl })).toEqual(expected);
  });
});
