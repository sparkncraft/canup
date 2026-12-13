/**
 * Reading sensitive values (secrets, API keys) from the terminal and from a
 * piped stdin: the key handling of a hidden prompt, and the pipe reader. The
 * prompts themselves live in `ui/prompts.ts`.
 */

const ENTER_KEYS = new Set(['\r', '\n']);
const BACKSPACE_KEYS = new Set(['\x7f', '\b']);
const CTRL_C = '\x03';
const CTRL_D = '\x04';
const CONTROL_CHARACTER = /^\p{Cc}$/u;

/** Arrow keys, Home/End and F-keys arrive as escape sequences: ESC [ ... final byte, or ESC O x. */
const ESC = '\x1b';
const CSI_INTRODUCER = '[';
const SS3_INTRODUCER = 'O';
const CSI_PARAMETER_OR_INTERMEDIATE_BYTE = /^[\x20-\x3f]$/;
const CSI_FINAL_BYTE = /^[\x40-\x7e]$/;

/** Where the reducer is inside an escape sequence; nothing in one is added to the value. */
type EscapeState = 'none' | 'esc' | 'csi' | 'ss3';

/** A hidden prompt's input so far, and whether it was submitted or cancelled. */
export interface HiddenInputState {
  value: string;
  outcome: 'pending' | 'submitted' | 'cancelled';
}

/**
 * Apply one chunk of raw terminal input, character by character, since a paste
 * arrives as one chunk. Enter submits; Ctrl-D submits, or cancels an empty
 * input; Ctrl-C cancels; Backspace deletes the last character; escape
 * sequences (arrow keys, Home/End, F-keys, ESC and the character after it) and
 * other control characters are dropped. A sequence split across chunks is not
 * recognised. Input after the outcome is decided is ignored.
 */
export function reduceHiddenInput(state: HiddenInputState, chunk: string): HiddenInputState {
  let { value, outcome } = state;
  let escape: EscapeState = 'none';
  for (const char of chunk) {
    if (outcome !== 'pending') break;
    if (escape === 'esc') {
      escape = char === CSI_INTRODUCER ? 'csi' : char === SS3_INTRODUCER ? 'ss3' : 'none';
      continue;
    }
    if (escape === 'ss3') {
      escape = 'none';
      continue;
    }
    if (escape === 'csi') {
      if (CSI_PARAMETER_OR_INTERMEDIATE_BYTE.test(char)) continue;
      escape = 'none';
      if (CSI_FINAL_BYTE.test(char)) continue;
    }

    if (char === ESC) escape = 'esc';
    else if (ENTER_KEYS.has(char)) outcome = 'submitted';
    else if (char === CTRL_D) outcome = value ? 'submitted' : 'cancelled';
    else if (char === CTRL_C) outcome = 'cancelled';
    else if (BACKSPACE_KEYS.has(char)) value = Array.from(value).slice(0, -1).join('');
    else if (!CONTROL_CHARACTER.test(char)) value += char;
  }
  return { value, outcome };
}

/**
 * Read all data from stdin pipe.
 */
export function readStdinPipe(): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    process.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));
    process.stdin.on('end', () => {
      resolve(Buffer.concat(chunks).toString('utf-8').trim());
    });
    process.stdin.on('error', reject);
  });
}
