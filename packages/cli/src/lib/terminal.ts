/**
 * Whether a person can see a question and answer it. Both ends count: some
 * coding agents run commands with a terminal as input and the output sent to
 * a file, where a question would wait forever with nobody reading it.
 */
export function canAsk(): boolean {
  return process.stdin.isTTY && process.stdout.isTTY;
}
