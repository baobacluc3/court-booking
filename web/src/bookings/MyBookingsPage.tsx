import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import {
  type Booking,
  type BookingList,
  listMyBookings,
} from '../api/endpoints.ts';
import { money } from '../lib/money.ts';
import { readPage } from '../lib/read-page.ts';
import { usePageTitle } from '../lib/use-page-title.ts';
import { fullDate, timeRange, vietnamDate } from '../lib/vietnam-time.ts';
import { LoadError } from '../ui/LoadError.tsx';
import { Pages } from '../ui/Pages.tsx';
import { StatusLabel } from './StatusLabel.tsx';

export function MyBookingsPage() {
  usePageTitle('Lượt đặt của tôi');
  const [params] = useSearchParams();
  const page = readPage(params);
  const bookings = useQuery({
    queryKey: ['bookings', 'mine', page],
    queryFn: () => listMyBookings(page),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000, // an owner may confirm at any moment
  });

  return (
    <>
      <h1 className="mb-2">Lượt đặt của tôi</h1>
      {bookings.isPending && <p role="status">Đang tải các lượt đặt…</p>}
      {/* Also above a list that is there already: it may be out of date. */}
      {bookings.isError && (
        <LoadError error={bookings.error} onRetry={() => bookings.refetch()} />
      )}
      {bookings.data && <Bookings list={bookings.data} page={page} />}
    </>
  );
}

function Bookings({ list, page }: { list: BookingList; page: number }) {
  const { data, meta } = list;

  if (meta.total === 0) {
    return (
      <p>
        Bạn chưa đặt sân nào.{' '}
        <Link to="/" className="underline">
          Tìm sân
        </Link>
      </p>
    );
  }
  return (
    <>
      <p className="mb-4 text-muted">{meta.total} lượt, mới đặt đứng trước</p>
      <ul className="grid gap-1">
        {data.map((booking) => (
          <BookingRow key={booking.id} booking={booking} />
        ))}
      </ul>
      <Pages page={page} count={Math.ceil(meta.total / meta.limit)} />
    </>
  );
}

function BookingRow({ booking }: { booking: Booking }) {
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
            {booking.courtName}
          </Link>
        </h2>
        <p className="text-muted">
          {booking.courtAddress}, {booking.courtDistrict}
        </p>
      </div>
      <StatusLabel status={booking.status} />
      <p className="font-bold tabular-nums sm:text-right">
        {money(booking.totalPrice)}
      </p>
    </li>
  );
}
