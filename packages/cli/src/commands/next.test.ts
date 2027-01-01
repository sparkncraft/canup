import { Command } from 'commander';
import { describe, expect, vi } from 'vitest';
import { CanupError } from '@canup/contracts';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  test as baseTest,
  actionsDiscovery,
  client,
  output,
  projectConfig,
  tokenStore,
} from '#test/fixtures.js';
import { CanupClient } from '../api-client.js';
import type { AppSource } from '../lib/app-source.js';
import { registerNextCommand } from './next.js';

const mocks = vi.hoisted(() => ({
  readBackgroundLogin: vi.fn(),
  backgroundLoginLink: vi.fn(),
  detectCanvaAppId: vi.fn(),
  ensureProjectKey: vi.fn(),
  missingUiCommand: vi.fn(),
  registerOrFindApp: vi.fn(),
  setUpFolder: vi.fn(),
  readAppSource: vi.fn(),
}));
vi.mock('../auth/background-login.js', () => ({
  readBackgroundLogin: mocks.readBackgroundLogin,
  backgroundLoginLink: mocks.backgroundLoginLink,
}));
vi.mock('./init.js', () => ({
  detectCanvaAppId: mocks.detectCanvaAppId,
  ensureProjectKey: mocks.ensureProjectKey,
  missingUiCommand: mocks.missingUiCommand,
  registerOrFindApp: mocks.registerOrFindApp,
  setUpFolder: mocks.setUpFolder,
  REFUSED_APP_CODES: new Set(['APP_OWNERSHIP_CONFLICT']),
}));
vi.mock('../lib/app-source.js', () => ({ readAppSource: mocks.readAppSource }));
vi.mock('../auth/token-store.js', () => tokenStore);
vi.mock('../config/project-config.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../config/project-config.js')>()),
  ...projectConfig,
}));
vi.mock('../config/actions-discovery.js', () => actionsDiscovery);
vi.mock('../ui/output.js', () => output);
vi.mock('../api-client.js', () => ({
  CanupClient: vi.fn(function () {
    return client;
  }),
}));

const APP_ID = 'AAHtest';
const LINK = 'https://canup.link/cli/login?port=1';
const PROJECT = { config: { appId: APP_ID }, projectRoot: '/app', canupDir: '/app/canup' };
const CREDENTIALS = { userKey: 'key', keyId: 'id' };
const DONE: AppSource = {
  usedActions: ['add'],
  unknownActions: [],
  showsSubscription: true,
  filesWithButtons: [],
};

const EMPTY: AppSource = {
  usedActions: [],
  unknownActions: [],
  showsSubscription: false,
  filesWithButtons: [],
};

/** A folder with a Canva app, signed out and not linked, unless a test says otherwise. */
const test = baseTest.extend(
  'run',
  { auto: true },
  async ({ processMocks, client: c }, { onCleanup }) => {
    const dir = mkdtempSync(join(tmpdir(), 'canup-next-'));
    writeFileSync(join(dir, 'package.json'), '{}');
    vi.spyOn(process, 'cwd').mockReturnValue(dir);
    onCleanup(() => {
      rmSync(dir, { recursive: true, force: true });
    });
    vi.stubEnv('CANUP_API_KEY', undefined);
    vi.stubEnv('CANUP_URL', undefined);
    vi.mocked(CanupClient).mockImplementation(function () {
      return c as unknown as CanupClient;
    });
    tokenStore.loadCredentials.mockReturnValue(null);
    tokenStore.loadApiKey.mockReturnValue(null);
    projectConfig.loadProjectConfig.mockReturnValue(null);
    actionsDiscovery.discoverActions.mockReturnValue([]);
    mocks.detectCanvaAppId.mockReturnValue(APP_ID);
    mocks.missingUiCommand.mockReturnValue(null);
    mocks.readAppSource.mockReturnValue(EMPTY);
    mocks.readBackgroundLogin.mockReturnValue(null);
    mocks.backgroundLoginLink.mockResolvedValue(LINK);
    return async (...args: string[]): Promise<string> => {
      const program = new Command();
      registerNextCommand(program);
      await program.parseAsync(['next', ...args], { from: 'user' });
      return processMocks.log.mock.calls.flat().join('\n');
    };
  },
);

/** An app that is linked, with these actions on CanUp. */
function linked(slugs: string[], stripe: object = { mode: null, state: 'not_connected' }): void {
  projectConfig.loadProjectConfig.mockReturnValue(PROJECT);
  tokenStore.loadApiKey.mockReturnValue('app_key');
  client.listActions.mockResolvedValue(slugs.map((slug) => ({ slug })) as never);
  client.stripeStatus.mockResolvedValue(stripe as never);
}

describe('before the app is linked', () => {
  test('without an agreed name it asks for a plan, and starts nothing', async ({ run }) => {
    const text = await run();

    expect(text).toContain('STEP 1 of 5: agree on the plan');
    expect(text).toContain(
      'WHEN THEY AGREE, OR IF THEY ALREADY DID, RUN: npx @canup/cli next --name "<the name they agreed to>"',
    );
    expect(mocks.backgroundLoginLink).not.toHaveBeenCalled();
  });

  test('someone already signed in still agrees on the plan first', async ({ run }) => {
    tokenStore.loadCredentials.mockReturnValue(CREDENTIALS);

    expect(await run()).toContain('STEP 1 of 5');
    expect(mocks.registerOrFindApp).not.toHaveBeenCalled();
  });

  test('with the name it gives the sign-in link and the command for after', async ({ run }) => {
    const text = await run('--name', 'My App');

    expect(text).toContain('STEP 2 of 5: sign in to CanUp\nWHO: the person');
    expect(text).toContain(`click Authorize:\n  ${LINK}\n`);
    expect(text).toContain(`WHEN THEY SAY IT'S DONE, RUN: npx @canup/cli next --name "My App"`);
  });

  test.for([
    ['$HOME', `'$HOME'`],
    [`Bob's \`x\``, `'Bob'\\''s \`x\`'`],
  ])('a name the shell would read into, %s, is quoted', async ([name, quoted], { run }) => {
    expect(await run('--name', name)).toContain(`next --name ${quoted}`);
  });

  test('run again too early, it repeats the same link', async ({ run }) => {
    mocks.readBackgroundLogin.mockReturnValue({ state: 'waiting', url: LINK });

    const text = await run('--name', 'My App');

    expect(text).toContain("the person hasn't clicked Authorize");
    expect(text).toContain(LINK);
  });

  test('after a cancelled sign-in it says so and gives a new link', async ({ run }) => {
    mocks.readBackgroundLogin.mockReturnValue({ state: 'failed', reason: 'Login cancelled.' });

    const text = await run('--name', 'My App');

    expect(text).toContain('The last sign-in stopped: Login cancelled.');
    expect(text).toContain(LINK);
  });

  test('once signed in it links the app without a question and goes on', async ({
    run,
    output: o,
  }) => {
    tokenStore.loadCredentials.mockReturnValue(CREDENTIALS);
    client.getMe.mockResolvedValue({ email: 'dev@example.test' } as never);
    mocks.registerOrFindApp.mockResolvedValue({ id: APP_ID, name: 'My App' });
    mocks.setUpFolder.mockImplementation(async () => {
      linked([]);
    });

    const text = await run('--name', 'My App');

    expect(mocks.registerOrFindApp).toHaveBeenCalledWith(client, APP_ID, 'My App', {
      agreed: true,
    });
    expect(o.success).toHaveBeenCalledWith(
      'Signed in as dev@example.test, and My App is linked to CanUp.',
    );
    expect(text).toContain('STEP 3 of 5');
  });

  test.for([
    ['there is no app ID', null, 'No Canva App ID found.'],
    ['the app ID is wrong', 'not an id!', 'CANVA_APP_ID in .env:'],
  ] as const)('stops first when %s', async ([, id, message], { run, output: o, processMocks }) => {
    mocks.detectCanvaAppId.mockReturnValue(id);

    await run('--name', 'My App');

    expect(o.error).toHaveBeenCalledWith(expect.stringContaining(message));
    expect(processMocks.exit).toHaveBeenCalledWith(2);
    expect(mocks.backgroundLoginLink).not.toHaveBeenCalled();
  });

  test("reports another account's app in CanUp's words", async ({ run, output: o }) => {
    tokenStore.loadCredentials.mockReturnValue(CREDENTIALS);
    mocks.registerOrFindApp.mockRejectedValue(
      new CanupError('APP_OWNERSHIP_CONFLICT', 'Another account has it.', 409),
    );
    client.getMe.mockResolvedValue({ email: 'dev@example.test' } as never);

    await run('--name', 'My App');

    expect(o.error).toHaveBeenCalledExactlyOnceWith('Another account has it.');
  });

  test('a sign-in that cannot start says why', async ({ run, output: o, processMocks }) => {
    mocks.backgroundLoginLink.mockRejectedValue(new Error('No sandbox.'));

    await run('--name', 'My App');

    expect(o.error).toHaveBeenCalledWith('No sandbox.');
    expect(processMocks.exit).toHaveBeenCalledWith(1);
  });
});

describe('on a computer without the key of a linked app', () => {
  test('an app the account does not have is agreed on before it is registered', async ({ run }) => {
    projectConfig.loadProjectConfig.mockReturnValue(PROJECT);
    tokenStore.loadCredentials.mockReturnValue(CREDENTIALS);
    client.listApps.mockResolvedValue([]);

    expect(await run()).toContain('STEP 1 of 5');
    expect(mocks.ensureProjectKey).not.toHaveBeenCalled();
  });

  test('signed out, it gives the link', async ({ run }) => {
    projectConfig.loadProjectConfig.mockReturnValue(PROJECT);

    const text = await run();

    expect(text).toContain('STEP 2 of 5');
    expect(text).toContain("WHEN THEY SAY IT'S DONE, RUN: npx @canup/cli next");
  });

  test('signed in, it makes the key and goes on', async ({ run }) => {
    projectConfig.loadProjectConfig.mockReturnValue(PROJECT);
    tokenStore.loadCredentials.mockReturnValue(CREDENTIALS);
    client.listApps.mockResolvedValue([{ id: APP_ID }] as never);
    mocks.ensureProjectKey.mockImplementation(async () => {
      linked([]);
    });

    expect(await run()).toContain('STEP 3 of 5');
    expect(mocks.ensureProjectKey).toHaveBeenCalledWith(PROJECT, undefined, { agreed: true });
  });
});

describe('once the app is linked', () => {
  test('without @canup/ui it says how to install it before anything else', async ({ run }) => {
    linked(['add']);
    mocks.missingUiCommand.mockReturnValue('npm install @canup/ui');

    expect(await run()).toContain('RUN: npm install @canup/ui\nTHEN RUN: npx @canup/cli next');
  });

  test('code the app uses is deployed first, whatever other actions CanUp has', async ({ run }) => {
    linked(['old']);
    actionsDiscovery.discoverActions.mockReturnValue([{ name: 'unused' }, { name: 'resize' }]);
    mocks.readAppSource.mockReturnValue({ ...EMPTY, unknownActions: ['resize'] });

    expect(await run()).toContain('RUN: npx @canup/cli deploy resize');
  });

  test('a Stripe check that fails is an error, never "connect a test key"', async ({
    run,
    output: o,
  }) => {
    linked(['add']);
    client.stripeStatus.mockRejectedValue(new Error('CanUp is down.'));

    expect(await run()).toBe('');
    expect(o.error).toHaveBeenCalledWith('CanUp is down.');
  });

  test('code written but not deployed waits for the person', async ({ run }) => {
    linked([]);
    actionsDiscovery.discoverActions.mockReturnValue([{ name: 'resize' }]);

    const text = await run();

    expect(text).toContain('WHEN THEY AGREE, RUN: npx @canup/cli deploy resize');
  });

  test('without the button it shows the code for it, and what is missing', async ({ run }) => {
    linked(['add']);
    mocks.readAppSource.mockReturnValue({
      usedActions: [],
      unknownActions: ['ad'],
      showsSubscription: false,
      filesWithButtons: ['src/app.tsx'],
    });

    const text = await run();

    expect(text).toContain('STEP 4 of 5');
    expect(text).toContain('"ad", which CanUp doesn\'t have. It has: add.');
    expect(text).toContain("<SubscriptionStatus /> isn't in the app yet");
    expect(text).toContain('<ActionButton action="add" onSuccess={theOldOnClick}');
    expect(text).toContain('Files with buttons: src/app.tsx');
  });

  test.for([
    ['not connected', { mode: null, state: 'not_connected' }, true],
    ['rejected by Stripe', { mode: 'test', state: 'key_invalid' }, true],
    ['connected', { mode: 'test', state: 'healthy' }, false],
  ] as const)(
    'with Stripe %s the last step has the links the person needs',
    async ([, stripe, connects], { run }) => {
      linked(['add'], stripe);
      mocks.readAppSource.mockReturnValue(DONE);

      const text = await run();

      expect(text).toContain('STEP 5 of 5');
      expect(text.includes(`https://canup.link/apps/${APP_ID}/config/stripe`)).toBe(connects);
      expect(text).toContain(`https://canup.link/apps/${APP_ID}/plans`);
    },
  );

  test('with real payments on it never sends a test card', async ({ run, output: o }) => {
    linked(['add'], { mode: 'live', state: 'healthy' });
    mocks.readAppSource.mockReturnValue(DONE);

    expect(await run()).not.toContain('4242');
    expect(o.success).toHaveBeenCalledWith(expect.stringContaining('payments are real'));
  });
});
