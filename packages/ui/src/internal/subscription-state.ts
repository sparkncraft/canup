import { useEffect, useRef, useState } from 'react';
import type { Customer, CustomerSubscriptionStatus } from '@canup/contracts';
import { queryClient, customerKey, allCreditsKey } from './query.js';

/** The longest delay a timer takes: a later moment is waited for in steps. */
const MAX_TIMER_DELAY_MS = 2_147_483_647;

/**
 * True while a past-due subscription's grace runs, so the user keeps the paid
 * plan. Without a grace end there is none: the plan is already gone.
 */
function graceRuns(graceEndsAt: string | null): boolean {
  return graceEndsAt != null && Date.now() < Date.parse(graceEndsAt);
}

/**
 * The status the user is in now. Once a past-due subscription's grace has
 * ended the user is on the free plan until the payment succeeds: on hold, as an
 * unpaid one.
 */
export function currentStatus(customer: Customer): CustomerSubscriptionStatus {
  const { subscriptionStatus, graceEndsAt } = customer;
  return subscriptionStatus === 'past_due' && !graceRuns(graceEndsAt)
    ? 'unpaid'
    : subscriptionStatus;
}

/** True while the team has its paid plan: active, on a trial, or past due within its grace. */
export function hasPaidPlan(status: CustomerSubscriptionStatus): boolean {
  return status === 'active' || status === 'trialing' || status === 'past_due';
}

/**
 * How long after `graceEndsAt` the subscription and credits load again. A
 * device clock a few seconds ahead of CanUp's would otherwise ask while CanUp
 * still grants the paid plan, and keep its credits until the next reload.
 */
export const GRACE_END_RELOAD_DELAY_MS = 10_000;

/**
 * Renders again when a past-due subscription's grace runs out, so the status
 * turns unpaid at once, and a moment later loads the subscription and every
 * action's credits again for the plan the user is on then: CanUp sends no
 * event for that moment.
 */
export function useGraceEnd(customer: Customer | null): void {
  const at = customer?.subscriptionStatus === 'past_due' ? customer.graceEndsAt : null;
  const [, setNow] = useState(0);
  const reloadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (at == null || reloadedFor.current === at) return;
    const end = Date.parse(at);
    if (Number.isNaN(end)) return;
    const reloadAt = end + GRACE_END_RELOAD_DELAY_MS;
    // Loaded after that moment already, as when the app opens later: nothing to reload.
    if (Date.now() >= reloadAt) return;
    // The next moment to act on: the end itself, to render, then the reload.
    const next = Date.now() < end ? end : reloadAt;
    const timer = setTimeout(
      () => {
        setNow(Date.now());
        if (Date.now() >= reloadAt) {
          reloadedFor.current = at;
          void queryClient.invalidateQueries({ queryKey: customerKey() });
          void queryClient.invalidateQueries({ queryKey: allCreditsKey() });
        }
      },
      Math.min(Math.max(next - Date.now() + 1, 0), MAX_TIMER_DELAY_MS),
    );
    return () => {
      clearTimeout(timer);
    };
  });
}
