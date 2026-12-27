import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { type BookingList, listMyBookings } from '../api/endpoints.ts';
import { readPage } from '../lib/read-page.ts';
import { usePageTitle } from '../lib/use-page-title.ts';
import { LoadError } from '../ui/LoadError.tsx';
import { Pages } from '../ui/Pages.tsx';
import { paymentNote } from './booking-rules.ts';
import { BookingRow } from './BookingRow.tsx';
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
          <BookingRow
            key={booking.id}
            booking={booking}
            title={booking.courtName}
            details={`${booking.courtAddress}, ${booking.courtDistrict}`}
          >
            <StatusLabel status={booking.status} />
            <p className="text-sm text-muted">{paymentNote(booking)}</p>
          </BookingRow>
        ))}
      </ul>
      <Pages page={page} count={Math.ceil(meta.total / meta.limit)} />
    </>
  );
}
