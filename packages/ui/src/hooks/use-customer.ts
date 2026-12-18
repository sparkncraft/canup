import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryClient, customerKey } from '../internal/query.js';
import { fetchCustomer } from '../internal/api-client.js';
import { acquire } from '../internal/realtime.js';
import { type CanupError, toCanupError } from '@canup/contracts';
import type { Customer, CustomerSubscriptionStatus } from '@canup/contracts';

export interface UseCustomerResult {
  /** Canonical app name, for attributing every credit/plan/manage noun. */
  appName: string | null;
  /**
   * The user's standing: `active` | `trialing` | `past_due` (paid plan kept while
   * Stripe retries) | `paused` | `unpaid` (on the free plan until resumed) | `none`.
   */
  subscriptionStatus: CustomerSubscriptionStatus | null;
  /**
   * Display name of the plan the user is on (e.g. `Pro`), the free plan's name
   * when they have no paid plan; `null` only for an app with no plans.
   */
  planName: string | null;
  /** Cancel-at-period-end schedule, `null` when renewing normally or unsubscribed. */
  cancelAt: string | null;
  /** When the current trial ends, set only while `subscriptionStatus` is `trialing`. */
  trialEnd: string | null;
  /**
   * When a past-due subscription loses its plan unless a payment succeeds, set
   * only while `subscriptionStatus` is `past_due`.
   */
  graceEndsAt: string | null;
  /**
   * Who manages the subscription, as seen by this user: `you` for the member
   * who subscribed, `teammate` for every other member of the brand; `null` when
   * there's no subscription.
   */
  billingOwner: Customer['billingOwner'];
  /**
   * The subscription's billing email: the brand's, in full for every member;
   * `null` when there's no subscription.
   */
  billingEmail: string | null;
  /**
   * True when the app's Stripe key is connected and not rejected — gates the
   * subscribe CTA, and whether "Manage subscription" opens the billing portal
   * directly.
   */
  billingAvailable: boolean;
  /**
   * The billing portal's sign-in page, where anyone with the billing email signs
   * in; set while there's a subscription. "Manage subscription" opens it for a
   * teammate, and for everyone while billing is unavailable.
   */
  portalLoginUrl: string | null;
  loading: boolean;
  error: CanupError | null;
  refresh: () => void;
}

/**
 * Live per-brand customer resource: app-name attribution, subscription status,
 * trial/cancel schedule, and the `billingAvailable` CTA flag.
 *
 *  - Initial paint: one `GET /customer`.
 *  - Live updates: the shared SSE stream writes every `customer` event into this
 *    same cache key (see `realtime.ts`), so status / trial / cancel refresh on
 *    subscribe / customer.deleted / Stripe (dis)connect without a reload.
 *  - Safety nets (in `query.ts`): focus refetch + a 5-min visible-tab poll.
 *
 * Action-independent — one customer per brand, shared across every component.
 */
export function useCustomer(): UseCustomerResult {
  const {
    data,
    isLoading,
    error: queryError,
    refetch,
  } = useQuery({ queryKey: customerKey(), queryFn: fetchCustomer }, queryClient);

  // Keep the shared SSE connection open while this hook is mounted; the returned
  // release closes it when the last consumer unmounts.
  useEffect(acquire, []);

  const customer: Customer | null = data ?? null;
  const error = queryError ? toCanupError(queryError) : null;

  // The monetization components deliberately render nothing until the customer
  // resolves (no app name → no compliant, attributed surface). That makes a
  // failed fetch invisible, so surface it once for the developer to diagnose.
  const errorMessage = error?.message ?? null;
  useEffect(() => {
    if (errorMessage) {
      console.warn(
        `[canup] couldn't load the customer billing status — monetization components will render nothing until it loads: ${errorMessage}`,
      );
    }
  }, [errorMessage]);

  return {
    appName: customer?.appName ?? null,
    subscriptionStatus: customer?.subscriptionStatus ?? null,
    planName: customer?.planName ?? null,
    cancelAt: customer?.cancelAt ?? null,
    trialEnd: customer?.trialEnd ?? null,
    graceEndsAt: customer?.graceEndsAt ?? null,
    billingOwner: customer?.billingOwner ?? null,
    billingEmail: customer?.billingEmail ?? null,
    billingAvailable: customer?.billingAvailable ?? false,
    portalLoginUrl: customer?.portalLoginUrl ?? null,
    loading: isLoading,
    error,
    refresh: () => void refetch(),
  };
}
