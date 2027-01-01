import { EventEmitter } from 'node:events';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test as baseTest, vi } from 'vitest';
import {
  BACKGROUND_LOGIN_MINUTES,
  backgroundLoginLink,
  forgetBackgroundLogin,
  readBackgroundLogin,
  runBackgroundLogin,
  startBackgroundLogin,
  type BackgroundLogin,
} from './background-login.js';
import {
  LoginCancelledError,
  LoginNeedsBrowserError,
  LoginRefusedBySystemError,
} from './oauth-server.js';
import type { LoginOptions } from './perform-login.js';

const { mockHomedir, mockSpawn, mockPerformLogin, mockRefuseLoginInCi } = vi.hoisted(() => ({
  mockHomedir: vi.fn(),
  mockSpawn: vi.fn(),
  mockPerformLogin: vi.fn(),
  mockRefuseLoginInCi: vi.fn(),
}));
vi.mock('node:os', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:os')>()),
  homedir: mockHomedir,
}));
vi.mock('node:child_process', () => ({ spawn: mockSpawn }));
vi.mock('./perform-login.js', () => ({
  performLogin: mockPerformLogin,
  refuseLoginInCi: mockRefuseLoginInCi,
}));

const SITE = 'https://test.canup';
const URL = `${SITE}/cli/login?port=1`;
const STATE_FILE = 'background-login.json';
const OWNER_ONLY = 0o600;
const READ_ONLY = 0o500;
const READ_WRITE = 0o700;
const PERMISSION_BITS = 0o777;
const LATER = Date.now() + 60_000;
type Waiting = Extract<BackgroundLogin, { state: 'waiting' }>;
const waiting = (over: Partial<Waiting> = {}): BackgroundLogin => ({
  state: 'waiting',
  url: URL,
  pid: process.pid,
  site: SITE,
  expiresAt: LATER,
  ...over,
});

const test = baseTest
  .extend('canupDir', { auto: true }, async ({}, { onCleanup }) => {
    const home = mkdtempSync(join(tmpdir(), 'canup-home-'));
    mockHomedir.mockReturnValue(home);
    vi.stubEnv('CANUP_URL', SITE);
    onCleanup(() => {
      rmSync(home, { recursive: true, force: true });
    });
    return join(home, '.canup');
  })
  .extend('save', ({ canupDir }) => (login: BackgroundLogin) => {
    mkdirSync(canupDir, { recursive: true });
    writeFileSync(join(canupDir, STATE_FILE), JSON.stringify(login));
  });

/** The background process, which does `work` as soon as it starts. */
function spawned(work: (child: EventEmitter) => void): void {
  mockSpawn.mockImplementation(() => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() });
    queueMicrotask(() => {
      work(child);
    });
    return child;
  });
}

describe('readBackgroundLogin', () => {
  test('is null without one', () => {
    expect(readBackgroundLogin()).toBeNull();
  });

  test('gives the link of one still waiting', ({ save }) => {
    save(waiting());
    expect(readBackgroundLogin()).toEqual(waiting());
  });

  test('is null for another CanUp site', ({ save }) => {
    save(waiting({ site: 'https://other.canup' }));
    expect(readBackgroundLogin()).toBeNull();
  });

  // Otherwise a dead link would be handed out again and again.
  test.for([
    ['its process is gone', { pid: 2 ** 30 }, 'something on this computer ended it'],
    ['its time has passed, whatever runs under its number now', { expiresAt: 0 }, '60 minutes'],
  ] as const)('has failed when %s', ([, over, reason], { save }) => {
    save(waiting(over));
    expect(readBackgroundLogin()).toEqual({
      state: 'failed',
      reason: expect.stringContaining(reason) as string,
    });
  });

  test('a system that hides the process does not make it look gone', ({ save }) => {
    vi.spyOn(process, 'kill').mockImplementation(() => {
      throw Object.assign(new Error('kill EPERM'), { code: 'EPERM' });
    });
    save(waiting());
    expect(readBackgroundLogin()).toMatchObject({ state: 'waiting' });
  });
});

describe('startBackgroundLogin', () => {
  test('starts a process of its own and returns its link', async ({ save }) => {
    spawned(() => {
      save(waiting());
    });

    await expect(startBackgroundLogin()).resolves.toBe(URL);
    expect(mockSpawn).toHaveBeenCalledExactlyOnceWith(
      process.execPath,
      [process.argv[1], 'login', '--background'],
      { detached: true, stdio: 'ignore', windowsHide: true },
    );
  });

  test('says why it failed, not why an earlier one did', async ({ save }) => {
    save({ state: 'failed', reason: 'old' });
    spawned(() => {
      save({ state: 'failed', reason: 'new' });
    });
    await expect(startBackgroundLogin()).rejects.toThrow('new');
  });

  test('does not wait for a process that ended without a word', async () => {
    spawned((child) => child.emit('exit', 1));
    await expect(startBackgroundLogin()).rejects.toThrow("The sign-in couldn't start.");
  });

  test('explains a sandbox that lets nothing be written, before it starts anything', async ({
    canupDir,
  }) => {
    mkdirSync(canupDir);
    chmodSync(canupDir, READ_ONLY);

    await expect(startBackgroundLogin()).rejects.toThrow(LoginRefusedBySystemError);
    expect(mockSpawn).not.toHaveBeenCalled();
    chmodSync(canupDir, READ_WRITE);
  });

  test('starts nothing in a CI run', async () => {
    mockRefuseLoginInCi.mockImplementation(() => {
      throw new LoginNeedsBrowserError();
    });
    await expect(startBackgroundLogin()).rejects.toThrow(LoginNeedsBrowserError);
    expect(mockSpawn).not.toHaveBeenCalled();
  });
});

describe('backgroundLoginLink', () => {
  test('is the link already waiting, so the person never has two', async ({ save }) => {
    save(waiting());
    await expect(backgroundLoginLink()).resolves.toBe(URL);
    expect(mockSpawn).not.toHaveBeenCalled();
  });

  test('is that of the login another command is starting', async ({ canupDir, save }) => {
    mkdirSync(canupDir);
    writeFileSync(
      join(canupDir, STATE_FILE),
      JSON.stringify({ state: 'starting', since: Date.now() }),
    );
    const link = backgroundLoginLink();
    save(waiting());

    await expect(link).resolves.toBe(URL);
    expect(mockSpawn).not.toHaveBeenCalled();
  });

  test('is a new one after a failed login', async ({ save }) => {
    save({ state: 'failed', reason: 'Login cancelled.' });
    spawned(() => {
      save(waiting());
    });
    await expect(backgroundLoginLink()).resolves.toBe(URL);
  });
});

describe('runBackgroundLogin', () => {
  test('keeps its link readable by the owner only, and clears it once signed in', async ({
    canupDir,
  }) => {
    const file = join(canupDir, STATE_FILE);
    mockPerformLogin.mockImplementation(async ({ minutes, onLink }: LoginOptions) => {
      expect(minutes).toBe(BACKGROUND_LOGIN_MINUTES);
      onLink?.(URL);
      expect(readBackgroundLogin()).toMatchObject({ state: 'waiting', url: URL });
      expect(statSync(file).mode & PERMISSION_BITS).toBe(OWNER_ONLY);
    });

    await runBackgroundLogin();

    expect(mockPerformLogin).toHaveBeenCalledOnce();
    expect(existsSync(file)).toBe(false);
  });

  test('leaves the reason when the person cancels', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never);
    mockPerformLogin.mockRejectedValue(new LoginCancelledError());

    await runBackgroundLogin();

    expect(readBackgroundLogin()).toEqual({ state: 'failed', reason: 'Login cancelled.' });
    expect(exit).toHaveBeenCalledWith(1);
  });

  test('one replaced by a newer login leaves the newer state alone', async ({ save }) => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never);
    const newer = waiting({ pid: process.ppid });
    mockPerformLogin.mockImplementation(async ({ onLink }: LoginOptions) => {
      onLink?.(URL);
      save(newer);
      throw new Error('Login timed out.');
    });

    await runBackgroundLogin();

    expect(readBackgroundLogin()).toEqual(newer);
    expect(exit).toHaveBeenCalledWith(1);
  });

  test('ends by itself once its state is gone, as after a logout', async () => {
    vi.useFakeTimers();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never);
    mockPerformLogin.mockImplementation(async ({ onLink }: LoginOptions) => {
      onLink?.(URL);
      forgetBackgroundLogin();
      await vi.advanceTimersByTimeAsync(1000);
    });

    await runBackgroundLogin();
    vi.useRealTimers();

    expect(exit).toHaveBeenCalledWith(0);
  });
});
