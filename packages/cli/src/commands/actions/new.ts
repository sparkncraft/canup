import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Command } from 'commander';
import { requireProject } from '../../config/require-project.js';
import { getActionsDir } from '../../config/project-config.js';
import { success, error, hint, label } from '../../ui/output.js';

const ACTION_SLUG_MIN_LENGTH = 2;
const ACTION_SLUG_MAX_LENGTH = 64;

// Lowercase letters, numbers and hyphens; must start and end with a letter or
// number. The character classes already bound length to 2..64.
const ACTION_SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,62}[a-z0-9]$/;

// A key every JavaScript object inherits, so the platform refuses it.
const RESERVED_ACTION_SLUGS: readonly string[] = ['constructor'];

function isValidActionSlug(name: string): boolean {
  return (
    name.length >= ACTION_SLUG_MIN_LENGTH &&
    name.length <= ACTION_SLUG_MAX_LENGTH &&
    ACTION_SLUG_PATTERN.test(name)
  );
}

const PYTHON_TEMPLATE = (name: string) => `def handler(params, context):
    """
    Process request from Canva App.

    Args:
        params: JSON data from your app
        context: Platform context (userId, brandId, appId, invocationId)

    Returns:
        Any JSON-serializable value
    """
    return {"message": "Hello from ${name}!"}
`;

const NODEJS_TEMPLATE = (name: string) => `export async function handler(params, context) {
  /**
   * Process request from Canva App.
   *
   * @param {Object} params - JSON data from your app
   * @param {Object} context - Platform context (userId, brandId, appId, invocationId)
   * @returns {any} JSON-serializable value
   */
  return { message: "Hello from ${name}!" };
}
`;

export function registerActionsNewAction(actionsCommand: Command): void {
  actionsCommand
    .command('new <name>')
    .description('Scaffold a new action template')
    .option('--lang <language>', 'Template language', 'nodejs')
    .action((name: string, opts: { lang: string }) => {
      if (!isValidActionSlug(name)) {
        error(`Invalid action name: ${name}`);
        hint(
          'Name must be 2-64 chars, lowercase letters, numbers, and hyphens. Must start and end with a letter or number.',
        );
        process.exit(1);
      }

      if (RESERVED_ACTION_SLUGS.includes(name)) {
        error(`Action name "${name}" is reserved. Choose another name.`);
        process.exit(1);
      }

      const validLangs = ['python', 'nodejs'];
      if (!validLangs.includes(opts.lang)) {
        error(`Invalid language: ${opts.lang}`);
        hint('Supported languages: python, nodejs');
        process.exit(1);
      }

      const { canupDir, config } = requireProject();
      const actionsDir = getActionsDir(canupDir, config);

      mkdirSync(actionsDir, { recursive: true });

      const extension = opts.lang === 'python' ? '.py' : '.js';
      const filePath = join(actionsDir, name + extension);

      if (existsSync(filePath)) {
        error(`Action file already exists: ${filePath}`);
        hint('Edit it directly or choose a different name.');
        process.exit(1);
      }

      const template = opts.lang === 'python' ? PYTHON_TEMPLATE(name) : NODEJS_TEMPLATE(name);
      writeFileSync(filePath, template);

      success(`Created ${name}`);
      label('File', filePath);
      hint(`Edit the handler, then run: canup actions test ${name}`);
    });
}
