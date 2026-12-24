import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  assertValidWindow,
  assertWithinOpeningHours,
  calculateTotalPrice,
  canCancelConfirmed,
  freeSlots,
} from './booking-rules.js';

const NOW = new Date('2026-01-10T00:00:00Z');
const win = (start: string, end: string) => ({
  startAt: new Date(start),
  endAt: new Date(end),
});
const OPEN_6_22 = { openTime: '06:00', closeTime: '22:00' };
const OPEN_MIDNIGHT = { openTime: '06:00', closeTime: '24:00' };

describe('assertValidWindow', () => {
  it('accepts a 1 to 4 hour window on the half hour, in the future, within 30 days', () => {
    expect(() =>
      assertValidWindow(
        win('2026-01-11T03:00:00Z', '2026-01-11T04:30:00Z'),
        NOW,
      ),
    ).not.toThrow();
  });

  it.each([
    [
      'startAt off the grid',
      win('2026-01-11T03:15:00Z', '2026-01-11T04:00:00Z'),
    ],
    ['endAt off the grid', win('2026-01-11T03:00:00Z', '2026-01-11T04:05:00Z')],
    [
      'startAt carries seconds',
      win('2026-01-11T03:00:30Z', '2026-01-11T04:00:00Z'),
    ],
    [
      'shorter than 1 hour',
      win('2026-01-11T03:00:00Z', '2026-01-11T03:30:00Z'),
    ],
    [
      'longer than 4 hours',
      win('2026-01-11T03:00:00Z', '2026-01-11T07:30:00Z'),
    ],
    ['in the past', win('2026-01-09T03:00:00Z', '2026-01-09T04:00:00Z')],
    ['right now', win('2026-01-10T00:00:00Z', '2026-01-10T01:00:00Z')],
    [
      'more than 30 days ahead',
      win('2026-02-10T03:00:00Z', '2026-02-10T04:00:00Z'),
    ],
  ])('rejects %s', (_name, window) => {
    expect(() => assertValidWindow(window, NOW)).toThrow(BadRequestException);
  });

  it('accepts exactly 30 days ahead', () => {
    expect(() =>
      assertValidWindow(
        win('2026-02-09T00:00:00Z', '2026-02-09T01:00:00Z'),
        NOW,
      ),
    ).not.toThrow();
  });
});

describe('assertWithinOpeningHours', () => {
  it('accepts a window inside opening hours', () => {
    // 10:00-11:00 Vietnam time
    expect(() =>
      assertWithinOpeningHours(
        win('2026-01-11T03:00:00Z', '2026-01-11T04:00:00Z'),
        OPEN_6_22,
      ),
    ).not.toThrow();
  });

  it('rejects starting before opening time', () => {
    // 05:30 Vietnam time, court opens at 06:00
    expect(() =>
      assertWithinOpeningHours(
        win('2026-01-10T22:30:00Z', '2026-01-10T23:30:00Z'),
        OPEN_6_22,
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects ending after closing time', () => {
    // 21:00-23:00 Vietnam time, court closes at 22:00
    expect(() =>
      assertWithinOpeningHours(
        win('2026-01-11T14:00:00Z', '2026-01-11T16:00:00Z'),
        OPEN_6_22,
      ),
    ).toThrow(BadRequestException);
  });

  it('accepts ending exactly at a midnight close', () => {
    // 22:00 Vietnam -> 24:00 Vietnam (next day's local midnight)
    expect(() =>
      assertWithinOpeningHours(
        win('2026-01-11T15:00:00Z', '2026-01-11T17:00:00Z'),
        OPEN_MIDNIGHT,
      ),
    ).not.toThrow();
  });

  it('rejects ending at midnight when the court does not close at 24:00', () => {
    expect(() =>
      assertWithinOpeningHours(
        win('2026-01-11T15:00:00Z', '2026-01-11T17:00:00Z'),
        OPEN_6_22,
      ),
    ).toThrow(BadRequestException);
  });

  it('rejects a window that crosses into the next day without ending at midnight', () => {
    // 23:30 Vietnam -> 00:30 Vietnam next day
    expect(() =>
      assertWithinOpeningHours(
        win('2026-01-11T16:30:00Z', '2026-01-11T17:30:00Z'),
        OPEN_MIDNIGHT,
      ),
    ).toThrow(BadRequestException);
  });
});

describe('calculateTotalPrice', () => {
  it('multiplies the hourly price by the duration', () => {
    expect(
      calculateTotalPrice(
        win('2026-01-11T03:00:00Z', '2026-01-11T05:00:00Z'),
        100_000,
      ),
    ).toBe(200_000);
  });

  it('rounds to the nearest VND for an odd price and a half-hour duration', () => {
    expect(
      calculateTotalPrice(
        win('2026-01-11T03:00:00Z', '2026-01-11T04:30:00Z'),
        100_001,
      ),
    ).toBe(
      150_002, // 100001 * 1.5 = 150001.5
    );
  });
});

describe('canCancelConfirmed', () => {
  it('allows cancelling exactly 2 hours before start', () => {
    expect(canCancelConfirmed(new Date('2026-01-10T02:00:00Z'), NOW)).toBe(
      true,
    );
  });

  it('refuses cancelling less than 2 hours before start', () => {
    expect(canCancelConfirmed(new Date('2026-01-10T01:59:00Z'), NOW)).toBe(
      false,
    );
  });
});

describe('freeSlots', () => {
  it('returns the whole day when nothing is booked', () => {
    expect(freeSlots(OPEN_6_22, '2026-01-15', [])).toEqual([
      {
        startAt: new Date('2026-01-14T23:00:00Z'),
        endAt: new Date('2026-01-15T15:00:00Z'),
      },
    ]);
  });

  it('splits around a single booking in the middle of the day', () => {
    const busy = [win('2026-01-15T03:00:00Z', '2026-01-15T04:00:00Z')]; // 10:00-11:00 VN
    expect(freeSlots(OPEN_6_22, '2026-01-15', busy)).toEqual([
      {
        startAt: new Date('2026-01-14T23:00:00Z'),
        endAt: new Date('2026-01-15T03:00:00Z'),
      },
      {
        startAt: new Date('2026-01-15T04:00:00Z'),
        endAt: new Date('2026-01-15T15:00:00Z'),
      },
    ]);
  });

  it('merges overlapping and back-to-back bookings', () => {
    const busy = [
      win('2026-01-15T03:00:00Z', '2026-01-15T04:00:00Z'),
      win('2026-01-15T03:30:00Z', '2026-01-15T05:00:00Z'),
      win('2026-01-15T05:00:00Z', '2026-01-15T06:00:00Z'),
    ];
    expect(freeSlots(OPEN_6_22, '2026-01-15', busy)).toEqual([
      {
        startAt: new Date('2026-01-14T23:00:00Z'),
        endAt: new Date('2026-01-15T03:00:00Z'),
      },
      {
        startAt: new Date('2026-01-15T06:00:00Z'),
        endAt: new Date('2026-01-15T15:00:00Z'),
      },
    ]);
  });

  it('returns nothing when the whole day is booked', () => {
    const busy = [win('2026-01-14T23:00:00Z', '2026-01-15T15:00:00Z')];
    expect(freeSlots(OPEN_6_22, '2026-01-15', busy)).toEqual([]);
  });

  it('clips bookings that start or end outside opening hours', () => {
    const busy = [win('2026-01-14T20:00:00Z', '2026-01-15T00:00:00Z')]; // starts before opening
    expect(freeSlots(OPEN_6_22, '2026-01-15', busy)).toEqual([
      {
        startAt: new Date('2026-01-15T00:00:00Z'),
        endAt: new Date('2026-01-15T15:00:00Z'),
      },
    ]);
  });

  it('ignores bookings on other days', () => {
    const busy = [win('2026-01-16T03:00:00Z', '2026-01-16T04:00:00Z')];
    expect(freeSlots(OPEN_6_22, '2026-01-15', busy)).toEqual([
      {
        startAt: new Date('2026-01-14T23:00:00Z'),
        endAt: new Date('2026-01-15T15:00:00Z'),
      },
    ]);
  });
});
