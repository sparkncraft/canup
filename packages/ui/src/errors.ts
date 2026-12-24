import {
  CanupError as ContractsCanupError,
  isCanupError as isContractsCanupError,
} from '@canup/contracts';

/**
 * What went wrong, for the errors an app can get from CanUp. Each is explained
 * at https://canup.link/docs/reference/errors#codes.
 */
export type CanupErrorCode =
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
  | 'TRANSPORT_ERROR';

/** An error from CanUp. Tell it apart from other errors with `isCanupError()`. */
export interface CanupError extends Error {
  readonly name: 'CanupError';
  /** What happened. Treat a code you don't know like any other failure. */
  readonly code: CanupErrorCode | (string & {});
  /** What happened, in English, for you. It isn't written for your users. */
  readonly message: string;
  /** The HTTP status of CanUp's answer, when there was one. */
  readonly httpStatus?: number;
}

/** Builds a `CanupError`, such as a stand-in for a failed run in your tests. */
export const CanupError: new (
  code: CanupErrorCode | (string & {}),
  message: string,
  httpStatus?: number,
) => CanupError = ContractsCanupError;

/** True for an error from CanUp, even from a second copy of this package in the bundle. */
export const isCanupError: (error: unknown) => error is CanupError = isContractsCanupError;
