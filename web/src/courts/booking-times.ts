import type { FreeSlot } from '../api/endpoints.ts';
import { addDays, vietnamDate } from '../lib/vietnam-time.ts';

// The same limits as src/bookings/booking-rules.ts. The API checks them again.
const STEP_MINUTES = 30;
const MIN_MINUTES = 60;
const MAX_MINUTES = 4 * 60;
const MAX_DAYS_AHEAD = 30;

const MINUTE_MS = 60_000;

export interface StartOption {
  startAt: Date;
  /** The longest booking that fits, at most 4 hours. */
  maxMinutes: number;
}

/** Today and the 30 days after it, as Vietnam dates. */
export function bookableDates(now: Date): string[] {
  const today = vietnamDate(now);
  return Array.from({ length: MAX_DAYS_AHEAD + 1 }, (_, i) =>
    addDays(today, i),
  );
}

/** Later than this cannot be booked yet. The API counts 30 x 24 hours, not days. */
export function lastBookableStart(now: Date): Date {
  return new Date(now.getTime() + MAX_DAYS_AHEAD * 24 * 60 * MINUTE_MS);
}

/**
 * The starts that can really be booked. The API lists every free gap, also the
 * hours of today that have passed and gaps shorter than one hour.
 */
export function startOptions(freeSlots: FreeSlot[], now: Date): StartOption[] {
  const latest = lastBookableStart(now);
  const options: StartOption[] = [];
  for (const slot of freeSlots) {
    const end = Date.parse(slot.endAt);
    let start = Date.parse(slot.startAt);
    for (
      ;
      end - start >= MIN_MINUTES * MINUTE_MS;
      start += STEP_MINUTES * MINUTE_MS
    ) {
      if (start > now.getTime() && start <= latest.getTime()) {
        const minutesLeft = (end - start) / MINUTE_MS;
        options.push({
          startAt: new Date(start),
          maxMinutes: Math.min(minutesLeft, MAX_MINUTES),
        });
      }
    }
  }
  return options;
}

/** 60, 90, 120... up to the longest that fits. */
export function durations(maxMinutes: number): number[] {
  const count = (maxMinutes - MIN_MINUTES) / STEP_MINUTES + 1;
  return Array.from(
    { length: count },
    (_, i) => MIN_MINUTES + i * STEP_MINUTES,
  );
}

export function addMinutes(instant: Date, minutes: number): Date {
  return new Date(instant.getTime() + minutes * MINUTE_MS);
}

/** Only a preview: the API calculates the price again when booking. */
export function totalPrice(pricePerHour: number, minutes: number): number {
  return Math.round((pricePerHour * minutes) / 60);
}
