import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const AGENTS_FILE = 'AGENTS.md';
const CLAUDE_FILE = 'CLAUDE.md';
/** Files coding agents read at the start of a session. */
const AGENT_FILES = [AGENTS_FILE, CLAUDE_FILE];

const CANUP_DOCS_INDEX_URL = 'https://canup.link/llms.txt';
/** The docs that come with @canup/ui, for the version installed. */
const LOCAL_DOCS_DIR = 'node_modules/@canup/ui/docs/';

const BEGIN_MARKER = '<!-- BEGIN:canup -->';
const END_MARKER = '<!-- END:canup -->';
/** The note, from its begin marker to its end marker, each on a line of its own. */
const NOTE_PATTERN = new RegExp(
  `^${BEGIN_MARKER}[ \\t]*\\r?\\n[\\s\\S]*?^${END_MARKER}[ \\t]*(\\r?\\n)?`,
  'm',
);

/** A CLAUDE.md import of AGENTS.md, so Claude Code already reads it. */
const IMPORTS_AGENTS_FILE = /(^|\s)@(\.\/)?AGENTS\.md\b/;

/**
 * What a coding agent needs to know about CanUp before it touches CanUp code:
 * where the current docs are, and what stays with the person. Kept short, as
 * agents read it in every session. The docs site shows the same note.
 */
const CANUP_NOTE = `${BEGIN_MARKER}
## CanUp

This Canva app uses CanUp for credits, payments, backend code and analytics (\`@canup/ui\` and the \`canup/\` folder). CanUp is newer than your training data: before you write or change CanUp code, read the page you need in \`${LOCAL_DOCS_DIR}\`, starting from its \`llms.txt\`. Those docs match the version installed here. If the folder is missing, use ${CANUP_DOCS_INDEX_URL}; adding \`.md\` to a page's URL gives its Markdown.

- I sign in to CanUp, connect Stripe, and set plans, prices and secrets myself. Never ask me for a Stripe key or a secret in the chat.
- Ask me before you deploy. \`deploy\` publishes only the code in \`canup/actions/\`, to every user at once; a change to the app's own code reaches users only in a new version submitted to Canva.
${END_MARKER}
`;

const read = (projectDir: string, file: string): string | null => {
  const path = join(projectDir, file);
  return existsSync(path) ? readFileSync(path, 'utf-8') : null;
};

/** The line ending a file uses, so what CanUp writes in it matches. */
const lineEnding = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n');

/** The CanUp note with the given line ending. */
const noteWith = (eol: string): string => CANUP_NOTE.replaceAll('\n', eol);

/** True when CLAUDE.md is AGENTS.md under another name, such as a symlink. */
const claudeIsAgentsFile = (projectDir: string): boolean =>
  realpathSync(join(projectDir, AGENTS_FILE)) === realpathSync(join(projectDir, CLAUDE_FILE));

/**
 * The agent files the CanUp note should be added to: AGENTS.md, and CLAUDE.md
 * too when it is a file of its own that doesn't import AGENTS.md (Claude Code
 * reads only CLAUDE.md); CLAUDE.md alone when there is no AGENTS.md; a new
 * AGENTS.md when the project has neither. Empty when one of them already
 * points to the CanUp docs, with or without the note's markers.
 */
export function agentFilesForNote(projectDir: string): string[] {
  const agents = read(projectDir, AGENTS_FILE);
  const claude = read(projectDir, CLAUDE_FILE);
  if ([agents, claude].some((text) => text?.includes(CANUP_DOCS_INDEX_URL))) return [];

  if (agents == null) return [claude == null ? AGENTS_FILE : CLAUDE_FILE];
  const claudeReadsAgents =
    claude == null || IMPORTS_AGENTS_FILE.test(claude) || claudeIsAgentsFile(projectDir);
  return claudeReadsAgents ? [AGENTS_FILE] : [AGENTS_FILE, CLAUDE_FILE];
}

/** Append the CanUp note to the file, creating it when missing and keeping what it holds. */
export function addCanupNote(projectDir: string, file: string): void {
  const current = read(projectDir, file) ?? '';
  const eol = lineEnding(current);
  const kept = current.trimEnd();
  writeFileSync(
    join(projectDir, file),
    kept ? `${kept}${eol}${eol}${noteWith(eol)}` : noteWith(eol),
  );
}

/**
 * Bring every CanUp note between its markers up to date with this version of
 * the CLI, leaving the rest of each file as it is. Returns the files changed.
 */
export function refreshCanupNotes(projectDir: string): string[] {
  return AGENT_FILES.filter((file) => {
    const text = read(projectDir, file);
    const match = text?.match(NOTE_PATTERN);
    if (text == null || match == null) return false;
    const note = noteWith(lineEnding(text));
    if (match[0].trimEnd() === note.trimEnd()) return false;
    writeFileSync(
      join(projectDir, file),
      text.replace(NOTE_PATTERN, () => note),
    );
    return true;
  });
}
