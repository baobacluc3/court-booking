import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import type { Booking } from '../api/endpoints.ts';
import { money } from '../lib/money.ts';
import { useNow } from '../lib/use-now.ts';
import { usePageTitle } from '../lib/use-page-title.ts';
import { fullDate, timeRange, vietnamDate } from '../lib/vietnam-time.ts';
import { FormError } from '../ui/FormError.tsx';
import { LoadError } from '../ui/LoadError.tsx';
import { timeLeft } from './booking-rules.ts';
import { PENDING_BOOKINGS, useConfirm } from './use-bookings.ts';

/** What waits for the owner. A booking that they leave alone expires by itself. */
export function ManagePage() {
  const pending = useQuery(PENDING_BOOKINGS);
  const confirm = useConfirm();
  const now = useNow(1_000);
  const count = pending.data?.meta.total ?? 0;
  // The count is on the browser tab too, for owners who work in another tab.
  usePageTitle(count > 0 ? `(${count}) Chờ xác nhận` : 'Chờ xác nhận');

  return (
    <>
      <h1>Chờ xác nhận</h1>
      <p className="mt-2 mb-8 text-lg text-muted">
        Chỗ được giữ 10 phút. Lượt nào bạn không nhận sẽ tự hết hạn.
      </p>
      {pending.isPending && <p role="status">Đang tải các lượt đặt…</p>}
      {/* Also above a list that is there already: it may be out of date. */}
      {pending.isError && (
        <LoadError error={pending.error} onRetry={() => pending.refetch()} />
      )}
      {pending.data && count === 0 && (
        <p>
          Không có lượt đặt nào đang chờ. Có lượt mới thì trang này tự hiện.
        </p>
      )}
      <ul className="grid gap-1">
        {pending.data?.data.map((booking) => (
          <PendingRow
            key={booking.id}
            booking={booking}
            now={now}
            // Also after the answer, until the list without it has arrived.
            disabled={confirm.variables?.id === booking.id && !confirm.isError}
            onConfirm={() => confirm.mutate(booking)}
          />
        ))}
      </ul>
      {/* At the bottom of the screen: in sight, whichever button was pressed. */}
      <div className="sticky bottom-0 -mx-4 mt-6">
        {confirm.isError && (
          <div className={MESSAGE}>
            <FormError error={confirm.error} />
          </div>
        )}
        <div role="status">
          {confirm.data && <Confirmed booking={confirm.data} />}
        </div>
      </div>
    </>
  );
}

const MESSAGE = 'border-t-2 border-ink bg-white p-4';

const hoursOf = ({ startAt, endAt }: Booking) =>
  timeRange(new Date(startAt), new Date(endAt));
const dateOf = ({ startAt }: Booking) =>
  fullDate(vietnamDate(new Date(startAt)));

function Confirmed({ booking }: { booking: Booking }) {
  return (
    <p className={MESSAGE}>
      Đã xác nhận {hoursOf(booking)}, {dateOf(booking)} cho{' '}
      {booking.customerName}.{' '}
      <Link to={`/bookings/${booking.id}`} className="underline">
        Xem lượt đặt
      </Link>
    </p>
  );
}

function PendingRow({
  booking,
  now,
  disabled,
  onConfirm,
}: {
  booking: Booking;
  now: Date;
  disabled: boolean;
  onConfirm: () => void;
}) {
  const { expiresAt } = booking;
  return (
    <li className="grid grid-cols-[5.5rem_1fr] items-center gap-x-5 gap-y-4 bg-white p-4 sm:grid-cols-[5.5rem_13rem_1fr_auto]">
      <p className="bg-ball py-2 text-center text-sm">
        Còn
        <strong className="block text-2xl leading-tight tabular-nums">
          {expiresAt ? (timeLeft(new Date(expiresAt), now) ?? '0:00') : '–'}
        </strong>
      </p>
      <p className="tabular-nums">
        <strong className="text-lg">{hoursOf(booking)}</strong>
        <br />
        {dateOf(booking)}
      </p>
      <div className="col-span-full sm:col-auto">
        <h2 className="text-lg">{booking.customerName}</h2>
        <p>
          {booking.courtName},{' '}
          <span className="tabular-nums">{money(booking.totalPrice)}</span>
        </p>
      </div>
      <button
        type="button"
        className="button col-span-full sm:col-auto"
        disabled={disabled}
        onClick={onConfirm}
      >
        Xác nhận
      </button>
    </li>
  );
}
