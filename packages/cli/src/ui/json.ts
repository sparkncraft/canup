/** Help text of the `--json` option on commands that read and print state. */
export const JSON_OPTION_DESCRIPTION = 'Print the result as JSON';

/** Print a command's result for a script or an agent: JSON on stdout, nothing else. */
export function printJson(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}
