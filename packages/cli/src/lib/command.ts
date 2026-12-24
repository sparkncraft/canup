/**
 * How a person runs this CLI, as the hints and the quick starts write it. It
 * needs no global install and also works where there is one, so a hint can be
 * copied as it is.
 */
export const CLI_COMMAND = 'npx @canup/cli';

/**
 * A help section of example calls, each beside what it does, for
 * `command.addHelpText('after', ...)`. Each call is written after `CLI_COMMAND`.
 */
export function helpExamples(examples: readonly (readonly [call: string, what: string])[]): string {
  const width = Math.max(...examples.map(([call]) => call.length));
  const lines = examples.map(
    ([call, what]) => `  $ ${CLI_COMMAND} ${call.padEnd(width)}   ${what}`,
  );
  return `\nExamples:\n${lines.join('\n')}`;
}
