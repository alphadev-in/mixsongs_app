import { describe, expect, it } from 'vitest';
import {
  clamp,
  dayKey,
  formatCompact,
  formatDuration,
  formatTotalDuration,
  hashHue,
  initials,
  isDateString,
  normalizeText,
  pluralize,
  safeJsonParse,
  toDate,
  toDateInput,
  toMillis,
  truncate,
  uniqueBy,
} from '@/lib/utils';

describe('date helpers', () => {
  it('converts Date, number, ISO string, Timestamp-like and date-only strings', () => {
    const date = new Date(2026, 5, 25, 12, 0, 0);
    expect(toDate(date)?.getTime()).toBe(date.getTime());
    expect(toDate(date.getTime())?.getTime()).toBe(date.getTime());
    expect(toDate(date.toISOString())?.getTime()).toBe(date.getTime());
    expect(toDate({ toDate: () => date })?.getTime()).toBe(date.getTime());
    expect(toDate({ seconds: 1_700_000_000, nanoseconds: 0 })?.getTime()).toBe(1_700_000_000_000);
    expect(toMillis(date)).toBe(date.getTime());
    const localMidnight = toDate('2026-06-25');
    expect(localMidnight ? toDateInput(localMidnight) : null).toBe('2026-06-25');
  });

  it('returns null for invalid or missing values', () => {
    expect(toDate(null)).toBeNull();
    expect(toDate(undefined)).toBeNull();
    expect(toDate('nope')).toBeNull();
    expect(toDate(Number.NaN)).toBeNull();
    expect(toMillis(null)).toBeNull();
  });

  it('formats date inputs and day keys', () => {
    expect(toDateInput(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 10, 9, 23, 59))).toBe('2026-11-09');
  });
});

describe('format helpers', () => {
  it('formats durations', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(61_000)).toBe('1:01');
    expect(formatDuration(3_605_000)).toBe('1:00:05');
    expect(formatDuration(null)).toBe('0:00');
    expect(formatTotalDuration(3_600_000 + 2 * 60_000)).toBe('1 hr 2 min');
    expect(formatTotalDuration(59_000)).toBe('1 min');
    expect(formatTotalDuration(10_000)).toBe('10 sec');
    expect(formatTotalDuration(0)).toBe('0 min');
  });

  it('formats numbers compactly and with grouping', () => {
    expect(truncate('abcdefghij', 5)).toBe('abcd…');
    expect(truncate('abc', 5)).toBe('abc');
    expect(formatCompact(999)).toBe('999');
    expect(formatCompact(12_345)).toMatch(/^12\.3?K$/);
    expect(formatCompact(1_500_000)).toMatch(/1\.5M/);
    expect(formatCompact(2_000_000_000)).toMatch(/2B/);
    expect(formatCompact(0)).toBe('0');
  });

  it('normalises text for matching', () => {
    expect(normalizeText('  Beyoncé — Halo (Live) ')).toBe('beyonce halo live');
    expect(normalizeText(null)).toBe('');
    expect(normalizeText('Daft_Punk!')).toBe('daft punk');
  });

  it('builds initials, plural labels and hashes hues', () => {
    expect(initials('Daft Punk')).toBe('DP');
    expect(initials('Madonna')).toBe('MA');
    expect(initials('')).toBe('?');
    expect(initials('one two three four', 2)).toBe('OF');
    expect(initials('one two', 2)).toBe('OT');
    expect(pluralize(1, 'track')).toBe('track');
    expect(pluralize(2, 'track')).toBe('tracks');
    expect(pluralize(0, 'entry', 'entries')).toBe('entries');
    const hue = hashHue('anything');
    expect(hue).toBeGreaterThanOrEqual(0);
    expect(hue).toBeLessThan(360);
    expect(hashHue('anything')).toBe(hue);
  });

  it('misc guards', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
    expect(safeJsonParse('{"a":1}', {})).toEqual({ a: 1 });
    expect(safeJsonParse('{bad', { fallback: true })).toEqual({ fallback: true });
    expect(isDateString('2026-06-25')).toBe(true);
    expect(isDateString('2026-6-5')).toBe(false);
    expect(isDateString(20260625)).toBe(false);
    expect(uniqueBy([{ id: 1, n: 'a' }, { id: 1, n: 'b' }, { id: 2, n: 'c' }], (item) => item.id)).toEqual([{ id: 1, n: 'a' }, { id: 2, n: 'c' }]);
  });
});
