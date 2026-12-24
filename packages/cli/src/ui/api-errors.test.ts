import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { test, output, projectConfig } from '#test/fixtures.js';
import { RateLimitedError } from '../rate-limit.js';
import { reportApiError } from './api-errors.js';

vi.mock('./output.js', () => output);
vi.mock('../config/project-config.js', () => projectConfig);

const RATE_LIMIT_MESSAGE = 'Too many requests. Try again in 30 s.';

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
    { credential: 'user', expectedHint: 'Run `npx @canup/cli login`.' },
    {
      credential: 'app',
      expectedHint: 'Run `npx @canup/cli init` to create a new key for this app.',
    },
  ] as const)(
    '401 with the $credential key prints its hint',
    ({ credential, expectedHint }, { output }) => {
      const err = new CanupError('UNAUTHENTICATED', 'Unauthorized', 401);

      expect(reportApiError(err, credential)).toBe(true);
      expect(output.error).toHaveBeenCalledWith('Not authenticated.');
      expect(output.hint).toHaveBeenCalledWith(expectedHint);
    },
  );

  // In CI the key comes from CANUP_API_KEY, and init can't run there: the
  // message names the variable and where a key for this app comes from.
  test.for([
    { name: 'a key CanUp rejects', err: new CanupError('UNAUTHENTICATED', 'Unauthorized', 401) },
    {
      name: 'a valid key of another app',
      err: new CanupError('APP_NOT_FOUND', "App 'AAFtest123' not found", 404),
    },
  ])('$name in CANUP_API_KEY names the variable and the app', ({ err }, { output }) => {
    vi.stubEnv('CANUP_API_KEY', 'cnup_from_ci');
    projectConfig.loadProjectConfig.mockReturnValue({
      config: { appId: 'AAFtest123' },
      projectRoot: '/project',
      canupDir: '/project/canup',
    });

    expect(reportApiError(err, 'app')).toBe(true);
    expect(output.error).toHaveBeenCalledExactlyOnceWith(
      "CANUP_API_KEY isn't a valid key for this app (AAFtest123).",
    );
    expect(output.hint).toHaveBeenCalledExactlyOnceWith(
      "Create one in your app's Config, API keys in the dashboard.",
    );
  });

  test('APP_NOT_FOUND with the key init stored is left to the command', ({ output }) => {
    vi.stubEnv('CANUP_API_KEY', undefined);
    const err = new CanupError('APP_NOT_FOUND', "App 'AAFtest123' not found", 404);

    expect(reportApiError(err, 'app')).toBe(false);
    expect(output.error).not.toHaveBeenCalled();
  });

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
