import { DEFAULT_CANUP_URL, type StripeStatusResult } from '@canup/contracts';
import { CLI_COMMAND } from './command.js';

/** The CanUp site this CLI talks to: the dashboard's pages are under it. */
export function canupUrl(): string {
  return process.env.CANUP_URL ?? DEFAULT_CANUP_URL;
}

/** The dashboard page of an app's plans. */
export function plansPageUrl(appId: string): string {
  return `${canupUrl()}/apps/${appId}/plans`;
}

/** The dashboard page where an app connects Stripe and turns on real payments. */
export function stripePageUrl(appId: string): string {
  return `${canupUrl()}/apps/${appId}/config/stripe`;
}

/** Whether teams pay for real: `test` on a test key, `real` on a live key, `null` without a key. */
export function paymentsOf(
  status: Pick<StripeStatusResult, 'mode'> | null,
): 'test' | 'real' | null {
  if (status?.mode === 'live') return 'real';
  if (status?.mode === 'test') return 'test';
  return null;
}

/** The step that takes an app from test to real payments. */
export function turnOnRealPayments(appId: string): string {
  return `Turn on real payments in the dashboard: ${stripePageUrl(appId)}`;
}

/**
 * What the status commands say about payments, and the step to take, if any.
 * The key's mode alone would mislead in two cases, so they come first: a move
 * to real payments still running, and a key Stripe rejects. `null` without a key.
 */
export function paymentsReport(
  status: Pick<StripeStatusResult, 'mode' | 'state' | 'goLive'> | null,
  appId: string,
): { line: string; hint: string | null } | null {
  const payments = paymentsOf(status);
  if (status == null || payments == null) return null;
  if (status.goLive.state === 'in_progress') {
    const { created, total } = status.goLive;
    return {
      line: `Payments: moving to real payments, ${created} of ${total} plans and prices created. Nobody can pay for real until it finishes.`,
      hint: `Follow it in the dashboard: ${stripePageUrl(appId)}`,
    };
  }
  if (status.state === 'key_invalid') {
    return {
      line:
        payments === 'real'
          ? 'Payments: stopped. Stripe rejects your live key, so nobody can subscribe.'
          : 'Payments: stopped. Stripe rejects your test key, so nobody can try your plans.',
      hint: `Run \`${CLI_COMMAND} stripe connect\` with a working key.`,
    };
  }
  return payments === 'real'
    ? { line: 'Payments: real.', hint: null }
    : { line: 'Payments: test. Nobody can pay for real yet.', hint: turnOnRealPayments(appId) };
}
