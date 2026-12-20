import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test as baseTest } from 'vitest';
import {
  compareWithRemote,
  contentHash,
  forgetSynced,
  readSyncRecord,
  recordSynced,
  SYNC_FILE,
} from './sync-record.js';

const LOCAL = contentHash('local code');
const REMOTE = contentHash('code on CanUp');
const OLDER = contentHash('code at the last pull');

/** An empty canup/ folder on disk. */
const test = baseTest.extend('canupDir', async ({}, { onCleanup }) => {
  const dir = mkdtempSync(join(tmpdir(), 'canup-sync-'));
  onCleanup(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
});

describe('compareWithRemote', () => {
  test.for([
    {
      row: 'CanUp has this exact code, whatever the record',
      remote: LOCAL,
      recorded: OLDER,
      state: 'unchanged',
    },
    { row: 'CanUp has it, no record', remote: REMOTE, recorded: undefined, state: 'ahead' },
    {
      row: 'CanUp has it, unchanged since the record',
      remote: REMOTE,
      recorded: REMOTE,
      state: 'ahead',
    },
    {
      row: 'CanUp changed it since the record, and it differs from the file',
      remote: REMOTE,
      recorded: OLDER,
      state: 'changed_remotely',
    },
    {
      row: 'CanUp no longer has it, though the record does',
      remote: undefined,
      recorded: OLDER,
      state: 'deleted_remotely',
    },
    {
      row: 'neither CanUp nor the record has it',
      remote: undefined,
      recorded: undefined,
      state: 'ahead',
    },
    {
      row: 'CanUp has it without code, and the record has code',
      remote: null,
      recorded: OLDER,
      state: 'track_only_remotely',
    },
    {
      row: 'CanUp has it without code, no record',
      remote: null,
      recorded: undefined,
      state: 'ahead',
    },
  ] as const)('$row: $state', ({ remote, recorded, state }) => {
    expect(compareWithRemote(LOCAL, remote, recorded)).toBe(state);
  });
});

describe('the sync file', () => {
  test('a project without sync.json has an empty record', ({ canupDir }) => {
    expect(readSyncRecord(canupDir)).toEqual({ actions: {} });
  });

  test('records and forgets actions, sorted by name, one file for the project', ({ canupDir }) => {
    recordSynced(canupDir, 'zoom', REMOTE);
    recordSynced(canupDir, 'add-border', LOCAL);
    recordSynced(canupDir, 'zoom', OLDER);
    forgetSynced(canupDir, 'missing');

    const text = readFileSync(join(canupDir, SYNC_FILE), 'utf-8');
    expect(Object.keys((JSON.parse(text) as { actions: object }).actions)).toEqual([
      'add-border',
      'zoom',
    ]);
    expect(readSyncRecord(canupDir).actions.zoom).toEqual({ hash: OLDER });

    forgetSynced(canupDir, 'zoom');
    expect(readSyncRecord(canupDir)).toEqual({ actions: { 'add-border': { hash: LOCAL } } });
  });

  test.for([
    { name: 'not JSON', text: '<<<<<<< HEAD\n' },
    { name: 'without actions', text: '{}' },
    { name: 'with actions as a list', text: '{"actions":[]}' },
    { name: 'with an entry without a hash', text: '{"actions":{"zoom":{}}}' },
    { name: 'with a hash that is not a string', text: '{"actions":{"zoom":{"hash":1}}}' },
    { name: 'with a null entry', text: '{"actions":{"zoom":null}}' },
  ])('a sync.json that is $name names the file and the fix', ({ text }, { canupDir }) => {
    writeFileSync(join(canupDir, SYNC_FILE), text);

    expect(() => readSyncRecord(canupDir)).toThrow(
      new RegExp(`^${join(canupDir, SYNC_FILE)} is not valid: .+\\. Fix it, or delete it`, 's'),
    );
  });

  test('contentHash is the SHA-256 of the code, in hex', () => {
    expect(contentHash('')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
});
