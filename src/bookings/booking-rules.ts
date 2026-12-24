import { BadRequestException } from '@nestjs/common';
import {
  parseClockToMinutes,
  startOfVietnamDay,
  toVietnamParts,
} from '../common/time/vietnam-time.js';
import { BookingStatus } from './booking-status.enum.js';

export const MIN_DURATION_MINUTES = 60;
export const MAX_DURATION_MINUTES = 4 * 60;
export const MAX_DAYS_AHEAD = 30;
export const CANCEL_CUTOFF_MS = 2 * 60 * 60 * 1000;
/** How long an unconfirmed booking holds its slot. */
export const PENDING_TTL_MS = 10 * 60 * 1000;

export interface BookingWindow {
  startAt: Date;
  endAt: Date;
}

export interface OpeningHours {
  openTime: string;
  closeTime: string;
}

function invalidWindow(message: string): never {
  throw new BadRequestException({ code: 'INVALID_BOOKING_WINDOW', message });
}

/**
 * Checks the shape of the window on its own: grid, duration, and how far in
 * the future it is. Knows nothing about any particular court.
 */
export function assertValidWindow(window: BookingWindow, now: Date): void {
  const { startAt, endAt } = window;

  if (
    startAt.getUTCSeconds() !== 0 ||
    startAt.getUTCMilliseconds() !== 0 ||
    startAt.getUTCMinutes() % 30 !== 0
  ) {
    invalidWindow('startAt must fall on the hour or half hour');
  }
  if (
    endAt.getUTCSeconds() !== 0 ||
    endAt.getUTCMilliseconds() !== 0 ||
    endAt.getUTCMinutes() % 30 !== 0
  ) {
    invalidWindow('endAt must fall on the hour or half hour');
  }

  const durationMinutes = (endAt.getTime() - startAt.getTime()) / 60_000;
  if (
    durationMinutes < MIN_DURATION_MINUTES ||
    durationMinutes > MAX_DURATION_MINUTES
  ) {
    invalidWindow('Booking duration must be between 1 and 4 hours');
  }

  if (startAt.getTime() <= now.getTime()) {
    invalidWindow('startAt must be in the future');
  }
  const maxStart = now.getTime() + MAX_DAYS_AHEAD * 24 * 60 * 60 * 1000;
  if (startAt.getTime() > maxStart) {
    invalidWindow(`startAt must be within ${MAX_DAYS_AHEAD} days`);
  }
}

/**
 * Checks the window against one court's opening hours, in Asia/Ho_Chi_Minh.
 * The booking must stay on a single local day: closeTime may be "24:00",
 * which is the only way endAt may land on local midnight.
 */
export function assertWithinOpeningHours(
  window: BookingWindow,
  court: OpeningHours,
): void {
  const start = toVietnamParts(window.startAt);
  const end = toVietnamParts(window.endAt);

  const sameDay = end.dateKey === start.dateKey;
  const endsAtNextMidnight =
    !sameDay &&
    end.minutesSinceMidnight === 0 &&
    startOfVietnamDay(end.dateKey).getTime() -
      startOfVietnamDay(start.dateKey).getTime() ===
      24 * 60 * 60 * 1000;

  if (!sameDay && !endsAtNextMidnight) {
    invalidWindow('A booking cannot cross into the next day');
  }
  const endMinutes = endsAtNextMidnight ? 24 * 60 : end.minutesSinceMidnight;

  const openMinutes = parseClockToMinutes(court.openTime);
  const closeMinutes = parseClockToMinutes(court.closeTime);
  if (start.minutesSinceMidnight < openMinutes || endMinutes > closeMinutes) {
    throw new BadRequestException({
      code: 'OUTSIDE_OPENING_HOURS',
      message: `Booking must be within the court's opening hours (${court.openTime}-${court.closeTime})`,
    });
  }
}

/** Rounded to the nearest VND: price_per_hour and the duration may not divide evenly. */
export function calculateTotalPrice(
  window: BookingWindow,
  pricePerHour: number,
): number {
  const minutes = (window.endAt.getTime() - window.startAt.getTime()) / 60_000;
  return Math.round((pricePerHour * minutes) / 60);
}

/** Whether a CONFIRMED booking is still far enough from startAt to cancel. */
export function canCancelConfirmed(startAt: Date, now: Date): boolean {
  return startAt.getTime() - now.getTime() >= CANCEL_CUTOFF_MS;
}

/**
 * The free gaps inside a court's opening hours on one local day, after
 * removing the given busy windows (bookings still PENDING or CONFIRMED).
 */
export function freeSlots(
  court: OpeningHours,
  dateKey: string,
  busy: BookingWindow[],
): BookingWindow[] {
  const dayStart = startOfVietnamDay(dateKey);
  const open = new Date(
    dayStart.getTime() + parseClockToMinutes(court.openTime) * 60_000,
  );
  const close = new Date(
    dayStart.getTime() + parseClockToMinutes(court.closeTime) * 60_000,
  );
  if (open.getTime() >= close.getTime()) {
    return [];
  }

  const clipped = busy
    .map((window) => ({
      startAt:
        window.startAt.getTime() < open.getTime() ? open : window.startAt,
      endAt: window.endAt.getTime() > close.getTime() ? close : window.endAt,
    }))
    .filter((window) => window.startAt.getTime() < window.endAt.getTime())
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

  const free: BookingWindow[] = [];
  let cursor = open;
  for (const window of clipped) {
    if (window.startAt.getTime() > cursor.getTime()) {
      free.push({ startAt: cursor, endAt: window.startAt });
    }
    if (window.endAt.getTime() > cursor.getTime()) {
      cursor = window.endAt;
    }
  }
  if (cursor.getTime() < close.getTime()) {
    free.push({ startAt: cursor, endAt: close });
  }
  return free;
}

export const CANCELLABLE_STATUSES: readonly BookingStatus[] = [
  BookingStatus.PENDING,
  BookingStatus.CONFIRMED,
];
