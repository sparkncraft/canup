import { describe, test, expect, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { reduceHiddenInput, type HiddenInputState } from './input.js';

const EMPTY: HiddenInputState = { value: '', outcome: 'pending' };

describe('reduceHiddenInput', () => {
  test.for([
    ['a pasted chunk ending in CR', 'secret\r', { value: 'secret', outcome: 'submitted' }],
    ['a pasted chunk ending in LF', 'secret\n', { value: 'secret', outcome: 'submitted' }],
    ['a pasted chunk ending in CRLF', 'secret\r\n', { value: 'secret', outcome: 'submitted' }],
    ['Ctrl-D after text', 'secret\x04', { value: 'secret', outcome: 'submitted' }],
    ['Ctrl-D on empty input', '\x04', { value: '', outcome: 'cancelled' }],
    ['Backspace (DEL)', 'ab\x7fc', { value: 'ac', outcome: 'pending' }],
    ['Backspace (BS)', 'ab\bc', { value: 'ac', outcome: 'pending' }],
    ['Backspace on empty input', '\x7fa', { value: 'a', outcome: 'pending' }],
    ['Backspace after a character outside the BMP', 'a😀\x7f', { value: 'a', outcome: 'pending' }],
    ['Ctrl-C', 'sec\x03', { value: 'sec', outcome: 'cancelled' }],
    ['other control characters', 'a\tb\x00c', { value: 'abc', outcome: 'pending' }],
    ['an arrow key adds nothing to the value', 'ab\x1b[Dc', { value: 'abc', outcome: 'pending' }],
    ['a CSI sequence with parameters', 'a\x1b[1;5Cb', { value: 'ab', outcome: 'pending' }],
    ['Home and End', 'a\x1b[H\x1b[Fb', { value: 'ab', outcome: 'pending' }],
    ['an F-key sent as CSI', 'a\x1b[15~b', { value: 'ab', outcome: 'pending' }],
    ['an F-key sent as SS3', 'a\x1bOPb', { value: 'ab', outcome: 'pending' }],
    ['a lone ESC with the character after it', 'a\x1bxb', { value: 'ab', outcome: 'pending' }],
    ['an arrow key before Enter', 'a\x1b[A\r', { value: 'a', outcome: 'submitted' }],
    ['an unfinished CSI sequence before Enter', 'a\x1b[\r', { value: 'a', outcome: 'submitted' }],
    ['multi-byte characters', 'é😀', { value: 'é😀', outcome: 'pending' }],
    ['characters after Enter', 'a\rb', { value: 'a', outcome: 'submitted' }],
  ] as const)('%s', ([, chunk, expected]) => {
    expect(reduceHiddenInput(EMPTY, chunk)).toEqual(expected);
  });

  test('keeps the value across chunks', () => {
    const typed = ['s', 'e', 'c', '\r'].reduce(reduceHiddenInput, EMPTY);

    expect(typed).toEqual({ value: 'sec', outcome: 'submitted' });
  });

  test('ignores input after the outcome is decided', () => {
    const submitted: HiddenInputState = { value: 'sec', outcome: 'submitted' };

    expect(reduceHiddenInput(submitted, 'more\x03')).toEqual(submitted);
  });
});

describe('readStdinPipe', () => {
  test('concatenates chunks, trims, and resolves', async () => {
    const fakeStdin = new EventEmitter();
    using _spy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);

    vi.resetModules();
    const { readStdinPipe } = await import('./input.js');

    const promise = readStdinPipe();

    fakeStdin.emit('data', Buffer.from(' hello '));
    fakeStdin.emit('data', Buffer.from('world '));
    fakeStdin.emit('end');

    const result = await promise;
    expect(result).toBe('hello world');
  });

  test('rejects on stdin error', async () => {
    const fakeStdin = new EventEmitter();
    using _spy = vi.spyOn(process, 'stdin', 'get').mockReturnValue(fakeStdin as never);

    vi.resetModules();
    const { readStdinPipe } = await import('./input.js');

    const promise = readStdinPipe();

    fakeStdin.emit('error', new Error('broken pipe'));

    await expect(promise).rejects.toThrow('broken pipe');
  });
});
