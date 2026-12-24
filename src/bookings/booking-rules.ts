/**
 * The booking rules, as pure functions: no database, no clock. The caller
 * passes `now`, so tests can pick any moment.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Bookings start and end on the hour or the half hour. */
const STEP = 30 * MINUTE;
const MIN_DURATION = HOUR;
const MAX_DURATION = 4 * HOUR;
const MAX_DAYS_AHEAD = 30;
const CANCEL_NOTICE = 2 * HOUR;

/** Asia/Ho_Chi_Minh. Vietnam has no daylight saving time. */
const VIETNAM_OFFSET = { iso: '+07:00', ms: 7 * HOUR };

/** Half-open, [startAt, endAt): the end is not part of the range. */
export interface TimeRange {
  startAt: Date;
  endAt: Date;
}

/** Local times, as PostgreSQL returns them: HH:MM:SS, up to 24:00:00. */
export interface OpeningHours {
  openTime: string;
  closeTime: string;
}

export const BOOKING_TIME_ERRORS = {
  NOT_ON_HALF_HOUR: 'startAt and endAt must be on the hour or the half hour',
  INVALID_DURATION: 'A booking lasts from 1 to 4 hours',
  START_NOT_IN_FUTURE: 'startAt must be in the future',
  TOO_FAR_AHEAD: `A booking must end within ${MAX_DAYS_AHEAD} days from now`,
  OUTSIDE_OPENING_HOURS:
    'A booking must be within the opening hours of one day (Vietnam time)',
} as const;

export type BookingTimeError = keyof typeof BOOKING_TIME_ERRORS;

/** The first rule this time breaks, or null when it can be booked. */
export function checkBookingTime(
  { startAt, endAt }: TimeRange,
  hours: OpeningHours,
  now: Date,
): BookingTimeError | null {
  const start = startAt.getTime();
  const end = endAt.getTime();

  if (start % STEP !== 0 || end % STEP !== 0) {
    return 'NOT_ON_HALF_HOUR';
  }
  if (end - start < MIN_DURATION || end - start > MAX_DURATION) {
    return 'INVALID_DURATION';
  }
  if (start <= now.getTime()) {
    return 'START_NOT_IN_FUTURE';
  }
  if (end > now.getTime() + MAX_DAYS_AHEAD * DAY) {
    return 'TOO_FAR_AHEAD';
  }
  const open = openingRange(vietnamDate(startAt), hours);
  if (startAt < open.startAt || endAt > open.endAt) {
    return 'OUTSIDE_OPENING_HOURS';
  }
  return null;
}

/** Whole VND. Half an hour at an odd price is rounded to the nearest dong. */
export function calculatePrice(
  pricePerHour: number,
  { startAt, endAt }: TimeRange,
): number {
  const hours = (endAt.getTime() - startAt.getTime()) / HOUR;
  return Math.round(pricePerHour * hours);
}

/**
 * The part of a day (YYYY-MM-DD, Vietnam time) in which a booking could pass
 * checkBookingTime, or null when there is none.
 */
export function bookableRange(
  date: string,
  hours: OpeningHours,
  now: Date,
): TimeRange | null {
  const open = openingRange(date, hours);
  // The first step after now, and the last one within the allowed days.
  const earliest = (Math.floor(now.getTime() / STEP) + 1) * STEP;
  const latest =
    Math.floor((now.getTime() + MAX_DAYS_AHEAD * DAY) / STEP) * STEP;

  const start = Math.max(open.startAt.getTime(), earliest);
  const end = Math.min(open.endAt.getTime(), latest);
  return end - start >= MIN_DURATION
    ? { startAt: new Date(start), endAt: new Date(end) }
    : null;
}

/**
 * What is left of `range` between the booked times. These must overlap the
 * range and be sorted. Gaps too short for any booking are left out.
 */
export function freeRanges(range: TimeRange, booked: TimeRange[]): TimeRange[] {
  const free: TimeRange[] = [];
  let freeFrom = range.startAt;

  // The end of the range closes the last gap, like one more booking would.
  for (const { startAt, endAt } of [
    ...booked,
    { startAt: range.endAt, endAt: range.endAt },
  ]) {
    if (startAt.getTime() - freeFrom.getTime() >= MIN_DURATION) {
      free.push({ startAt: freeFrom, endAt: startAt });
    }
    freeFrom = endAt;
  }
  return free;
}

/** A confirmed booking can be cancelled up to 2 hours before it starts. */
export function canCancelConfirmed(startAt: Date, now: Date): boolean {
  return startAt.getTime() - now.getTime() >= CANCEL_NOTICE;
}

function openingRange(date: string, hours: OpeningHours): TimeRange {
  // T24:00:00 is valid ISO 8601: midnight at the end of that day.
  return {
    startAt: new Date(`${date}T${hours.openTime}${VIETNAM_OFFSET.iso}`),
    endAt: new Date(`${date}T${hours.closeTime}${VIETNAM_OFFSET.iso}`),
  };
}

/** The calendar day in Vietnam at this moment, as YYYY-MM-DD. */
function vietnamDate(at: Date): string {
  return new Date(at.getTime() + VIETNAM_OFFSET.ms).toISOString().slice(0, 10);
}
