import { describe, expect, test, vi } from 'vitest';
import {
  APP_NAME_MAX_LENGTH,
  CANVA_APP_ID_MAX_LENGTH,
  appNameProblem,
  canvaAppIdFrom,
  canvaAppIdProblem,
  isUnknownToCanva,
} from './canva-app.js';

describe('canvaAppIdFrom', () => {
  test.for([
    ['AAGxyz123', 'AAGxyz123'],
    ['  AAGxyz123 ', 'AAGxyz123'],
    ['https://www.canva.com/developers/apps/AAGxyz123', 'AAGxyz123'],
    ['https://www.canva.com/developers/app/AAGxyz123/configuration', 'AAGxyz123'],
    ['www.canva.com/developers/apps/AAG-x_1?tab=1', 'AAG-x_1'],
    ['https://example.com/AAGxyz123', 'https://example.com/AAGxyz123'],
  ] as const)('%s gives %s', ([given, id]) => {
    expect(canvaAppIdFrom(given)).toBe(id);
  });
});

describe('canvaAppIdProblem', () => {
  test.for(['AAGxyz123', 'a', 'A'.repeat(CANVA_APP_ID_MAX_LENGTH), 'AAG-x_1'])(
    '%s is accepted',
    (id) => {
      expect(canvaAppIdProblem(id)).toBeNull();
    },
  );

  test('an empty ID asks for one', () => {
    expect(canvaAppIdProblem('')).toBe(
      "Enter your app's Canva App ID, or paste the address of its page in the Developer Portal.",
    );
  });

  test.for(['A'.repeat(CANVA_APP_ID_MAX_LENGTH + 1), 'AAG xyz', 'https://example.com/AAG'])(
    '%s is refused, saying what an ID looks like',
    (id) => {
      expect(canvaAppIdProblem(id)).toBe(
        `"${id}" is not a Canva App ID: it has 1 to ${CANVA_APP_ID_MAX_LENGTH} letters, digits, hyphens or underscores. Copy it from Canva's Developer Portal, under Your apps, or paste the address of the app's page.`,
      );
    },
  );
});

describe('appNameProblem', () => {
  test.for([
    ['My App', null],
    ['x'.repeat(APP_NAME_MAX_LENGTH), null],
    ['   ', 'Enter a name for the app.'],
    [
      'x'.repeat(APP_NAME_MAX_LENGTH + 1),
      `An app name can have at most ${APP_NAME_MAX_LENGTH} characters; this one has ${APP_NAME_MAX_LENGTH + 1}.`,
    ],
  ] as const)('%s', ([name, problem]) => {
    expect(appNameProblem(name)).toBe(problem);
  });
});

describe('isUnknownToCanva', () => {
  test.for([
    [404, true],
    [200, false],
    [500, false],
  ] as const)('Canva answering %i means unknown: %s', async ([status, unknown]) => {
    vi.stubEnv('CANVA_JWKS_URL', undefined);
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await isUnknownToCanva('AAG x')).toBe(unknown);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.canva.com/rest/v1/apps/AAG%20x/jwks',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  test('CANVA_JWKS_URL sets the address Canva is asked at, for tests that stand in for it', async () => {
    vi.stubEnv('CANVA_JWKS_URL', 'http://127.0.0.1:4100');
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 404 })));
    vi.stubGlobal('fetch', fetchMock);

    expect(await isUnknownToCanva('AAGxyz123')).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:4100/rest/v1/apps/AAGxyz123/jwks',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  test('when Canva cannot be reached, the ID is taken as good', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('fetch failed'))),
    );

    expect(await isUnknownToCanva('AAGxyz123')).toBe(false);
  });
});
