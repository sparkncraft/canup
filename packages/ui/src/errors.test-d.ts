import { describe, expectTypeOf, test } from 'vitest';
import type {
  ActionButtonProps,
  CanupError,
  CanupErrorCode,
  UseActionResult,
  UseCreditsResult,
  UseSubscriptionResult,
} from './index.js';

describe('CanupError types', () => {
  // The codes the docs list for an app: the server's own codes for the
  // dashboard and the CLI are left out, so the editor offers only these.
  test('CanupErrorCode is the codes an app can receive', () => {
    expectTypeOf<CanupErrorCode>().toEqualTypeOf<
      | 'SCRIPT_ERROR'
      | 'TIMEOUT_ERROR'
      | 'PLATFORM_ERROR'
      | 'CREDITS_EXHAUSTED'
      | 'RATE_LIMITED'
      | 'APP_CONCURRENCY_EXCEEDED'
      | 'APP_MONTHLY_CAP_EXCEEDED'
      | 'RESOURCE_BUSY'
      | 'ACTION_NOT_FOUND'
      | 'APP_NOT_FOUND'
      | 'UNAUTHENTICATED'
      | 'BILLING_UNAVAILABLE'
      | 'VALIDATION_ERROR'
      | 'PAYLOAD_TOO_LARGE'
      | 'INTERNAL_ERROR'
      | 'TRANSPORT_ERROR'
    >();
  });

  // A code CanUp adds later still reaches the app, as the docs say to treat it
  // like any other failure.
  test('code takes the codes above and any other string', () => {
    expectTypeOf<CanupError['code']>().toEqualTypeOf<CanupErrorCode | (string & {})>();
  });

  test('every error the hooks and the button give is this CanupError', () => {
    expectTypeOf<UseActionResult['error']>().toEqualTypeOf<CanupError | null>();
    expectTypeOf<UseCreditsResult['error']>().toEqualTypeOf<CanupError | null>();
    expectTypeOf<UseSubscriptionResult['error']>().toEqualTypeOf<CanupError | null>();
    expectTypeOf<NonNullable<ActionButtonProps['onError']>>()
      .parameter(0)
      .toEqualTypeOf<CanupError>();
  });
});
