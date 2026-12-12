import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output } from '#test/fixtures.js';
import { createPromptExitError } from '#test/mocks/cli.js';
import { RateLimitedError } from '../rate-limit.js';
import { reportApiError, reportPromptCancelled } from './api-errors.js';

vi.mock('./output.js', () => output);

const RATE_LIMIT_MESSAGE = 'Too many requests. Try again in 30 s.';

describe('reportPromptCancelled', () => {
  test('a prompt closed with Ctrl-C prints "Cancelled."', ({ output }) => {
    expect(reportPromptCancelled(createPromptExitError())).toBe(true);
    expect(output.error).toHaveBeenCalledWith('Cancelled.');
  });

  test.for([
    { name: 'a plain Error', err: new Error('boom') },
    { name: 'an API error', err: new CanupError('INTERNAL_ERROR', 'Server error', 500) },
    { name: 'a thrown string', err: 'ExitPromptError' },
  ])('returns false and prints nothing for $name', ({ err }, { output }) => {
    expect(reportPromptCancelled(err)).toBe(false);
    expect(output.error).not.toHaveBeenCalled();
  });
});

describe('reportApiError', () => {
  test('429 with a Retry-After header prints the header wait', ({ output }) => {
    const err = new RateLimitedError(new CanupError('RATE_LIMITED', RATE_LIMIT_MESSAGE, 429), 12);

    expect(reportApiError(err, 'app')).toBe(true);
    expect(output.error).toHaveBeenCalledWith('Too many requests.');
    expect(output.hint).toHaveBeenCalledWith('Try again in 12 s.');
  });

  test.for([
    {
      name: 'a rate-limit error without a Retry-After header',
      err: new RateLimitedError(new CanupError('RATE_LIMITED', RATE_LIMIT_MESSAGE, 429)),
    },
    {
      name: 'a RATE_LIMITED error without the header (the message is not parsed)',
      err: new CanupError('RATE_LIMITED', RATE_LIMIT_MESSAGE, 429),
    },
    {
      name: 'a proxy 429 without a JSON body',
      err: new CanupError('TRANSPORT_ERROR', 'Too Many Requests', 429),
    },
  ])('$name prints a hint without a number', ({ err }, { output }) => {
    expect(reportApiError(err, 'user')).toBe(true);
    expect(output.error).toHaveBeenCalledWith('Too many requests.');
    expect(output.hint).toHaveBeenCalledWith('Try again in a moment.');
  });

  test.for([
    { credential: 'user', expectedHint: 'Run `canup login`.' },
    { credential: 'app', expectedHint: 'Run `canup init` to create a new key for this project.' },
  ] as const)(
    '401 with the $credential key prints its hint',
    ({ credential, expectedHint }, { output }) => {
      const err = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);

      expect(reportApiError(err, credential)).toBe(true);
      expect(output.error).toHaveBeenCalledWith('Not authenticated.');
      expect(output.hint).toHaveBeenCalledWith(expectedHint);
    },
  );

  test.for([
    { name: 'a 404 API error', err: new CanupError('ACTION_NOT_FOUND', 'Not found', 404) },
    { name: 'a 500 API error', err: new CanupError('INTERNAL_ERROR', 'Server error', 500) },
    { name: 'a network failure', err: new CanupError('TRANSPORT_ERROR', 'fetch failed') },
    {
      name: 'a 429 that is not a rate limit',
      err: new CanupError('APP_CONCURRENCY_EXCEEDED', 'Too many concurrent runs', 429),
    },
    { name: 'a plain Error', err: new Error('boom') },
  ])('returns false and prints nothing for $name', ({ err }, { output }) => {
    expect(reportApiError(err, 'app')).toBe(false);
    expect(output.error).not.toHaveBeenCalled();
    expect(output.hint).not.toHaveBeenCalled();
  });
});
