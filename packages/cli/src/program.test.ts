import { resolve } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { createProgram } from './program.js';

const PROBE_COMMAND = 'probe';
const TARGET_DIR = 'examples/canva-app';

describe('--cwd', () => {
  test('changes into the given directory before the command runs', async () => {
    using chdir = vi.spyOn(process, 'chdir').mockImplementation(() => undefined);
    const action = vi.fn();
    const program = createProgram();
    program.command(PROBE_COMMAND).action(action);

    await program.parseAsync(['--cwd', TARGET_DIR, PROBE_COMMAND], { from: 'user' });

    expect(chdir).toHaveBeenCalledExactlyOnceWith(resolve(TARGET_DIR));
    expect(chdir).toHaveBeenCalledBefore(action);
  });

  test('leaves the directory alone when not given', async () => {
    using chdir = vi.spyOn(process, 'chdir').mockImplementation(() => undefined);
    const action = vi.fn();
    const program = createProgram();
    program.command(PROBE_COMMAND).action(action);

    await program.parseAsync([PROBE_COMMAND], { from: 'user' });

    expect(chdir).not.toHaveBeenCalled();
    expect(action).toHaveBeenCalledOnce();
  });
});
