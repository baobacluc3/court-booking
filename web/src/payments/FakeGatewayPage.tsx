import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { MouseEvent } from 'react';
import { Link, Navigate, useParams } from 'react-router';
import { ApiError } from '../api/client.ts';
import {
  finishPayment,
  getPayment,
  type Payment,
  type PaymentResult,
} from '../api/endpoints.ts';
import { money } from '../lib/money.ts';
import { usePageTitle } from '../lib/use-page-title.ts';
import { NotFoundPage } from '../NotFoundPage.tsx';
import { FormError } from '../ui/FormError.tsx';
import { LoadError } from '../ui/LoadError.tsx';

/**
 * Plays the web site of a payment gateway. Like a real one, it knows the payment
 * and not the booking: what the money does there is up to the API.
 */
export function FakeGatewayPage() {
  const { providerRef = '' } = useParams();
  const payment = useQuery({
    queryKey: ['payments', providerRef],
    queryFn: () => getPayment(providerRef),
  });
  usePageTitle('Thanh toán');

  if (payment.isPending) {
    return <p role="status">Đang mở cổng thanh toán…</p>;
  }
  if (!payment.data) {
    const error = payment.error!;
    const unknown =
      error instanceof ApiError && [400, 404].includes(error.status);
    return unknown ? (
      <NotFoundPage reason="Không có giao dịch nào ở địa chỉ này." />
    ) : (
      <LoadError error={error} onRetry={() => payment.refetch()} />
    );
  }
  return (
    <div className="max-w-lg">
      <h1>Cổng thanh toán giả lập</h1>
      <p className="mt-2 text-lg text-muted">
        Trang này đóng vai trang web của một cổng thanh toán. Không có tiền
        thật, không cần nhập thẻ.
      </p>
      <dl className="mt-6 grid gap-3 bg-white p-5">
        <div>
          <dt className="text-muted">Số tiền</dt>
          <dd className="text-3xl font-extrabold tabular-nums">
            {money(payment.data.amount)}
          </dd>
        </div>
        <div>
          <dt className="text-muted">Mã giao dịch</dt>
          <dd className="break-all">{payment.data.providerRef}</dd>
        </div>
      </dl>
      <Actions payment={payment.data} />
    </div>
  );
}

function Actions({ payment }: { payment: Payment }) {
  const finish = useFinish(payment);
  const booking = `/bookings/${payment.bookingId}`;
  const press = ({ detail }: MouseEvent, result: PaymentResult) => {
    // Not for the second tap of a double tap on "Thanh toán": this page may have
    // opened in between, with one of its buttons right under the finger.
    if (detail < 2) {
      finish.mutate(result);
    }
  };

  if (payment.status !== 'PENDING') {
    // Always with "replace": Back must not lead to a payment that is finished.
    if (!finish.isIdle) {
      return <Navigate to={booking} replace />; // finished here, just now
    }
    return (
      <p role="status" className="mt-6">
        Giao dịch này đã kết thúc.{' '}
        <Link to={booking} replace className="underline">
          Xem lượt đặt
        </Link>
      </p>
    );
  }
  return (
    <div className="mt-6 grid gap-3">
      <FormError error={finish.error} />
      <button
        type="button"
        className="button"
        disabled={finish.isPending}
        onClick={(event) => press(event, 'payment.succeeded')}
      >
        Trả {money(payment.amount)}
      </button>
      <button
        type="button"
        className="button-quiet"
        disabled={finish.isPending}
        onClick={(event) => press(event, 'payment.failed')}
      >
        Thử trường hợp thanh toán thất bại
      </button>
      <p className="mt-2">
        <Link to={booking} replace className="underline">
          {/* After a press, nobody can say any more that it is not paid. */}
          {finish.isIdle ? 'Quay lại lượt đặt, chưa trả tiền' : 'Xem lượt đặt'}
        </Link>
      </p>
    </div>
  );
}

function useFinish({ providerRef, bookingId }: Payment) {
  const queryClient = useQueryClient();
  // Without an old copy, the page of the booking cannot ask for the money again
  // while it loads.
  const forgetBooking = () =>
    queryClient.removeQueries({
      queryKey: ['bookings', bookingId],
      type: 'inactive', // not while that page is open: it gets updated below
    });

  return useMutation({
    mutationFn: (result: PaymentResult) => finishPayment(providerRef, result),
    onMutate: forgetBooking, // already now: the answer may be slow, or get lost
    onSuccess: (finished) =>
      queryClient.setQueryData(['payments', providerRef], finished),
    // The answer may have got lost on the way, or another tab was faster. The
    // payment is finished all the same.
    onError: () =>
      void queryClient.invalidateQueries({
        queryKey: ['payments', providerRef],
      }),
    onSettled: () => {
      forgetBooking(); // the customer may have looked at it in the meantime
      void queryClient.invalidateQueries({ queryKey: ['bookings'] });
    },
  });
}
