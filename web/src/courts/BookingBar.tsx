import { Link, useLocation } from 'react-router';
import { ApiError } from '../api/client.ts';
import type { Court } from '../api/endpoints.ts';
import { useMe } from '../auth/use-me.ts';
import { isTooLateToCancel } from '../bookings/booking-rules.ts';
import { useBook } from '../bookings/use-bookings.ts';
import { money } from '../lib/money.ts';
import { fullDate, timeRange, vietnamDate } from '../lib/vietnam-time.ts';
import { FormError } from '../ui/FormError.tsx';
import { LoadError } from '../ui/LoadError.tsx';
import { totalPrice } from './booking-times.ts';

interface Props {
  court: Court;
  now: Date;
  /** Missing when nothing is chosen, or when somebody has just booked it. */
  chosen?: { startAt: Date; endAt: Date };
}

/** What is chosen, and the button that books it. Stays at the bottom of the screen. */
export function BookingBar({ court, now, chosen }: Props) {
  const book = useBook();

  // An error stays, also when the hours it is about are not on offer any more.
  if (!chosen && !book.error) {
    return null;
  }
  return (
    <section
      aria-label="Bạn đang chọn"
      className="sticky bottom-0 -mx-4 grid gap-3 border-t-2 border-ink bg-white p-4"
    >
      <FormError error={book.error} />
      {mayBeBooked(book.error) && (
        <p>
          Có thể lượt đặt vẫn đã được ghi. Xem{' '}
          <Link to="/bookings" className="underline">
            Lượt đặt của tôi
          </Link>{' '}
          trước khi đặt lại.
        </p>
      )}
      {chosen && (
        <div className="grid items-center gap-x-6 gap-y-3 sm:grid-cols-[1fr_auto]">
          <div>
            <p className="text-lg font-bold tabular-nums">
              {timeRange(chosen.startAt, chosen.endAt)},{' '}
              {fullDate(vietnamDate(chosen.startAt))}
            </p>
            <p className="tabular-nums">
              Tạm tính{' '}
              <strong>
                {money(totalPrice(court.pricePerHour, minutesOf(chosen)))}
              </strong>
            </p>
            {isTooLateToCancel(chosen.startAt, now) && (
              <p>
                Còn dưới 2 giờ là đến giờ chơi: chủ sân xác nhận rồi thì bạn
                không hủy được nữa.
              </p>
            )}
          </div>
          <BookButton
            disabled={book.isPending}
            onClick={() =>
              book.mutate({
                courtId: court.id,
                startAt: chosen.startAt.toISOString(),
                endAt: chosen.endAt.toISOString(),
              })
            }
          />
        </div>
      )}
    </section>
  );
}

/** No answer, or a server in trouble: nobody knows if the booking was made. */
const mayBeBooked = (error: Error | null) =>
  error instanceof ApiError && (error.status === 0 || error.status >= 500);

const minutesOf = ({ startAt, endAt }: { startAt: Date; endAt: Date }) =>
  (endAt.getTime() - startAt.getTime()) / 60_000;

function BookButton({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}) {
  const me = useMe();
  const { pathname, search } = useLocation();

  if (me.data === null) {
    return (
      <Link
        to="/login"
        state={{ from: pathname + search }}
        className="button px-8"
      >
        Đăng nhập để đặt sân
      </Link>
    );
  }
  if (me.isError) {
    return <LoadError error={me.error} onRetry={() => me.refetch()} />;
  }
  return (
    <button
      type="button"
      className="button px-8"
      disabled={disabled || !me.data}
      onClick={onClick}
    >
      Đặt sân
    </button>
  );
}
