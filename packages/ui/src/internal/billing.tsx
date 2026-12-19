import { Link, Text } from '@canva/app-ui-kit';
import { useCallback, useState } from 'react';
import { getPlatformInfo, requestOpenExternalUrl } from '@canva/platform';
import { useIntl } from './i18n/use-intl.js';
import { billingMessages, creditsMessages, subscriptionMessages } from './i18n/messages.js';
import { fetchSubscribeLink, getBaseUrl } from './api-client.js';
import type { Customer } from '@canup/contracts';

let minting = false;

/**
 * Mint a fresh subscribe/portal link and open it externally. The server returns
 * a checkout URL or a billing-portal URL based on the user's state, so every CTA
 * (buy credits / subscribe / manage) funnels through here and differs only in
 * copy — except "manage" for a user sent to the portal's sign-in page (see
 * {@link manageRoute}). The link is minted at click time — never cached on render — so its
 * short-lived token is always fresh. A module-level guard drops a second click
 * while one mint is in flight; Canva renders its own external-link consent, so
 * no in-app spinner is needed. Throws on failure so the caller can surface it.
 */
async function openBilling(): Promise<void> {
  if (minting) return;
  minting = true;
  try {
    const { url } = await fetchSubscribeLink();
    await requestOpenExternalUrl({ url });
  } finally {
    minting = false;
  }
}

/**
 * A payments-gated billing link. Surfaces that forbid external payment flows
 * (`canAcceptPayments === false`, e.g. iOS) disallow payment call-to-actions,
 * so there the link gives way to a line asking the user to open the app in a
 * web browser, as Canva's external payment links guide requires. If a click
 * fails to mint or open, an inline error appears and the link stays put for a
 * retry.
 *
 * Without `url` a click mints a fresh subscribe/portal link; with it, the click
 * opens that fixed page.
 */
function BillingLink({ label, url }: { label: string; url?: string }) {
  const intl = useIntl();
  const [failed, setFailed] = useState(false);

  // Sync handler (returns void) so it matches Link's `requestOpenExternalUrl`
  // signature; the open runs fire-and-forget and surfaces failures inline.
  const handleOpen = useCallback(() => {
    setFailed(false);
    const opening = url ? requestOpenExternalUrl({ url }) : openBilling();
    opening.catch(() => {
      setFailed(true);
    });
  }, [url]);

  if (!getPlatformInfo().canAcceptPayments) {
    return <Text size="small">{intl.formatMessage(billingMessages.openInBrowser)}</Text>;
  }

  return (
    <>
      <Link href={url ?? getBaseUrl()} requestOpenExternalUrl={handleOpen}>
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
export function BuyCreditsLink({ appName }: { appName: string }) {
  const intl = useIntl();
  return <BillingLink label={intl.formatMessage(creditsMessages.buy, { appName })} />;
}

/** "Subscribe to {app}" — the freemium / not-subscribed upgrade CTA. */
export function SubscribeLink({ appName }: { appName: string }) {
  const intl = useIntl();
  return <BillingLink label={intl.formatMessage(subscriptionMessages.subscribe, { appName })} />;
}

/**
 * Where "Manage subscription" takes this user: a link minted at click time,
 * which opens the billing portal for the subscription's owner, or the portal's
 * sign-in page, where whoever holds the billing email signs in.
 */
export type ManageRoute = { via: 'subscribeLink' } | { via: 'loginPage'; url: string };

/**
 * How this user manages the brand's subscription, or `null` when they can't
 * from the app. The owner opens the portal directly while billing is available;
 * a teammate, or anyone while billing is unavailable (no working Stripe key to
 * open a portal session with), gets the sign-in page instead. Without a
 * sign-in page, the minted link remains while billing is available.
 */
export function manageRoute({
  billingOwner,
  billingAvailable,
  portalLoginUrl,
}: Pick<Customer, 'billingOwner' | 'billingAvailable' | 'portalLoginUrl'>): ManageRoute | null {
  if (billingAvailable && billingOwner === 'you') return { via: 'subscribeLink' };
  if (portalLoginUrl != null) return { via: 'loginPage', url: portalLoginUrl };
  return billingAvailable ? { via: 'subscribeLink' } : null;
}

/** "Manage {app} subscription" — opens the billing portal, or its sign-in page. */
export function ManageSubscriptionLink({
  appName,
  route,
}: {
  appName: string;
  route: ManageRoute;
}) {
  const intl = useIntl();
  return (
    <BillingLink
      label={intl.formatMessage(subscriptionMessages.manage, { appName })}
      url={route.via === 'loginPage' ? route.url : undefined}
    />
  );
}
