import {
  addDays,
  dayAndMonth,
  fullDate,
  timeRange,
  toInstant,
  vietnamDate,
  vietnamTime,
  weekday,
} from './vietnam-time.ts';

describe('vietnam-time', () => {
  it('knows the date early in the morning, when UTC is still on yesterday', () => {
    const now = new Date('2027-01-01T23:30:00Z'); // 06:30 on January 2 in Vietnam

    expect(vietnamDate(now)).toBe('2027-01-02');
    expect(vietnamTime(now)).toBe('06:30');
    expect(now.toISOString().slice(0, 10)).toBe('2027-01-01'); // the trap
  });

  it('turns a date and a time into a moment, also 24:00', () => {
    expect(toInstant('2027-01-02', '06:00').toISOString()).toBe(
      '2027-01-01T23:00:00.000Z',
    );
    expect(toInstant('2027-01-02', '24:00')).toEqual(
      toInstant('2027-01-03', '00:00'),
    );
  });

  it('writes an end at midnight as 24:00', () => {
    expect(
      timeRange(
        toInstant('2027-01-02', '22:00'),
        toInstant('2027-01-02', '24:00'),
      ),
    ).toBe('22:00–24:00');
  });

  it('counts days over the end of a month and a year', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
  });

  it('names a date in Vietnamese', () => {
    expect(dayAndMonth('2027-01-02')).toBe('02/01');
    expect(weekday('2027-01-02', 'short')).toBe('Thứ 7');
    expect(fullDate('2027-01-02')).toBe('Thứ Bảy, 02/01/2027');
    expect(fullDate('2027-01-03')).toBe('Chủ Nhật, 03/01/2027');
  });
});
