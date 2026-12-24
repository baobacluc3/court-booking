import {
  bookableRange,
  calculatePrice,
  canCancelConfirmed,
  checkBookingTime,
  freeRanges,
  type TimeRange,
} from './booking-rules.js';

/** Vietnam time, "MM-DD HH:MM" in 2027. */
const at = (text: string) =>
  new Date(`2027-${text.replace(' ', 'T')}:00+07:00`);
const range = (start: string, end: string): TimeRange => ({
  startAt: at(start),
  endAt: at(end),
});

const NOW = at('03-10 08:10');
const HOURS = { openTime: '06:00:00', closeTime: '22:00:00' };
const ALL_DAY = { openTime: '00:00:00', closeTime: '24:00:00' };

describe('checkBookingTime', () => {
  it.each([
    ['1 hour', '03-11 10:00', '03-11 11:00'],
    ['4 hours', '03-11 10:00', '03-11 14:00'],
    ['from a half hour', '03-11 10:30', '03-11 12:00'],
    ['from the opening time', '03-11 06:00', '03-11 07:00'],
    ['until the closing time', '03-11 21:00', '03-11 22:00'],
    ['later today', '03-10 08:30', '03-10 09:30'],
    ['on the last day', '04-09 07:00', '04-09 08:00'],
  ])('accepts %s', (_name, start, end) => {
    expect(checkBookingTime(range(start, end), HOURS, NOW)).toBeNull();
  });

  it.each([
    ['NOT_ON_HALF_HOUR', '03-11 10:15', '03-11 11:15'],
    ['NOT_ON_HALF_HOUR', '03-11 10:00', '03-11 11:10'],
    ['INVALID_DURATION', '03-11 10:00', '03-11 10:30'],
    ['INVALID_DURATION', '03-11 10:00', '03-11 14:30'],
    ['INVALID_DURATION', '03-11 10:00', '03-11 10:00'],
    ['INVALID_DURATION', '03-11 11:00', '03-11 10:00'],
    ['START_NOT_IN_FUTURE', '03-10 08:00', '03-10 09:00'],
    ['START_NOT_IN_FUTURE', '03-09 10:00', '03-09 11:00'],
    ['TOO_FAR_AHEAD', '04-09 07:30', '04-09 08:30'],
    ['OUTSIDE_OPENING_HOURS', '03-11 05:30', '03-11 06:30'],
    ['OUTSIDE_OPENING_HOURS', '03-11 21:30', '03-11 22:30'],
  ])('answers %s for %s to %s', (error, start, end) => {
    expect(checkBookingTime(range(start, end), HOURS, NOW)).toBe(error);
  });

  it('refuses a start that is exactly now', () => {
    const time = range('03-10 09:00', '03-10 10:00');
    expect(checkBookingTime(time, HOURS, at('03-10 09:00'))).toBe(
      'START_NOT_IN_FUTURE',
    );
  });

  it('refuses seconds and milliseconds', () => {
    const { startAt, endAt } = range('03-11 10:00', '03-11 11:00');
    const later = new Date(startAt.getTime() + 1);
    expect(checkBookingTime({ startAt: later, endAt }, HOURS, NOW)).toBe(
      'NOT_ON_HALF_HOUR',
    );
  });

  it('allows a booking until midnight, but not across it', () => {
    const untilMidnight = range('03-11 23:00', '03-12 00:00');
    const acrossMidnight = range('03-11 23:30', '03-12 00:30');

    expect(checkBookingTime(untilMidnight, ALL_DAY, NOW)).toBeNull();
    expect(checkBookingTime(acrossMidnight, ALL_DAY, NOW)).toBe(
      'OUTSIDE_OPENING_HOURS',
    );
  });

  it('finds the day in Vietnam time, not in UTC', () => {
    // 06:00 in Vietnam is 23:00 of the day before in UTC.
    const morning = {
      startAt: new Date('2027-03-10T23:00:00Z'),
      endAt: new Date('2027-03-11T00:00:00Z'),
    };
    expect(checkBookingTime(morning, HOURS, NOW)).toBeNull();
  });
});

describe('calculatePrice', () => {
  it.each([
    [100_000, '10:00', '11:00', 100_000],
    [100_000, '10:00', '11:30', 150_000],
    [120_000, '10:00', '14:00', 480_000],
    // 1.5 x 99,999 = 149,998.5
    [99_999, '10:00', '11:30', 149_999],
  ])('%i VND an hour from %s to %s costs %i', (price, start, end, total) => {
    const time = range(`03-11 ${start}`, `03-11 ${end}`);
    expect(calculatePrice(price, time)).toBe(total);
  });
});

describe('bookableRange', () => {
  it('is the whole opening time on a later day', () => {
    expect(bookableRange('2027-03-11', HOURS, NOW)).toEqual(
      range('03-11 06:00', '03-11 22:00'),
    );
  });

  it('starts at the next half hour today', () => {
    expect(bookableRange('2027-03-10', HOURS, NOW)).toEqual(
      range('03-10 08:30', '03-10 22:00'),
    );
    // 08:30 itself is no longer in the future at 08:30.
    expect(bookableRange('2027-03-10', HOURS, at('03-10 08:30'))).toEqual(
      range('03-10 09:00', '03-10 22:00'),
    );
  });

  it('ends 30 days from now', () => {
    expect(bookableRange('2027-04-09', HOURS, NOW)).toEqual(
      range('04-09 06:00', '04-09 08:00'),
    );
  });

  it.each([
    ['yesterday', '2027-03-09', NOW],
    ['31 days ahead', '2027-04-10', NOW],
    ['less than 1 hour before closing', '2027-03-10', at('03-10 21:00')],
  ])('is null %s', (_name, date, now) => {
    expect(bookableRange(date, HOURS, now)).toBeNull();
  });

  it('includes midnight at the end of the day', () => {
    expect(bookableRange('2027-03-11', ALL_DAY, NOW)).toEqual(
      range('03-11 00:00', '03-12 00:00'),
    );
  });
});

describe('freeRanges', () => {
  const day = range('03-11 06:00', '03-11 22:00');
  const slot = (start: string, end: string) =>
    range(`03-11 ${start}`, `03-11 ${end}`);

  it.each<[string, TimeRange[], TimeRange[]]>([
    ['nothing is booked', [], [day]],
    ['everything is booked', [day], []],
    [
      'the middle is booked',
      [slot('10:00', '11:00')],
      [slot('06:00', '10:00'), slot('11:00', '22:00')],
    ],
    [
      'both ends are booked',
      [slot('06:00', '08:00'), slot('20:00', '22:00')],
      [slot('08:00', '20:00')],
    ],
    [
      'bookings touch',
      [slot('10:00', '11:00'), slot('11:00', '12:00')],
      [slot('06:00', '10:00'), slot('12:00', '22:00')],
    ],
    [
      'a gap is 30 minutes and another is 1 hour',
      [slot('06:00', '10:00'), slot('10:30', '12:00'), slot('13:00', '22:00')],
      [slot('12:00', '13:00')],
    ],
    [
      'bookings stick out of the range',
      [slot('05:00', '07:00'), slot('21:00', '23:00')],
      [slot('07:00', '21:00')],
    ],
  ])('when %s', (_name, booked, expected) => {
    expect(freeRanges(day, booked)).toEqual(expected);
  });
});

describe('canCancelConfirmed', () => {
  it.each([
    ['2 hours', '10:00', true],
    ['1 hour 59 minutes', '10:01', false],
    ['minus 1 hour', '13:00', false],
  ])('%s before the start', (_name, now, expected) => {
    expect(canCancelConfirmed(at('03-11 12:00'), at(`03-11 ${now}`))).toBe(
      expected,
    );
  });
});
