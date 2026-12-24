import { Link, Text } from '@canva/app-ui-kit';
import { useCallback, useState } from 'react';
import { getPlatformInfo, requestOpenExternalUrl } from '@canva/platform';
import { useIntl } from './i18n/use-intl.js';
import { billingMessages, creditsMessages, subscriptionMessages } from './i18n/messages.js';
import { fetchCustomer, fetchSubscribeLink, getBaseUrl } from './api-client.js';
import { queryClient, customerKey } from './query.js';
import { CanupError, toCanupError } from '@canup/contracts';
import type { Customer, CustomerSubscriptionStatus } from '@canup/contracts';

/**
 * Statuses of a subscription the end-user still holds, and manages in the
 * billing portal rather than buying another: a paid one, or one paused or
 * unpaid that they resume there.
 */
const HELD_STATUSES: ReadonlySet<CustomerSubscriptionStatus> = new Set([
  'active',
  'trialing',
  'past_due',
  'paused',
  'unpaid',
]);

/** True when the end-user holds a subscription they manage rather than buy. */
export const holdsSubscription = (status: CustomerSubscriptionStatus): boolean =>
  HELD_STATUSES.has(status);

/**
 * Where this user's billing pages open: a link minted at click time, which
 * CanUp sends to the plans page or checkout (no subscription) or to the billing
 * portal (the subscription's owner); or the portal's sign-in page, where
 * whoever holds the billing email signs in.
 */
export type BillingRoute = { via: 'subscribeLink' } | { via: 'loginPage'; url: string };

/**
 * How this user manages the brand's subscription, or `null` when they can't
 * from the app. The owner opens the portal directly while billing is available;
 * anyone else (a teammate, or everyone when nobody in the brand is known as the
 * owner), and anyone while billing is unavailable (no working Stripe key to
 * open a portal session with), gets the sign-in page instead. Without a
 * sign-in page, the minted link remains while billing is available.
 */
export function manageRoute({
  billingOwner,
  billingAvailable,
  portalLoginUrl,
}: Pick<Customer, 'billingOwner' | 'billingAvailable' | 'portalLoginUrl'>): BillingRoute | null {
  if (billingAvailable && billingOwner === 'you') return { via: 'subscribeLink' };
  if (portalLoginUrl != null) return { via: 'loginPage', url: portalLoginUrl };
  return billingAvailable ? { via: 'subscribeLink' } : null;
}

/**
 * Where this user's billing opens, or `null` when there is nowhere to go: a
 * subscriber manages their subscription (see {@link manageRoute}); anyone else
 * subscribes, while the app's Stripe connection works.
 */
export function billingRoute(customer: Customer): BillingRoute | null {
  if (holdsSubscription(customer.subscriptionStatus)) return manageRoute(customer);
  return customer.billingAvailable ? { via: 'subscribeLink' } : null;
}

/**
 * True when this surface may open payment pages: Canva forbids external payment
 * flows where `canAcceptPayments` is false, such as its iOS app.
 */
export const paymentsAllowed = (): boolean => getPlatformInfo().canAcceptPayments;

let opening = false;

/**
 * Open a billing route externally. A minted link is minted at click time, never
 * cached on render, so its short-lived token is always fresh. A second call
 * while one is in flight is dropped; Canva renders its own external-link
 * consent, so no in-app spinner is needed. Rejects on failure.
 */
async function openRoute(route: BillingRoute): Promise<void> {
  if (opening) return;
  opening = true;
  try {
    const url = route.via === 'loginPage' ? route.url : (await fetchSubscribeLink()).url;
    await requestOpenExternalUrl({ url });
  } finally {
    opening = false;
  }
}

const rethrowAsCanupError = (err: unknown): never => {
  throw toCanupError(err);
};

/**
 * Open the billing page that fits this user: the plans page or checkout to
 * subscribe, or the Stripe billing portal to manage a subscription. Loads the
 * user's billing state first when no component has yet. A call while one is
 * opening is dropped. Rejects with a `CanupError`: code `BILLING_UNAVAILABLE`
 * when there is nothing to open here (`canOpenBilling` is false), or the
 * request's error when the page can't be opened.
 */
export async function openBilling(): Promise<void> {
  if (!paymentsAllowed()) {
    throw new CanupError(
      'BILLING_UNAVAILABLE',
      "Canva doesn't allow payment pages on this device (canAcceptPayments is false). Ask the user to open the app in a web browser.",
    );
  }
  const customer = await queryClient
    .ensureQueryData({ queryKey: customerKey(), queryFn: fetchCustomer })
    .catch(rethrowAsCanupError);
  const route = billingRoute(customer);
  if (!route) {
    throw new CanupError(
      'BILLING_UNAVAILABLE',
      "There is no billing page to open: the app's Stripe account isn't connected, or its key was rejected.",
    );
  }
  await openRoute(route).catch(rethrowAsCanupError);
}

/**
 * A payments-gated billing link. Surfaces that forbid external payment flows
 * (`canAcceptPayments === false`, e.g. iOS) disallow payment call-to-actions,
 * so there the link gives way to a line asking the user to open the app in a
 * web browser, as Canva's external payment links guide requires. If a click
 * fails to mint or open, an inline error appears and the link stays put for a
 * retry.
 */
function BillingLink({ label, route }: { label: string; route: BillingRoute }) {
  const intl = useIntl();
  const [failed, setFailed] = useState(false);

  // Sync handler (returns void) so it matches Link's `requestOpenExternalUrl`
  // signature; the open runs fire-and-forget and surfaces failures inline.
  const handleOpen = useCallback(() => {
    setFailed(false);
    openRoute(route).catch(() => {
      setFailed(true);
    });
  }, [route]);

  if (!paymentsAllowed()) {
    return <Text size="small">{intl.formatMessage(billingMessages.openInBrowser)}</Text>;
  }

  return (
    <>
      <Link
        href={route.via === 'loginPage' ? route.url : getBaseUrl()}
        requestOpenExternalUrl={handleOpen}
      >
        {label}
      </Link>
      {failed ? (
        <Text size="small" tone="critical">
          {intl.formatMessage(billingMessages.openFailed)}
        </Text>
      ) : null}
    </>
  );
}

/** "Get more {app} credits" — the exhausted-credits resolution CTA. */
export function BuyCreditsLink({ appName, route }: { appName: string; route: BillingRoute }) {
  const intl = useIntl();
  return <BillingLink label={intl.formatMessage(creditsMessages.buy, { appName })} route={route} />;
}

/** "Subscribe to {app}" — the freemium / not-subscribed upgrade CTA. */
export function SubscribeLink({ appName, route }: { appName: string; route: BillingRoute }) {
  const intl = useIntl();
  return (
    <BillingLink
      label={intl.formatMessage(subscriptionMessages.subscribe, { appName })}
      route={route}
    />
  );
}

/** "Manage {app} subscription" — opens the billing portal, or its sign-in page. */
export function ManageSubscriptionLink({
  appName,
  route,
}: {
  appName: string;
  route: BillingRoute;
}) {
  const intl = useIntl();
  return (
    <BillingLink
      label={intl.formatMessage(subscriptionMessages.manage, { appName })}
      route={route}
    />
  );
}
