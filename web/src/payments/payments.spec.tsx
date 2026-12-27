import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { Booking, Payment, PaymentResult } from '../api/endpoints.ts';
import { paymentNote } from '../bookings/booking-rules.ts';
import { toInstant } from '../lib/vietnam-time.ts';
import { fakeApi, openApp, refuse } from '../test-utils.tsx';

const NOW = toInstant('2027-01-10', '20:15');
const booking: Booking = {
  id: 'b1',
  courtId: 'c1',
  courtName: 'Sân tennis Quận 7',
  courtDistrict: 'Quận 7',
  courtAddress: '7 Đường Số 7',
  userId: 'u1',
  customerName: 'Nguyễn Văn An',
  startAt: toInstant('2027-01-11', '18:00').toISOString(),
  endAt: toInstant('2027-01-11', '19:30').toISOString(),
  status: 'PENDING',
  expiresAt: toInstant('2027-01-10', '20:24').toISOString(),
  totalPrice: 300_000,
  paymentStatus: null,
  createdAt: NOW.toISOString(),
};
const payment: Payment = {
  id: 'p1',
  bookingId: 'b1',
  provider: 'fake',
  providerRef: 'fake_1',
  amount: 300_000,
  status: 'PENDING',
  createdAt: NOW.toISOString(),
};

/** The API with one booking and its payment. It returns whatever is in `state`. */
function paymentApi() {
  const state = { booking, payment };
  const answers = {
    'GET /users/me': () =>
      Response.json({ id: 'u1', fullName: 'An', role: 'USER' }),
    'GET /bookings/b1': (): Response | Promise<Response> =>
      Response.json(state.booking),
    'POST /bookings/b1/payments': () =>
      Response.json(state.payment, { status: 201 }),
    'GET /fake-gateway/fake_1': () => Response.json(state.payment),
    'POST /fake-gateway/fake_1': async (request: Request) => {
      const { type } = (await request.json()) as { type: PaymentResult };
      const paid = type === 'payment.succeeded';
      const status = paid ? 'SUCCEEDED' : 'FAILED';
      state.payment = { ...payment, status };
      state.booking = {
        ...booking,
        status: paid ? 'CONFIRMED' : 'PENDING',
        paymentStatus: status,
      };
      return Response.json(state.payment);
    },
  };
  return { state, answers };
}

/** An answer that is on its way until arrive() is called. */
function slowly(answer: (request: Request) => Response | Promise<Response>) {
  let arrive = () => {};
  const arrived = new Promise<void>((resolve) => (arrive = resolve));
  return {
    arrive,
    answer: async (request: Request) => {
      await arrived;
      return answer(request);
    },
  };
}

// The space in 300.000 ₫ is a non-breaking one.
const goToPayment = { name: /^Thanh toán 300\.000\s₫$/ };
const pay = { name: /^Trả 300\.000\s₫$/ };
const fail = { name: 'Thử trường hợp thanh toán thất bại' };
const press = async (button: { name: RegExp | string }) =>
  fireEvent.click(await screen.findByRole('button', button));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  localStorage.setItem('session', '1');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('paying for a booking', () => {
  it('leads over the gateway to a confirmed booking', async () => {
    fakeApi(paymentApi().answers);
    const app = openApp('/bookings/b1');

    await press(goToPayment);
    await screen.findByRole('heading', { name: 'Cổng thanh toán giả lập' });
    expect(app.address()).toBe('/fake-gateway/fake_1');
    screen.getByText('fake_1');
    await press(pay);

    await screen.findByRole('heading', { name: 'Đã xác nhận' });
    screen.getByText(/Đã thanh toán 300\.000 ₫ qua mạng/);
    expect(app.address()).toBe('/bookings/b1');
    expect(screen.queryByRole('button', goToPayment)).toBeNull();
  });

  it('offers to try again after a payment that failed', async () => {
    fakeApi(paymentApi().answers);
    openApp('/bookings/b1');

    await press(goToPayment);
    await press(fail);

    await screen.findByText(/Lần thanh toán vừa rồi không thành công/);
    screen.getByRole('heading', { name: 'Chờ xác nhận' });
    screen.getByRole('button', goToPayment);
  });

  it('never asks for the money again while the paid booking loads', async () => {
    const { answers } = paymentApi();
    fakeApi(answers);
    openApp('/bookings/b1');
    await press(goToPayment);
    await screen.findByRole('button', pay);

    fakeApi({ ...answers, 'GET /bookings/b1': () => new Promise(() => {}) });
    await press(pay);

    await screen.findByText('Đang tải lượt đặt…');
    expect(screen.queryByRole('button', goToPayment)).toBeNull();
  });

  it('does not ask for it either while the payment has no answer yet', async () => {
    const { answers } = paymentApi();
    fakeApi(answers);
    openApp('/bookings/b1');
    await press(goToPayment);
    await screen.findByRole('link', { name: /chưa trả tiền/ });

    fakeApi({
      ...answers,
      'POST /fake-gateway/fake_1': () => new Promise(() => {}),
      'GET /bookings/b1': () => new Promise(() => {}),
    });
    await press(pay);
    fireEvent.click(await screen.findByRole('link', { name: 'Xem lượt đặt' }));

    await screen.findByText('Đang tải lượt đặt…');
    expect(screen.queryByRole('button', goToPayment)).toBeNull();
  });

  it('updates the page of the booking when the answer arrives there', async () => {
    const { answers } = paymentApi();
    const { answer, arrive } = slowly(answers['POST /fake-gateway/fake_1']);
    fakeApi({ ...answers, 'POST /fake-gateway/fake_1': answer });
    openApp('/fake-gateway/fake_1');
    await press(pay);
    fireEvent.click(await screen.findByRole('link', { name: 'Xem lượt đặt' }));
    await screen.findByRole('heading', { name: 'Chờ xác nhận' });

    arrive();

    await screen.findByRole('heading', { name: 'Đã xác nhận' });
  });

  it('forgets the booking that was looked at while the answer was on its way', async () => {
    const { answers } = paymentApi();
    const { answer, arrive } = slowly(answers['POST /fake-gateway/fake_1']);
    fakeApi({ ...answers, 'POST /fake-gateway/fake_1': answer });
    openApp('/fake-gateway/fake_1');
    await press(pay);
    fireEvent.click(await screen.findByRole('link', { name: 'Xem lượt đặt' }));
    await press(goToPayment); // not paid yet, so the page offers it again
    await screen.findByRole('button', pay);
    arrive();
    await screen.findByText(/Giao dịch này đã kết thúc/);

    fakeApi({ ...answers, 'GET /bookings/b1': () => new Promise(() => {}) });
    fireEvent.click(screen.getByRole('link', { name: 'Xem lượt đặt' }));

    await screen.findByText('Đang tải lượt đặt…');
    expect(screen.queryByRole('button', goToPayment)).toBeNull();
  });

  it('is up to date in the list of bookings too', async () => {
    const { state, answers } = paymentApi();
    const meta = { page: 1, limit: 20, total: 1 };
    fakeApi({
      ...answers,
      'GET /bookings/me': () => Response.json({ data: [state.booking], meta }),
    });
    openApp('/bookings');
    await screen.findByText('Chưa thanh toán');
    fireEvent.click(screen.getByRole('link', { name: booking.courtName }));
    await press(goToPayment);
    await press(pay);
    await screen.findByRole('heading', { name: 'Đã xác nhận' });

    fireEvent.click(screen.getByRole('link', { name: 'Lượt đặt của tôi' }));

    await screen.findByText('Đã thanh toán');
  });

  it.each([
    [500, 'INTERNAL_SERVER_ERROR', /Máy chủ đang gặp lỗi/],
    [409, 'TOO_MANY_PAYMENTS', /đã lỗi quá nhiều lần/],
  ])(
    'says why no payment could be opened: %i %s',
    async (status, code, text) => {
      const { state, answers } = paymentApi();
      state.booking = { ...booking, paymentStatus: 'FAILED' };
      fakeApi({
        ...answers,
        'POST /bookings/b1/payments': () => refuse(status, code),
      });
      openApp('/bookings/b1');

      await press(goToPayment);

      await screen.findByText(text);
      // In place of the note about the payment before, which says "try again".
      expect(screen.getAllByRole('alert')).toHaveLength(1);
      screen.getByRole('button', goToPayment);
    },
  );

  it.each([
    ['16:01', true],
    ['15:59', false],
  ])(
    'at %s, for a booking at 18:00, warns that paying is final: %s',
    async (time, expected) => {
      vi.setSystemTime(toInstant('2027-01-11', time));
      fakeApi(paymentApi().answers);
      openApp('/bookings/b1');

      await screen.findByRole('button', goToPayment);
      const warning = screen.queryByText(
        /bạn thanh toán hoặc chủ sân xác nhận rồi thì không hủy được nữa/,
      );
      expect(warning !== null).toBe(expected);
    },
  );

  it.each([
    ['Thanh toán', 'POST /bookings/b1/payments', '/bookings/b1', goToPayment],
    ['Trả', 'POST /fake-gateway/fake_1', '/fake-gateway/fake_1', pay],
  ] as const)(
    'does not call back a customer who left after pressing "%s"',
    async (_name, request, from, button) => {
      const { answers } = paymentApi();
      const { answer, arrive } = slowly(answers[request]);
      fakeApi({
        ...answers,
        [request]: answer,
        'GET /courts': () =>
          Response.json({ data: [], meta: { page: 1, limit: 20, total: 0 } }),
      });
      const app = openApp(from);
      await press(button);

      fireEvent.click(screen.getByRole('link', { name: 'Đặt sân' }));
      await waitFor(() => expect(app.address()).toBe('/'));
      arrive();
      await act(() => vi.advanceTimersByTimeAsync(1_000));

      expect(app.address()).toBe('/');
    },
  );

  it('shows what became of a booking that cannot be paid any more', async () => {
    const { state, answers } = paymentApi();
    fakeApi({
      ...answers,
      'POST /bookings/b1/payments': () => {
        state.booking = { ...booking, status: 'EXPIRED' };
        return refuse(409, 'BOOKING_NOT_PAYABLE');
      },
    });
    const app = openApp('/bookings/b1');

    await press(goToPayment);

    await screen.findByRole('heading', { name: 'Đã hết hạn' });
    expect(app.address()).toBe('/bookings/b1');
    // The button is gone. The focus went to the status, not to the top of the page.
    expect(document.activeElement?.textContent).toMatch(/^Đã hết hạn/);
  });

  it('is only for the customer, not for the owner who looks at the booking', async () => {
    const { state, answers } = paymentApi();
    state.booking = { ...booking, userId: 'u2' };
    fakeApi(answers);
    openApp('/bookings/b1');

    await screen.findByRole('timer');
    await screen.findByRole('button', { name: 'Đăng xuất' }); // knows who it is
    expect(screen.queryByRole('button', goToPayment)).toBeNull();
  });
});

describe('FakeGatewayPage', () => {
  it('works for somebody who is not logged in', async () => {
    localStorage.clear();
    const requests = fakeApi(paymentApi().answers);
    openApp('/fake-gateway/fake_1');

    await screen.findByRole('button', pay);
    expect(requests).toHaveLength(1);
  });

  it('ignores the second tap of a double tap on the page before', async () => {
    const requests = fakeApi(paymentApi().answers);
    openApp('/fake-gateway/fake_1');

    for (const button of [pay, fail]) {
      fireEvent.click(await screen.findByRole('button', button), { detail: 2 });
    }
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(0);
  });

  it.each([
    ['the answer got lost', () => Promise.reject(new TypeError('no answer'))],
    ['another tab was faster', () => refuse(409, 'PAYMENT_ALREADY_FINISHED')],
  ])('finds out by itself that it is paid when %s', async (_why, answer) => {
    const { state, answers } = paymentApi();
    fakeApi({
      ...answers,
      'POST /fake-gateway/fake_1': async (request) => {
        await answers['POST /fake-gateway/fake_1'](request);
        return answer();
      },
    });
    const app = openApp('/fake-gateway/fake_1');

    await press(pay);

    await screen.findByRole('heading', { name: 'Đã xác nhận' });
    expect(app.address()).toBe('/bookings/b1');
    expect(state.payment.status).toBe('SUCCEEDED');
  });

  it('only leads on from a payment that was finished before', async () => {
    const { state, answers } = paymentApi();
    state.payment = { ...payment, status: 'SUCCEEDED' };
    fakeApi(answers);
    const app = openApp('/fake-gateway/fake_1');

    await screen.findByText(/Giao dịch này đã kết thúc/);
    expect(screen.queryByRole('button', pay)).toBeNull();
    expect(app.address()).toBe('/fake-gateway/fake_1');
    const link = screen.getByRole('link', { name: 'Xem lượt đặt' });
    expect(link.getAttribute('href')).toBe('/bookings/b1');
  });

  it('can be pressed again when the server had a problem', async () => {
    const { answers } = paymentApi();
    fakeApi({
      ...answers,
      'POST /fake-gateway/fake_1': () => refuse(502, 'WEBHOOK_FAILED'),
    });
    openApp('/fake-gateway/fake_1');

    await press(pay);

    await screen.findByText(/Máy chủ đang gặp lỗi/);
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>('button', pay).disabled).toBe(
        false,
      ),
    );
  });

  it.each([400, 404])(
    'says that there is no such payment for a %i',
    async (status) => {
      fakeApi({
        ...paymentApi().answers,
        'GET /fake-gateway/fake_1': () => refuse(status, 'PAYMENT_NOT_FOUND'),
      });
      openApp('/fake-gateway/fake_1');

      await screen.findByText(/Không có giao dịch nào ở địa chỉ này/);
    },
  );
});

describe('where the money is', () => {
  it.each<[Booking['status'], Booking['paymentStatus'], string, RegExp]>([
    ['CONFIRMED', 'SUCCEEDED', 'Đã thanh toán', /tới sân không phải trả thêm/],
    ['CONFIRMED', null, 'Trả tại sân', /Tiền sân 300\.000 ₫ trả tại sân/],
    ['CONFIRMED', 'PENDING', 'Trả tại sân', /Tiền sân 300\.000 ₫ trả tại sân/],
    ['CANCELLED', 'REFUND_REQUIRED', 'Chờ hoàn tiền', /đang chờ hoàn lại/],
    ['EXPIRED', 'REFUND_REQUIRED', 'Chờ hoàn tiền', /đang chờ hoàn lại/],
    ['PENDING', 'FAILED', 'Chưa thanh toán', /bạn chưa mất tiền/],
  ])('%s, payment %s: %s', async (status, paymentStatus, note, text) => {
    const { state, answers } = paymentApi();
    state.booking = { ...booking, status, paymentStatus };
    fakeApi(answers);
    openApp('/bookings/b1');

    await screen.findByText(text);
    expect(paymentNote(state.booking)).toBe(note);
    const button = screen.queryByRole('button', goToPayment);
    expect(button !== null).toBe(status === 'PENDING');
  });

  it('notices money that arrives after the owner has confirmed by hand', async () => {
    const { state, answers } = paymentApi();
    state.booking = {
      ...booking,
      status: 'CONFIRMED',
      paymentStatus: 'PENDING',
    };
    fakeApi(answers);
    openApp('/bookings/b1');
    await screen.findByText(/trả tại sân/);

    state.booking = { ...state.booking, paymentStatus: 'SUCCEEDED' };
    await act(() => vi.advanceTimersByTimeAsync(5_000));

    await screen.findByText(/tới sân không phải trả thêm/);
  });

  it('says nothing about money that never moved', async () => {
    const { state, answers } = paymentApi();
    state.booking = {
      ...booking,
      status: 'CANCELLED',
      paymentStatus: 'FAILED',
    };
    fakeApi(answers);
    openApp('/bookings/b1');

    await screen.findByRole('heading', { name: 'Đã hủy' });
    expect(screen.queryByText(/hoàn lại|thanh toán/)).toBeNull();
    expect(paymentNote(state.booking)).toBeNull();
  });

  it.each([
    ['SUCCEEDED', true],
    [null, false],
  ] as const)(
    'payment %s: the question before cancelling speaks of a refund: %s',
    async (paymentStatus, expected) => {
      const { state, answers } = paymentApi();
      state.booking = { ...booking, status: 'CONFIRMED', paymentStatus };
      fakeApi(answers);
      openApp('/bookings/b1');

      await press({ name: 'Hủy đặt sân' });

      const refund = within(screen.getByRole('dialog')).queryByText(
        /Số tiền bạn đã trả sẽ chờ hoàn lại/,
      );
      expect(refund !== null).toBe(expected);
    },
  );
});
