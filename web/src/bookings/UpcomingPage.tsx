import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { type BookingList, listUpcomingBookings } from '../api/endpoints.ts';
import { readPage } from '../lib/read-page.ts';
import { usePageTitle } from '../lib/use-page-title.ts';
import { LoadError } from '../ui/LoadError.tsx';
import { Pages } from '../ui/Pages.tsx';
import { paymentNote } from './booking-rules.ts';
import { BookingRow } from './BookingRow.tsx';
import { ManageNav } from './ManageNav.tsx';

/** Who comes to play next, and who still has to pay at the court. */
export function UpcomingPage() {
  usePageTitle('Sắp tới');
  const [params] = useSearchParams();
  const page = readPage(params);
  const bookings = useQuery({
    queryKey: ['bookings', 'upcoming', page],
    queryFn: () => listUpcomingBookings(page),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000, // a customer may pay at any moment
  });

  return (
    <>
      <ManageNav />
      <h1>Sắp tới</h1>
      <p className="mt-2 mb-8 text-lg text-muted">
        Các lượt đã xác nhận. Lượt khách thanh toán qua mạng tự hiện ở đây, bạn
        không phải xác nhận.
      </p>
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
    return <p>Chưa có lượt nào sắp tới.</p>;
  }
  return (
    <>
      <p className="mb-4 text-muted">
        {meta.total} lượt, gần giờ chơi nhất đứng trước
      </p>
      <ul className="grid gap-1">
        {data.map((booking) => (
          <BookingRow
            key={booking.id}
            booking={booking}
            title={booking.customerName}
            details={booking.courtName}
          >
            {paymentNote(booking)}
          </BookingRow>
        ))}
      </ul>
      <Pages page={page} count={Math.ceil(meta.total / meta.limit)} />
    </>
  );
}
