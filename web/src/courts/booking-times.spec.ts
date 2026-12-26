import { toInstant, vietnamTime } from '../lib/vietnam-time.ts';
import {
  bookableDates,
  durations,
  startOptions,
  totalPrice,
} from './booking-times.ts';

const DAY = '2027-01-10';
const longBefore = toInstant('2027-01-05', '12:00');

const gap = (from: string, to: string, date = DAY) => ({
  startAt: toInstant(date, from).toISOString(),
  endAt: toInstant(date, to).toISOString(),
});
const starts = (...args: Parameters<typeof startOptions>) =>
  startOptions(...args).map((option) => vietnamTime(option.startAt));

describe('startOptions', () => {
  it('offers a start every 30 minutes while one hour still fits', () => {
    expect(starts([gap('19:30', '22:00')], longBefore)).toEqual([
      '19:30',
      '20:00',
      '20:30',
      '21:00',
    ]);
  });

  it('skips a free gap shorter than one hour', () => {
    expect(starts([gap('11:00', '11:30')], longBefore)).toEqual([]);
  });

  it('limits the duration to the gap, and to 4 hours', () => {
    const options = startOptions([gap('08:00', '13:00')], longBefore);

    expect(options.map((option) => option.maxMinutes)).toEqual([
      240, 240, 240, 210, 180, 150, 120, 90, 60,
    ]);
  });

  it('leaves out the hours of today that have started', () => {
    const now = toInstant(DAY, '20:00');

    expect(starts([gap('06:00', '22:00')], now)).toEqual(['20:30', '21:00']);
  });

  it('leaves out starts more than 30 x 24 hours ahead', () => {
    const now = toInstant('2027-01-10', '20:15');
    const lastDay = gap('19:00', '22:00', '2027-02-09');

    expect(starts([lastDay], now)).toEqual(['19:00', '19:30', '20:00']);
  });

  it('offers 23:00 on a court that closes at 24:00', () => {
    expect(starts([gap('22:30', '24:00')], longBefore)).toEqual([
      '22:30',
      '23:00',
    ]);
  });
});

describe('bookableDates', () => {
  it('starts at the date in Vietnam and covers 30 more days', () => {
    // 06:30 on January 10 in Vietnam, still January 9 in UTC.
    const dates = bookableDates(new Date('2027-01-09T23:30:00Z'));

    expect(dates).toHaveLength(31);
    expect(dates[0]).toBe('2027-01-10');
    expect(dates[30]).toBe('2027-02-09');
  });
});

describe('durations', () => {
  it('goes from one hour to the longest that fits', () => {
    expect(durations(60)).toEqual([60]);
    expect(durations(150)).toEqual([60, 90, 120, 150]);
  });
});

describe('totalPrice', () => {
  it('rounds to whole VND, like the API', () => {
    expect(totalPrice(120_000, 90)).toBe(180_000);
    expect(totalPrice(100_001, 90)).toBe(150_002);
  });
});
