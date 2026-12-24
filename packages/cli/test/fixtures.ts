/**
 * Vitest 4.1 fixture-based `test` export for CLI tests.
 *
 * Usage:
 *   import { test, output, client, project, spinner } from '#test/fixtures.js'
 *   import { describe, expect, vi } from 'vitest'
 *
 *   vi.mock('../ui/output.js', () => output)
 *   vi.mock('../api-client.js', () => ({ CanupClient: vi.fn(() => client) }))
 *
 * What fixtures handle:
 * - Auto-clearing mock call history between tests (via vitest clearMocks: true)
 * - Auto-restoring process mocks (console.log, console.error, process.exit)
 * - Resetting project to defaults between tests
 *
 * What tests handle inline:
 * - Mock behavior (mockResolvedValue, mockRejectedValue, mockReturnValue)
 * - Non-core vi.mock blocks (token-store, project-config, node:fs, etc.)
 */
import { test as baseTest, vi } from 'vitest';
import type { Mock } from 'vitest';
import {
  createMockCanupClient,
  createMockOutput,
  createMockProject,
  createMockSpinner,
  resetMockCanupClient,
  resetMockOutput,
  resetMockSpinner,
  type MockCanupClient,
  type MockOutput,
  type MockProject,
  type MockSpinner,
} from './mocks/cli.js';
import type { SyncRecord } from '../src/config/sync-record.js';

// -- Module-level singletons --------------------------------------------------
const _client = createMockCanupClient();
const _output = createMockOutput();
const _project = createMockProject();
const _spinner = createMockSpinner();

const _projectConfig = {
  getActionsDir: vi.fn(),
  loadProjectConfig: vi.fn(),
  CANUP_DIR: 'canup',
  CONFIG_FILE: 'canup.json',
  DEFAULT_ACTIONS_DIR: 'actions',
};

/** canup/actions without the disk: no action files unless a test returns some. */
const _actionsDiscovery = {
  discoverActions: vi.fn((): unknown[] => []),
  resolveActionByName: vi.fn(),
};

/**
 * canup/sync.json without the disk: an empty record unless a test returns
 * one from `readSyncRecord`; writes are only recorded as calls. Spread it
 * over the real module so the pure comparison helpers stay real:
 *   vi.mock('../config/sync-record.js', async (importOriginal) => ({
 *     ...(await importOriginal()), ...syncRecord }))
 */
const _syncRecord = {
  readSyncRecord: vi.fn((): SyncRecord => ({ actions: {} })),
  recordSynced: vi.fn(),
  forgetSynced: vi.fn(),
};

const _tokenStore = {
  CONFIG_HOME_DIR: '.canup',
  loadCredentials: vi.fn(),
  saveCredentials: vi.fn(),
  clearCredentials: vi.fn(),
  saveApiKey: vi.fn(),
  loadApiKey: vi.fn(),
  clearApiKeys: vi.fn((): string[] => []),
  loadProjectKeys: vi.fn((): unknown => ({ keys: [], unreadableAppIds: [] })),
};

/** Defaults for resetting _project between tests. */
const PROJECT_DEFAULTS: MockProject = {
  config: { appId: 'test-app-id' },
  apiKey: 'cnup_test_key',
  canupDir: '/project/canup',
  projectRoot: '/project',
};

// -- Process mocks type -------------------------------------------------------
export interface ProcessMocks {
  log: Mock;
  error: Mock;
  exit: Mock;
}

// -- Timers mock type ---------------------------------------------------------
export interface TimersMocks {
  advance: (ms: number) => Promise<void>;
}

// -- Fixture-extended test ----------------------------------------------------
export const test = baseTest
  .extend('client', () => {
    resetMockCanupClient(_client);
    return _client;
  })
  .extend('output', () => {
    resetMockOutput(_output);
    return _output;
  })
  .extend('project', async () => {
    // Reset to defaults — tests that need custom values mutate inline
    Object.assign(_project, PROJECT_DEFAULTS);
    _project.config = { ...PROJECT_DEFAULTS.config };
    return _project;
  })
  .extend('spinner', () => {
    resetMockSpinner(_spinner);
    return _spinner;
  })
  .extend('processMocks', async ({}, { onCleanup }) => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => {}) as never);
    onCleanup(() => {
      log.mockRestore();
      error.mockRestore();
      exit.mockRestore();
    });
    return { log, error, exit };
  })
  .extend('timers', async ({}, { onCleanup }) => {
    vi.useFakeTimers();
    onCleanup(() => {
      vi.useRealTimers();
    });
    return {
      advance: async (ms: number) => {
        await vi.advanceTimersByTimeAsync(ms);
      },
    };
  })
  .extend('projectConfig', () => _projectConfig)
  .extend('actionsDiscovery', () => _actionsDiscovery)
  .extend('tokenStore', () => _tokenStore)
  .extend('syncRecord', () => _syncRecord);

// -- Re-export singletons for vi.mock() usage ---------------------------------
export {
  _client as client,
  _output as output,
  _project as project,
  _spinner as spinner,
  _projectConfig as projectConfig,
  _actionsDiscovery as actionsDiscovery,
  _tokenStore as tokenStore,
  _syncRecord as syncRecord,
};

// Re-export types for consumer convenience
export type { MockCanupClient, MockOutput, MockProject, MockSpinner };
