import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const AGENTS_FILE = 'AGENTS.md';
/** Files coding agents read at the start of a session, in the order init prefers them. */
const AGENT_FILES = [AGENTS_FILE, 'CLAUDE.md'];

const CANUP_DOCS_INDEX_URL = 'https://canup.link/llms.txt';

/** What a coding agent needs to know about CanUp. The docs site shows the same block. */
const CANUP_BLOCK = `## CanUp

This Canva app uses CanUp for plans, credits and Stripe payments.

- Docs: ${CANUP_DOCS_INDEX_URL} lists every page; add \`.md\` to a page's URL for its Markdown.
- \`canup/canup.json\` links this folder to the CanUp app. Run the CLI with \`npx @canup/cli <command>\`.
- UI: \`@canup/ui\`: \`ActionButton\`, \`ActionCredits\`, \`SubscriptionStatus\`; hooks \`useAction\`, \`useCredits\`, \`useCustomer\`.
- Code on CanUp, if any: one file per action in \`canup/actions/\`, deployed with \`npx @canup/cli actions deploy\`.
- Ask me before: signing in, changing plans, prices or Stripe in the dashboard, and deploying.
`;

/**
 * The agent instructions file the CanUp block belongs in: the project's
 * AGENTS.md, else its CLAUDE.md, else a new AGENTS.md. Null when one of them
 * already mentions the CanUp docs.
 */
export function agentsFileToUpdate(projectDir: string): string | null {
  const existing = AGENT_FILES.filter((file) => existsSync(join(projectDir, file)));
  const hasBlock = existing.some((file) =>
    readFileSync(join(projectDir, file), 'utf-8').includes(CANUP_DOCS_INDEX_URL),
  );
  return hasBlock ? null : (existing[0] ?? AGENTS_FILE);
}

/** Append the CanUp block to the file, creating it when missing and keeping what it holds. */
export function addCanupBlock(projectDir: string, file: string): void {
  const path = join(projectDir, file);
  const current = existsSync(path) ? readFileSync(path, 'utf-8').trimEnd() : '';
  writeFileSync(path, current ? `${current}\n\n${CANUP_BLOCK}` : CANUP_BLOCK);
}
