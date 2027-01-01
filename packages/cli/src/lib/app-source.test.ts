import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test as baseTest } from 'vitest';
import { readAppSource } from './app-source.js';

const test = baseTest.extend('write', async ({}, { onCleanup }) => {
  const dir = mkdtempSync(join(tmpdir(), 'canup-source-'));
  onCleanup(() => {
    rmSync(dir, { recursive: true, force: true });
  });
  return (files: Record<string, string>): string => {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), text);
    }
    return dir;
  };
});

const IMPORT = "import { ActionButton, SubscriptionStatus } from '@canup/ui';\n";

describe('readAppSource', () => {
  test('an app without CanUp uses nothing, and its buttons are listed', ({ write }) => {
    const dir = write({
      'src/app.tsx': '<Button onClick={add}>Add</Button>',
      'src/util.ts': "'add'",
    });

    expect(readAppSource(dir, ['add'])).toEqual({
      usedActions: [],
      unknownActions: [],
      showsSubscription: false,
      filesWithButtons: [join('src', 'app.tsx')],
    });
  });

  test.for([
    ['a plain attribute', '<ActionButton action="add" />'],
    ['an attribute in braces', "<ActionButton action={'add'} />"],
    ['a hook', "useAction('add')"],
    ['a hook with a type', "useAction<{ text: string }>('add')"],
    ['a constant', "const ACTION = 'add'; <ActionButton action={ACTION} />"],
  ])('finds an action named in %s', ([, code], { write }) => {
    const dir = write({ 'src/app.tsx': `${IMPORT}${code}<SubscriptionStatus />` });

    expect(readAppSource(dir, ['add'])).toMatchObject({
      usedActions: ['add'],
      unknownActions: [],
      showsSubscription: true,
    });
  });

  test('reports an action CanUp does not know, once', ({ write }) => {
    const dir = write({
      'src/app.tsx': `${IMPORT}<ActionButton action="ad" /><ActionButton action="ad" />`,
    });

    expect(readAppSource(dir, ['add'])).toMatchObject({ usedActions: [], unknownActions: ['ad'] });
  });

  test('a page that only shows the subscription runs no action, whatever it quotes', ({
    write,
  }) => {
    const dir = write({ 'src/app.tsx': `${IMPORT}const tab = 'add'; <SubscriptionStatus />` });

    expect(readAppSource(dir, ['add']).usedActions).toEqual([]);
  });

  test.for([
    ['a data attribute', '<div data-action="copy" />'],
    ['a form', '<form action="/send" />'],
    ['a comment', '// <ActionButton action="old" />\n{/* <ActionButton action="older" /> */}'],
    ['a name built as it runs', 'useAction(`x-${id}`)'],
  ])('does not take %s for an unknown action', ([, code], { write }) => {
    const dir = write({ 'src/app.tsx': `${IMPORT}<ActionButton action="add" />\n${code}` });

    expect(readAppSource(dir, ['add'])).toMatchObject({ usedActions: ['add'], unknownActions: [] });
  });

  test('code between two strings that look like a comment is still read', ({ write }) => {
    const dir = write({
      'src/app.tsx': `${IMPORT}<FileInput accept={['image/*']} />\n<ActionButton action="add" />\n{/* footer */}`,
    });

    expect(readAppSource(dir, ['add']).usedActions).toEqual(['add']);
  });

  test('the action of the button comes before one only mentioned', ({ write }) => {
    const dir = write({
      'src/app.tsx': `${IMPORT}const tab = 'list'; <ActionButton action="add" />`,
    });

    expect(readAppSource(dir, ['list', 'add']).usedActions).toEqual(['add', 'list']);
  });

  test('finds the action after an arrow function', ({ write }) => {
    const dir = write({
      'src/app.tsx': `${IMPORT}<ActionButton onSuccess={() => run()} action="typo" />`,
    });

    expect(readAppSource(dir, ['add']).unknownActions).toEqual(['typo']);
  });

  test("leaves out the starter kit's examples, and reads a project without src/", ({ write }) => {
    const dir = write({ 'examples/a/app.tsx': '<Button/>', 'app.tsx': '<Button/>' });
    expect(readAppSource(dir, []).filesWithButtons).toHaveLength(2);

    write({ 'src/app.tsx': '<Button/>' });
    expect(readAppSource(dir, []).filesWithButtons).toEqual([join('src', 'app.tsx')]);
  });

  test("another library's action attribute is not CanUp's", ({ write }) => {
    const dir = write({
      'src/form.tsx': '<form action="send">',
      'src/app.tsx': `${IMPORT}<ActionButton action="add" />`,
    });

    expect(readAppSource(dir, ['add']).unknownActions).toEqual([]);
  });

  test('reads neither tests, dependencies nor the code that runs on CanUp', ({ write }) => {
    const code = `${IMPORT}<Button/><ActionButton action="add" /><SubscriptionStatus />`;
    const dir = write({
      'src/app.test.tsx': code,
      'src/tests/app.tsx': code,
      'node_modules/x/index.js': code,
      'canup/actions/add.ts': code,
      '.cache/app.tsx': code,
    });

    expect(readAppSource(dir, ['add'])).toMatchObject({ usedActions: [], filesWithButtons: [] });
  });
});
