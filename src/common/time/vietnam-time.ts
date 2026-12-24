/** Vietnam has no DST, so local time is always UTC plus this fixed offset. */
export const VIETNAM_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface VietnamParts {
  /** YYYY-MM-DD in Asia/Ho_Chi_Minh. */
  dateKey: string;
  minutesSinceMidnight: number;
}

/** Reads the Asia/Ho_Chi_Minh wall-clock date and time of a UTC instant. */
export function toVietnamParts(instant: Date): VietnamParts {
  const shifted = new Date(instant.getTime() + VIETNAM_UTC_OFFSET_MS);
  return {
    dateKey: shifted.toISOString().slice(0, 10),
    minutesSinceMidnight: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** The UTC instant of local midnight that starts `dateKey` in Vietnam. */
export function startOfVietnamDay(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00+07:00`);
}

/** True for a real calendar date in YYYY-MM-DD form. */
export function isValidDateKey(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return false;
  }
  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Parses "HH:MM" or "HH:MM:SS" (up to "24:00") into minutes since midnight. */
export function parseClockToMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number);
  return hours * 60 + minutes;
}
