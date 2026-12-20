import type { Language } from '@canup/contracts';

/**
 * Format milliseconds into a human-readable duration string.
 * Sub-second values render as `<n>ms`; longer ones as `<n.n>s`. A run timed
 * to whole milliseconds that took less than one reads `<1ms`, not `0ms`.
 */
export function formatDuration(ms: number): string {
  if (ms < 1) return '<1ms';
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

/** A count with its noun: "1 action", "3 actions". */
export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** How each action language is named to people; options and the API use the key. */
const LANGUAGE_LABELS: Record<Language, string> = {
  nodejs: 'JavaScript/TypeScript',
  python: 'Python',
};

/** An action language as people read it; `—` for a track-only action, which has no code. */
export function languageLabel(language: Language | null): string {
  return language === null ? '—' : LANGUAGE_LABELS[language];
}
