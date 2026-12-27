import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { Booking } from '../api/endpoints.ts';
import { toInstant } from '../lib/vietnam-time.ts';
import { fakeApi, openApp, refuse } from '../test-utils.tsx';

const NOW = toInstant('2027-01-10', '20:15');
const inMinutes = (minutes: number) =>
  new Date(NOW.getTime() + minutes * 60_000).toISOString();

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
  expiresAt: inMinutes(9.5),
  totalPrice: 300_000,
  paymentStatus: null,
  createdAt: inMinutes(-0.5),
};
const confirmed: Booking = { ...booking, status: 'CONFIRMED' };
const cancelled: Booking = { ...booking, status: 'CANCELLED' };
const listOf = (...data: Booking[]) =>
  Response.json({ data, meta: { page: 1, limit: 10, total: data.length } });
const answers = {
  'GET /users/me': () =>
    Response.json({ id: 'u1', fullName: 'An', email: 'an@x.vn', role: 'USER' }),
  'GET /bookings/b1': () => Response.json(booking),
};
const pathsOf = (requests: Request[]) =>
  requests.map(({ method, url }) => `${method} ${new URL(url).pathname}`);

beforeEach(() => {
  // Moves with the real time, so that Testing Library can wait as usual.
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  localStorage.setItem('session', '1');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('BookingPage', () => {
  it('shows the booking and counts down', async () => {
    fakeApi(answers);
    openApp('/bookings/b1');

    await screen.findByRole('heading', { name: 'Chờ xác nhận' });
    screen.getByRole('heading', { name: '18:00–19:30 Thứ Hai, 11/01/2027' });
    expect(screen.getByRole('timer').textContent).toMatch(/^9:(30|2\d)$/);

    await act(() => vi.advanceTimersByTimeAsync(31_000));
    expect(screen.getByRole('timer').textContent).toMatch(/^8:5\d$/);
  });

  it('turns to confirmed by itself, then stops asking', async () => {
    let current = booking;
    const requests = fakeApi({
      ...answers,
      'GET /bookings/b1': () => Response.json(current),
    });
    openApp('/bookings/b1');
    await screen.findByRole('heading', { name: 'Chờ xác nhận' });

    current = confirmed;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    await screen.findByRole('heading', { name: 'Đã xác nhận' });

    const count = requests.length;
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(requests).toHaveLength(count);
  });

  it('does not call it expired before the API does', async () => {
    fakeApi(answers);
    openApp('/bookings/b1');
    await screen.findByRole('timer');

    await act(() => vi.advanceTimersByTimeAsync(10 * 60_000));

    screen.getByText('Hết giờ giữ chỗ, đang cập nhật…');
    screen.getByRole('heading', { name: 'Chờ xác nhận' });
  });

  it('keeps the page when an update fails, and goes on asking', async () => {
    let answer = () => Response.json(booking);
    fakeApi({ ...answers, 'GET /bookings/b1': () => answer() });
    openApp('/bookings/b1');
    await screen.findByRole('heading', { name: 'Chờ xác nhận' });

    answer = () => {
      throw new TypeError('Failed to fetch');
    };
    await act(() => vi.advanceTimersByTimeAsync(30_000));
    screen.getByRole('heading', { name: 'Chờ xác nhận' });
    screen.getByText(/Không kết nối được máy chủ/);

    answer = () => Response.json(confirmed);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    screen.getByRole('heading', { name: 'Đã xác nhận' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('can be loaded again when the connection was gone at first', async () => {
    let answer = (): Response => {
      throw new TypeError('Failed to fetch');
    };
    fakeApi({ ...answers, 'GET /bookings/b1': () => answer() });
    openApp('/bookings/b1');
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    screen.getByText(/Không kết nối được máy chủ/);

    answer = () => Response.json(confirmed);
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    await screen.findByRole('heading', { name: 'Đã xác nhận' });
  });

  it('cancels only after a second question', async () => {
    let current = booking;
    const requests = fakeApi({
      ...answers,
      'GET /bookings/b1': () => Response.json(current),
      'POST /bookings/b1/cancel': () => {
        current = cancelled;
        return Response.json(current);
      },
    });
    openApp('/bookings/b1');

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đặt sân' }));
    const dialog = screen.getByRole('dialog', { name: 'Hủy lượt đặt này?' });
    expect(pathsOf(requests)).not.toContain('POST /api/v1/bookings/b1/cancel');

    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Hủy đặt sân' }),
    );
    await screen.findByRole('heading', { name: 'Đã hủy' });
    // The button is gone. The focus went to the status, not to the top of the page.
    expect(document.activeElement?.textContent).toMatch(/^Đã hủy/);
  });

  it('shows the real status when the cancellation is refused', async () => {
    let current = booking;
    fakeApi({
      ...answers,
      'GET /bookings/b1': () => Response.json(current),
      'POST /bookings/b1/cancel': () => {
        current = cancelled; // it worked the first time, but the answer got lost
        return refuse(409, 'BOOKING_NOT_CANCELLABLE');
      },
    });
    openApp('/bookings/b1');

    fireEvent.click(await screen.findByRole('button', { name: 'Hủy đặt sân' }));
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', {
        name: 'Hủy đặt sân',
      }),
    );

    await screen.findByRole('heading', { name: 'Đã hủy' });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('cannot cancel a confirmed booking less than 2 hours before it starts', async () => {
    fakeApi({
      ...answers,
      'GET /bookings/b1': () =>
        Response.json({ ...confirmed, startAt: inMinutes(119) }),
    });
    openApp('/bookings/b1');

    await screen.findByText(/Chỉ hủy được khi còn ít nhất 2 giờ/);
    expect(screen.queryByRole('button', { name: 'Hủy đặt sân' })).toBeNull();
  });

  it.each([
    ['offers the same hours again', 60, 1],
    ['does not offer hours that have passed', -60, 0],
  ])('after it expired, %s', async (_name, minutes, links) => {
    fakeApi({
      ...answers,
      'GET /bookings/b1': () =>
        Response.json({
          ...booking,
          status: 'EXPIRED',
          startAt: inMinutes(minutes),
        }),
    });
    openApp('/bookings/b1');

    await screen.findByRole('heading', { name: 'Đã hết hạn' });
    expect(
      screen.queryAllByRole('link', { name: 'Đặt lại giờ này' }),
    ).toHaveLength(links);
  });

  it('offers no cancellation to anybody else, such as the owner', async () => {
    fakeApi({
      ...answers,
      'GET /bookings/b1': () => Response.json({ ...booking, userId: 'u2' }),
    });
    openApp('/bookings/b1');

    await screen.findByRole('timer');
    expect(screen.queryByRole('button', { name: 'Hủy đặt sân' })).toBeNull();
  });

  it.each([
    [400, 'BAD_REQUEST'],
    [403, 'FORBIDDEN'],
    [404, 'BOOKING_NOT_FOUND'],
  ])('says that there is no such booking for a %i', async (status, code) => {
    fakeApi({ ...answers, 'GET /bookings/b1': () => refuse(status, code) });
    openApp('/bookings/b1');

    await screen.findByText(/hoặc thuộc về một tài khoản khác/);
  });

  it('asks a guest to log in, then comes back', async () => {
    localStorage.clear();
    fakeApi({
      ...answers,
      'POST /auth/login': () => new Response(null, { status: 204 }),
    });
    const app = openApp('/bookings/b1');

    fireEvent.change(await screen.findByLabelText('Email'), {
      target: { value: 'an@x.vn' },
    });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), {
      target: { value: 'mat-khau-cua-an' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await screen.findByRole('timer');
    expect(app.address()).toBe('/bookings/b1');
  });

  it('asks to log in again when the login is over', async () => {
    const app = openAppWithEndedLogin();

    await screen.findByRole('heading', { name: 'Đăng nhập' });
    await waitFor(() => expect(app.address()).toBe('/login'));
  });
});

/** The cookies are gone, but this browser still thinks that somebody is logged in. */
function openAppWithEndedLogin() {
  fakeApi({
    'GET /users/me': () => refuse(401, 'UNAUTHORIZED'),
    'POST /auth/refresh': () => refuse(401, 'INVALID_REFRESH_TOKEN'),
  });
  return openApp('/bookings/b1');
}

describe('MyBookingsPage', () => {
  it('lists the bookings with their status', async () => {
    fakeApi({
      ...answers,
      'GET /bookings/me': () => listOf(booking, { ...cancelled, id: 'b2' }),
    });
    openApp('/bookings');

    await screen.findByText('2 lượt, mới đặt đứng trước');
    screen.getByText('Chờ xác nhận');
    screen.getByText('Đã hủy');
    expect(
      screen
        .getAllByRole('link', { name: booking.courtName })
        .map((link) => link.getAttribute('href')),
    ).toEqual(['/bookings/b1', '/bookings/b2']);
  });

  it('says where the money is', async () => {
    fakeApi({
      ...answers,
      'GET /bookings/me': () =>
        listOf(
          { ...confirmed, id: 'b1', paymentStatus: 'SUCCEEDED' },
          { ...confirmed, id: 'b2' },
          { ...cancelled, id: 'b3', paymentStatus: 'REFUND_REQUIRED' },
          { ...cancelled, id: 'b4' },
        ),
    });
    openApp('/bookings');

    const rows = await screen.findAllByRole('listitem');
    expect(
      rows.map(
        (row) =>
          /Đã thanh toán|Trả tại sân|Chờ hoàn tiền/.exec(row.textContent)?.[0],
      ),
    ).toEqual(['Đã thanh toán', 'Trả tại sân', 'Chờ hoàn tiền', undefined]);
  });

  it('leads to the courts when there is nothing yet', async () => {
    fakeApi({ ...answers, 'GET /bookings/me': () => listOf() });
    openApp('/bookings');

    await screen.findByText(/Bạn chưa đặt sân nào/);
    screen.getByRole('link', { name: 'Tìm sân' });
  });
});
