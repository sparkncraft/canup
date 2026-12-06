import { CanupError } from '@canup/contracts';

/**
 * True when the API turned a request away because of its per-key rate limit.
 * Other 429 errors (such as `APP_CONCURRENCY_EXCEEDED`) carry their own
 * message and are not rate limits. A 429 from a proxy without a JSON body
 * arrives as `TRANSPORT_ERROR` and counts as a rate limit.
 */
export function isRateLimitError(err: CanupError): boolean {
  return err.code === 'RATE_LIMITED' || (err.code === 'TRANSPORT_ERROR' && err.httpStatus === 429);
}

/**
 * A rate-limit {@link CanupError} (same `code`, `message` and `httpStatus`)
 * that also carries the response's `Retry-After` header, in seconds, when the
 * server sent one.
 */
export class RateLimitedError extends CanupError {
  readonly retryAfterSeconds?: number;

  constructor(apiError: CanupError, retryAfterSeconds?: number) {
    super(apiError.code, apiError.message, apiError.httpStatus);
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
