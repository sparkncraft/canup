/**
 * Exit code for a command called the wrong way: an unknown command or option,
 * a missing argument or flag, a value that cannot be read. Everything that
 * fails while running exits 1, so a script can tell the two apart.
 */
export const USAGE_ERROR_EXIT_CODE = 2;
