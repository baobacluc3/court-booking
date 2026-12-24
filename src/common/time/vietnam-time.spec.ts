import { describe, expect, it } from 'vitest';
import {
  isValidDateKey,
  parseClockToMinutes,
  startOfVietnamDay,
  toVietnamParts,
} from './vietnam-time.js';

describe('toVietnamParts', () => {
  it('shifts a UTC instant 7 hours ahead', () => {
    expect(toVietnamParts(new Date('2026-01-14T17:00:00Z'))).toEqual({
      dateKey: '2026-01-15',
      minutesSinceMidnight: 0,
    });
    expect(toVietnamParts(new Date('2026-01-15T03:30:00Z'))).toEqual({
      dateKey: '2026-01-15',
      minutesSinceMidnight: 10 * 60 + 30,
    });
  });

  it('rolls the date over at the Vietnam day boundary', () => {
    expect(toVietnamParts(new Date('2026-01-14T16:59:00Z')).dateKey).toBe(
      '2026-01-14',
    );
    expect(toVietnamParts(new Date('2026-01-14T17:00:00Z')).dateKey).toBe(
      '2026-01-15',
    );
  });
});

describe('startOfVietnamDay', () => {
  it('is the UTC instant of local midnight', () => {
    expect(startOfVietnamDay('2026-01-15').toISOString()).toBe(
      '2026-01-14T17:00:00.000Z',
    );
  });

  it('round-trips with toVietnamParts', () => {
    const start = startOfVietnamDay('2026-03-01');
    expect(toVietnamParts(start)).toEqual({
      dateKey: '2026-03-01',
      minutesSinceMidnight: 0,
    });
  });
});

describe('isValidDateKey', () => {
  it.each(['2026-01-15', '2026-02-28', '2024-02-29'])('accepts %s', (v) => {
    expect(isValidDateKey(v)).toBe(true);
  });

  it.each([
    '2026-02-30',
    '2026-13-01',
    '2026-00-10',
    '2023-02-29',
    '2026-1-15',
    '15-01-2026',
    'not-a-date',
    '',
  ])('rejects %s', (v) => {
    expect(isValidDateKey(v)).toBe(false);
  });
});

describe('parseClockToMinutes', () => {
  it.each([
    ['00:00', 0],
    ['06:00', 360],
    ['22:30', 1350],
    ['24:00', 1440],
  ])('parses %s as %i minutes', (value, expected) => {
    expect(parseClockToMinutes(value)).toBe(expected);
  });
});
