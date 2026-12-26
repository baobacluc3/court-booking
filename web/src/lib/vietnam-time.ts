// Everything on screen is Vietnam time, whatever the time zone of the device.
// Vietnam has no daylight saving, so it is always 7 hours ahead of UTC.
const OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** The moment when a clock in Vietnam shows this. '24:00' is the end of the day. */
export function toInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}:00+07:00`);
}

/** The date in Vietnam, as YYYY-MM-DD. */
export function vietnamDate(instant: Date): string {
  // toISOString() alone gives the UTC date, which is yesterday until 07:00 in Vietnam.
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** The clock in Vietnam, as HH:MM. */
export function vietnamTime(instant: Date): string {
  return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(11, 16);
}

/** 22:00–24:00: an end at midnight still belongs to the day that is ending. */
export function timeRange(startAt: Date, endAt: Date): string {
  const end = vietnamTime(endAt);
  return `${vietnamTime(startAt)}–${end === '00:00' ? '24:00' : end}`;
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** 2027-01-02 -> 02/01 */
export function dayAndMonth(date: string): string {
  const [, month, day] = date.split('-');
  return `${day}/${month}`;
}

/** 2027-01-02 -> Thứ Bảy, or Thứ 7 when short */
export function weekday(date: string, style: 'long' | 'short'): string {
  // A date without a time is midnight UTC, so it must be read in UTC.
  return new Intl.DateTimeFormat('vi-VN', {
    weekday: style,
    timeZone: 'UTC',
  }).format(Date.parse(date));
}

/** 2027-01-02 -> Thứ Bảy, 02/01/2027 */
export function fullDate(date: string): string {
  return `${weekday(date, 'long')}, ${dayAndMonth(date)}/${date.slice(0, 4)}`;
}
