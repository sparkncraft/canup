import { describe, expect, test, vi } from 'vitest';
import { canvaBuildMode } from './build-mode.js';

describe('canvaBuildMode', () => {
  test.for(['production', 'development'] as const)(
    'is %s when the app was bundled for it',
    (nodeEnv) => {
      vi.stubEnv('NODE_ENV', nodeEnv);
      expect(canvaBuildMode()).toBe(nodeEnv);
    },
  );

  test.for([['test'], [undefined]] as const)('is unknown when NODE_ENV is %s', ([nodeEnv]) => {
    vi.stubEnv('NODE_ENV', nodeEnv);
    expect(canvaBuildMode()).toBeNull();
  });

  test('is unknown in a browser bundle that left `process` unreplaced', () => {
    // In a browser, reading `process` throws. Only `env` throws here, so the
    // test runner's own use of `process` keeps working.
    vi.stubGlobal(
      'process',
      new Proxy(process, {
        get: (target, key) => {
          if (key === 'env') throw new ReferenceError('process is not defined');
          return Reflect.get(target, key);
        },
      }),
    );
    expect(canvaBuildMode()).toBeNull();
  });
});
