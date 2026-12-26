import { useQuery } from '@tanstack/react-query';
import { type Ref, useRef } from 'react';
import { Link, useParams } from 'react-router';
import { ApiError } from '../api/client.ts';
import { type Booking, getBooking } from '../api/endpoints.ts';
import { useMe } from '../auth/use-me.ts';
import { money } from '../lib/money.ts';
import { useNow } from '../lib/use-now.ts';
import { usePageTitle } from '../lib/use-page-title.ts';
import {
  fullDate,
  timeRange,
  vietnamDate,
  vietnamTime,
} from '../lib/vietnam-time.ts';
import { NotFoundPage } from '../NotFoundPage.tsx';
import { FormError } from '../ui/FormError.tsx';
import { LoadError } from '../ui/LoadError.tsx';
import { canCancel, STATUSES, timeLeft } from './booking-rules.ts';
import { useCancel } from './use-bookings.ts';

export function BookingPage() {
  const { id = '' } = useParams();
  const booking = useQuery({
    queryKey: ['bookings', id],
    queryFn: () => getBooking(id),
    // Until the owner confirms or the 10 minutes are over.
    refetchInterval: ({ state }) => state.data?.status === 'PENDING' && 5_000,
  });
  usePageTitle('Lượt đặt sân');

  if (booking.isPending) {
    return <p role="status">Đang tải lượt đặt…</p>;
  }
  if (!booking.data) {
    const error = booking.error!;
    const notMine =
      error instanceof ApiError && [400, 403, 404].includes(error.status);
    return notMine ? (
      <NotFoundPage reason="Lượt đặt này không có, hoặc thuộc về một tài khoản khác." />
    ) : (
      <LoadError error={error} onRetry={() => booking.refetch()} />
    );
  }
  return (
    <>
      {/* Only an update failed: what is below may be out of date. */}
      {booking.isError && (
        <LoadError error={booking.error} onRetry={() => booking.refetch()} />
      )}
      <BookingDetails booking={booking.data} />
    </>
  );
}

function BookingDetails({ booking }: { booking: Booking }) {
  const me = useMe();
  const now = useNow(30_000);
  const startAt = new Date(booking.startAt);
  const isMine = me.data?.id === booking.userId;
  const status = useRef<HTMLElement>(null);

  return (
    <div className="grid items-start gap-x-16 gap-y-6 md:grid-cols-2">
      <div>
        <h1 className="tabular-nums">
          {timeRange(startAt, new Date(booking.endAt))}
          <span className="block text-2xl">
            {fullDate(vietnamDate(startAt))}
          </span>
        </h1>
        <p className="mt-4 text-lg font-bold">
          <Link to={courtAddress(booking)} className="underline">
            {booking.courtName}
          </Link>
        </p>
        <p className="text-lg text-muted">
          {booking.courtAddress}, {booking.courtDistrict}
        </p>
        <p className="mt-1 text-lg">
          Giá <strong>{money(booking.totalPrice)}</strong>, người đặt{' '}
          {booking.customerName}
        </p>
      </div>
      <div className="grid gap-5">
        <Status ref={status} booking={booking} now={now} />
        {isMine && canCancel(booking, now) && (
          <CancelButton
            booking={booking}
            // The button is about to disappear, and the focus with it.
            onCancelled={() => status.current?.focus()}
          />
        )}
        {isMine &&
          booking.status === 'CONFIRMED' &&
          !canCancel(booking, now) && (
            <p>Chỉ hủy được khi còn ít nhất 2 giờ mới tới giờ chơi.</p>
          )}
      </div>
    </div>
  );
}

/** The page of the court, with the same day and hours chosen. */
function courtAddress({ courtId, startAt, endAt }: Booking): string {
  const start = new Date(startAt);
  const minutes = (Date.parse(endAt) - start.getTime()) / 60_000;
  return `/courts/${courtId}?date=${vietnamDate(start)}&start=${vietnamTime(start)}&minutes=${minutes}`;
}

const PANELS = {
  PENDING: 'bg-ball',
  CONFIRMED: 'bg-ink text-white',
  CANCELLED: 'bg-[#d8e0e6]',
  EXPIRED: 'bg-[#d8e0e6]',
};

function Status({
  ref,
  booking,
  now,
}: {
  ref: Ref<HTMLElement>;
  booking: Booking;
  now: Date;
}) {
  const { status, startAt, expiresAt } = booking;
  return (
    <section ref={ref} tabIndex={-1} className={`p-5 ${PANELS[status]}`}>
      {/* Screen readers read it out when it changes. */}
      <div role="status">
        <h2 className="text-2xl">{STATUSES[status].name}</h2>
      </div>
      {status === 'PENDING' && (
        <>
          {expiresAt && <TimeLeft until={new Date(expiresAt)} />}
          <p className="mt-2">
            Chủ sân chưa xác nhận khi hết giờ thì lượt đặt tự hết hạn. Trang này
            tự cập nhật, bạn không cần tải lại.
          </p>
        </>
      )}
      {status === 'CONFIRMED' && (
        <p className="mt-2">Chủ sân đã nhận lượt đặt này.</p>
      )}
      {status === 'CANCELLED' && (
        <p className="mt-2">Giờ này đã mở lại cho người khác đặt.</p>
      )}
      {status === 'EXPIRED' && (
        <p className="mt-2">
          Chủ sân không xác nhận trong 10 phút nên chỗ này không còn được giữ.{' '}
          {Date.parse(startAt) > now.getTime() && (
            <Link to={courtAddress(booking)} className="underline">
              Đặt lại giờ này
            </Link>
          )}
        </p>
      )}
    </section>
  );
}

/** At zero it does not say "expired": only the API knows, and it may take a minute. */
function TimeLeft({ until }: { until: Date }) {
  const left = timeLeft(until, useNow(1_000));

  return left ? (
    <p className="mt-2 text-lg">
      Chỗ này được giữ thêm{' '}
      <span role="timer" className="text-3xl font-extrabold tabular-nums">
        {left}
      </span>
    </p>
  ) : (
    <p className="mt-2 text-lg">Hết giờ giữ chỗ, đang cập nhật…</p>
  );
}

function CancelButton({
  booking,
  onCancelled,
}: {
  booking: Booking;
  onCancelled: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useCancel(booking);

  return (
    <div className="grid justify-items-start gap-3">
      <FormError error={cancel.error} />
      <button
        type="button"
        className="button-quiet"
        disabled={cancel.isPending}
        onClick={() => dialog.current?.showModal()}
      >
        Hủy đặt sân
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="cancel-title"
        className="m-auto max-w-sm p-6 text-ink backdrop:bg-ink/60"
      >
        <h2 id="cancel-title">Hủy lượt đặt này?</h2>
        <p className="mt-2">Giờ này sẽ mở lại cho người khác đặt.</p>
        {/* Every button of such a form closes the dialog. */}
        <form method="dialog" className="mt-5 flex flex-wrap gap-3">
          <button type="submit" className="button-quiet">
            Giữ lại
          </button>
          <button
            type="submit"
            className="button"
            onClick={() => cancel.mutate(undefined, { onSuccess: onCancelled })}
          >
            Hủy đặt sân
          </button>
        </form>
      </dialog>
    </div>
  );
}
