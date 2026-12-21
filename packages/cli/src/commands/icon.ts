import type { Command } from 'commander';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isCanupError } from '@canup/contracts';
import { requireClient } from '../config/require-project.js';
import { reportApiError } from '../ui/api-errors.js';
import { error, hint, label } from '../ui/output.js';
import { createSpinner } from '../ui/spinner.js';
import { USAGE_ERROR_EXIT_CODE } from '../lib/exit-codes.js';

const UPLOADING_MESSAGE = 'Uploading the icon...';

/** The largest icon file the API accepts. */
const ICON_MAX_MB = 4;
const BYTES_PER_MB = 1024 * 1024;

/** The file's bytes; one that cannot be read or is too large is reported and exits. */
function readIcon(path: string): Buffer {
  let file: Buffer;
  try {
    file = readFileSync(resolve(path));
  } catch (err) {
    const missing = err instanceof Error && 'code' in err && err.code === 'ENOENT';
    error(missing ? `No such file: ${path}` : `Could not read ${path}.`);
    process.exit(USAGE_ERROR_EXIT_CODE);
  }
  if (file.length > ICON_MAX_MB * BYTES_PER_MB) {
    error(`The icon can be at most ${ICON_MAX_MB} MB.`);
    process.exit(USAGE_ERROR_EXIT_CODE);
  }
  return file;
}

/**
 * Register the `icon` command: the app's icon, and with it the color, that
 * its users see when they choose a plan and pay.
 */
export function registerIconCommand(program: Command): void {
  program
    .command('icon')
    .description("Set your app's icon, shown to your users when they choose a plan and pay")
    .argument('<file>', 'A square PNG or JPG: the one you uploaded to Canva')
    .action(async (path: string) => {
      const { config, client } = requireClient();
      const file = readIcon(path);

      const spin = createSpinner(UPLOADING_MESSAGE);
      try {
        const { color } = await client.setAppIcon(config.appId, file);
        spin.succeed('Icon updated');
        if (color) label('Color', color);
        hint(
          color
            ? 'The buttons your users press have this color. Change it in the dashboard, under Config.'
            : 'The icon has no strong color of its own. Set one in the dashboard, under Config.',
        );
      } catch (err) {
        spin.fail(UPLOADING_MESSAGE);
        if (!reportApiError(err, 'app')) {
          const message = err instanceof Error ? err.message : String(err);
          error(isCanupError(err) ? message : `Failed to set the icon: ${message}`);
        }
        process.exit(1);
      }
    });
}
