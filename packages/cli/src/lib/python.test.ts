import { describe, expect, test, vi } from 'vitest';

const { mockSpawnSync } = vi.hoisted(() => ({ mockSpawnSync: vi.fn() }));

vi.mock('node:child_process', () => ({ spawnSync: mockSpawnSync }));

// On Windows, python.org's installer adds the `py` launcher and `python`;
// `python3` is usually Microsoft Store's stand-in, which only says to install
// Python and exits 9009. `python` may also be an old Python 2.
describe('detectPython', () => {
  test('outside Windows, runs python3 without looking further', async () => {
    const { detectPython } = await import('./python.js');

    expect(detectPython('darwin')).toEqual({ command: 'python3', args: [] });
    expect(detectPython('linux')).toEqual({ command: 'python3', args: [] });
    expect(mockSpawnSync).not.toHaveBeenCalled();
  });

  test.for([
    ['the py launcher', [0], { command: 'py', args: ['-3'] }],
    ['python, without the launcher', [null, 0], { command: 'python', args: [] }],
    ['python3, when python is Python 2', [null, 1, 0], { command: 'python3', args: [] }],
    ['nothing, with only the Store stand-ins', [null, 9009, 9009], null],
  ] as const)('on Windows, finds %s', async ([, statuses, expected]) => {
    statuses.forEach((status) => {
      mockSpawnSync.mockReturnValueOnce({ status });
    });
    const { detectPython, PYTHON_3_PROBE } = await import('./python.js');

    expect(detectPython('win32')).toEqual(expected);
    expect(mockSpawnSync.mock.calls[0]).toEqual([
      'py',
      ['-3', '-c', PYTHON_3_PROBE],
      expect.objectContaining({ stdio: 'ignore' }),
    ]);
  });
});

describe('findPython', () => {
  test('looks for Python once, however often it is asked', async () => {
    mockSpawnSync.mockReturnValue({ status: 0 });
    const { findPython } = await import('./python.js');

    expect(findPython('win32')).toEqual({ command: 'py', args: ['-3'] });
    expect(findPython('win32')).toEqual({ command: 'py', args: ['-3'] });
    expect(mockSpawnSync).toHaveBeenCalledOnce();
  });
});
