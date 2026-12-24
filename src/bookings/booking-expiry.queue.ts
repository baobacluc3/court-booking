export const BOOKING_EXPIRY_QUEUE = 'booking-expiry';

/** Expires one booking. Added with a delay when the booking is created. */
export const EXPIRE_BOOKING_JOB = 'expire-booking';

/** Expires every overdue booking. Repeats, in case an expire job was never added. */
export const SWEEP_OVERDUE_JOB = 'sweep-overdue';
export const SWEEP_INTERVAL_MS = 60 * 1000;

export interface ExpireBookingData {
  bookingId: string;
}
