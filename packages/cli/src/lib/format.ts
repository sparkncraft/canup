/**
 * Format milliseconds into a human-readable duration string.
 * Sub-second values render as `<n>ms`; longer ones as `<n.n>s`.
 */
export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

const DATE_FIELD_WIDTH = 2;

function twoDigits(value: number): string {
  return String(value).padStart(DATE_FIELD_WIDTH, '0');
}

/** An ISO 8601 timestamp as its local day, `YYYY-MM-DD`. */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

/** An ISO 8601 timestamp as its local day and time, `YYYY-MM-DD HH:mm`. */
export function formatDateTime(iso: string): string {
  const date = new Date(iso);
  return `${formatDate(iso)} ${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
}
