import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { Booking } from '../api/endpoints.ts';
import { money } from '../lib/money.ts';
import { fullDate, timeRange, vietnamDate } from '../lib/vietnam-time.ts';

/** One booking in a list. The children say what state it is in. */
export function BookingRow({
  booking,
  title,
  details,
  children,
}: {
  booking: Booking;
  title: string;
  details: string;
  children: ReactNode;
}) {
  const startAt = new Date(booking.startAt);
  return (
    <li className="relative grid grid-cols-[1fr_auto] gap-x-6 gap-y-2 bg-white p-4 hover:bg-ball/30 sm:grid-cols-[13rem_1fr_9rem_7rem] sm:items-center">
      <p className="col-span-full tabular-nums sm:col-auto">
        <strong className="text-lg">
          {timeRange(startAt, new Date(booking.endAt))}
        </strong>
        <br />
        {fullDate(vietnamDate(startAt))}
      </p>
      <div className="col-span-full sm:col-auto">
        <h2 className="text-lg">
          {/* The link covers the whole row. */}
          <Link
            to={`/bookings/${booking.id}`}
            className="after:absolute after:inset-0"
          >
            {title}
          </Link>
        </h2>
        <p className="text-muted">{details}</p>
      </div>
      <div>{children}</div>
      <p className="font-bold tabular-nums sm:text-right">
        {money(booking.totalPrice)}
      </p>
    </li>
  );
}
