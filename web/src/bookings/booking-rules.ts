import type { Booking } from '../api/endpoints.ts';

// The same limit as src/bookings/booking-rules.ts. The API checks it again.
const CANCEL_NOTICE_MS = 2 * 60 * 60 * 1000;

/** A confirmed booking can be cancelled until 2 hours before it starts. */
export const isTooLateToCancel = (startAt: Date, now: Date): boolean =>
  startAt.getTime() - now.getTime() < CANCEL_NOTICE_MS;

export function canCancel({ status, startAt }: Booking, now: Date): boolean {
  return (
    status === 'PENDING' ||
    (status === 'CONFIRMED' && !isTooLateToCancel(new Date(startAt), now))
  );
}

/** Where the money is, in two or three words. Null when there is nothing to say. */
export function paymentNote({ status, paymentStatus }: Booking): string | null {
  if (status === 'CONFIRMED') {
    return paymentStatus === 'SUCCEEDED' ? 'Đã thanh toán' : 'Trả tại sân';
  }
  if (paymentStatus === 'REFUND_REQUIRED') {
    return 'Chờ hoàn tiền';
  }
  return status === 'PENDING' ? 'Chưa thanh toán' : null;
}

/** 8:41, or null when the time is over. */
export function timeLeft(until: Date, now: Date): string | null {
  const seconds = Math.ceil((until.getTime() - now.getTime()) / 1000);
  const twoDigits = String(seconds % 60).padStart(2, '0');
  return seconds > 0 ? `${Math.floor(seconds / 60)}:${twoDigits}` : null;
}

/** Never colour alone: the name is always next to the mark. */
export const STATUSES: Record<
  Booking['status'],
  { name: string; mark: string }
> = {
  PENDING: { name: 'Chờ xác nhận', mark: 'border border-ink bg-ball' },
  CONFIRMED: { name: 'Đã xác nhận', mark: 'bg-ink' },
  CANCELLED: { name: 'Đã hủy', mark: 'hatch' },
  EXPIRED: { name: 'Đã hết hạn', mark: 'hatch' },
};
