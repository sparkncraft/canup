import { useCustomer } from '../internal/customer.js';
import { billingRoute, openBilling, paymentsAllowed } from '../internal/billing.js';
import { currentStatus, hasPaidPlan, useGraceEnd } from '../internal/subscription-state.js';
import type { CanupError } from '../errors.js';

export interface UseSubscriptionResult {
  /** Your app's name, to name it in every line about credits and plans, as Canva asks. */
  appName: string | null;
  /**
   * The user's subscription: `active`, `trialing`, `past_due` (a payment
   * failed: the paid plan stays until `graceEndsAt`), `paused` or `unpaid` (on
   * the free plan until they resume or pay; a past-due subscription turns
   * `unpaid` when its grace ends), or `none`. `null` until it loads. To decide
   * what the user gets, read `hasPaidPlan`.
   */
  status: 'active' | 'trialing' | 'past_due' | 'paused' | 'unpaid' | 'none' | null;
  /**
   * True while the user's team has the paid plan: `active`, `trialing`, or
   * `past_due` before `graceEndsAt`. `false` until the subscription loads.
   */
  hasPaidPlan: boolean;
  /**
   * The name of the plan the user is on, such as `Pro`: the free plan's name
   * when they have no paid plan. `null` only for an app with no plans.
   */
  planName: string | null;
  /** When a canceled subscription ends; `null` while it renews. */
  endsAt: string | null;
  /** When the trial ends, while `status` is `trialing`. */
  trialEndsAt: string | null;
  /**
   * When the paid plan goes unless the failed payment goes through, while
   * `status` is `past_due`. Once it has passed, `status` is `unpaid` and
   * `planName` is the free plan's.
   */
  graceEndsAt: string | null;
  /** The email the subscription is under, the same for every member of the team; `null` without a subscription. */
  billingEmail: string | null;
  /**
   * True when `openBilling()` has a page to open here: the app's Stripe account
   * is connected, or the user has a subscription to manage, and Canva allows
   * payment pages on this device (not in its iOS app). `false` until the
   * subscription loads.
   */
  canOpenBilling: boolean;
  /**
   * Opens the billing page that fits this user, outside Canva: the plans page
   * or checkout to subscribe, the Stripe billing portal to manage a
   * subscription. Rejects with a `CanupError`: code `BILLING_UNAVAILABLE` when
   * there is no page to open (`canOpenBilling` is false once loaded), or the
   * request's error when the page can't be opened.
   */
  openBilling: () => Promise<void>;
  /** True until the subscription first loads. */
  loading: boolean;
  /** Why the subscription couldn't load; `null` once it has. */
  error: CanupError | null;
  /** Loads the subscription again. It also updates by itself when it changes in Stripe. */
  refetch: () => void;
}

/**
 * The user's subscription, live: its status and dates, the plan they are on,
 * and `openBilling()` to subscribe or manage it from your own button.
 * https://canup.link/docs/reference/hooks
 */
export function useSubscription(): UseSubscriptionResult {
  const { customer, loading, error, refetch } = useCustomer();
  useGraceEnd(customer);
  const status = customer == null ? null : currentStatus(customer);

  return {
    appName: customer?.appName ?? null,
    status,
    hasPaidPlan: status != null && hasPaidPlan(status),
    planName: customer?.planName ?? null,
    endsAt: customer?.cancelAt ?? null,
    trialEndsAt: customer?.trialEnd ?? null,
    graceEndsAt: customer?.graceEndsAt ?? null,
    billingEmail: customer?.billingEmail ?? null,
    canOpenBilling: customer != null && billingRoute(customer) != null && paymentsAllowed(),
    openBilling,
    loading,
    error,
    refetch,
  };
}
