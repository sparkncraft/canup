import { describe, test, expect } from 'vitest';
import { formatDate, formatDateTime, formatDuration, languageLabel, plural } from './format.js';

/** An ISO timestamp for a local wall-clock time, so the tests hold in any time zone. */
function localIso(year: number, monthIndex: number, day: number, hours = 0, minutes = 0): string {
  return new Date(year, monthIndex, day, hours, minutes).toISOString();
}

describe('formatDuration', () => {
  test('renders sub-second durations in milliseconds', () => {
    expect(formatDuration(1)).toBe('1ms');
    expect(formatDuration(999)).toBe('999ms');
  });

  test('renders a run shorter than a millisecond as under one, not as zero', () => {
    expect(formatDuration(0)).toBe('<1ms');
  });

  test('renders one second and above with one decimal place', () => {
    expect(formatDuration(1000)).toBe('1.0s');
    expect(formatDuration(1500)).toBe('1.5s');
    expect(formatDuration(12345)).toBe('12.3s');
  });
});

describe('formatDate', () => {
  test.for([
    { iso: localIso(2026, 0, 5, 9, 7), expected: '2026-01-05' },
    { iso: localIso(2026, 11, 31, 23, 59), expected: '2026-12-31' },
  ])('the local day as YYYY-MM-DD: $expected', ({ iso, expected }) => {
    expect(formatDate(iso)).toBe(expected);
  });
});

describe('formatDateTime', () => {
  test.for([
    { iso: localIso(2026, 0, 5, 9, 7), expected: '2026-01-05 09:07' },
    { iso: localIso(2026, 11, 31, 23, 59), expected: '2026-12-31 23:59' },
  ])('the local time as YYYY-MM-DD HH:mm: $expected', ({ iso, expected }) => {
    expect(formatDateTime(iso)).toBe(expected);
  });
});

describe('plural', () => {
  test.for([
    { count: 0, expected: '0 actions' },
    { count: 1, expected: '1 action' },
    { count: 2, expected: '2 actions' },
  ])('$count: $expected', ({ count, expected }) => {
    expect(plural(count, 'action')).toBe(expected);
  });
});

describe('languageLabel', () => {
  test.for([
    { language: 'nodejs', expected: 'JavaScript/TypeScript' },
    { language: 'python', expected: 'Python' },
    { language: null, expected: '—' },
  ] as const)('$language: $expected', ({ language, expected }) => {
    expect(languageLabel(language)).toBe(expected);
  });
});
