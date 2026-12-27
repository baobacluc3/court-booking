import { focusManager } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import type { Booking, User } from '../api/endpoints.ts';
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
  expiresAt: new Date(NOW.getTime() + 8.5 * 60_000).toISOString(),
  totalPrice: 300_000,
  paymentStatus: null,
  createdAt: NOW.toISOString(),
};
const other: Booking = { ...booking, id: 'b2', customerName: 'Trần Thị Bình' };

/** The API of an owner. Whatever is in `waiting` is what it lists. */
function ownerApi(role: User['role'] = 'OWNER') {
  const state = { waiting: [booking, other] };
  const answers = {
    'GET /users/me': () => Response.json({ id: 'o1', fullName: 'Chủ', role }),
    'GET /bookings/pending': () =>
      Response.json({
        data: state.waiting,
        meta: { page: 1, limit: 100, total: state.waiting.length },
      }),
  };
  return { state, answers };
}
const confirmFirst = async () =>
  fireEvent.click(
    (await screen.findAllByRole('button', { name: 'Xác nhận' }))[0],
  );

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
  localStorage.setItem('session', '1');
});
afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

describe('ManagePage', () => {
  it('shows who waits, where, and for how long', async () => {
    fakeApi(ownerApi().answers);
    openApp('/manage');

    await screen.findByRole('heading', { name: 'Nguyễn Văn An' });
    expect(screen.getAllByText('18:00–19:30')).toHaveLength(2);
    expect(screen.getAllByText(/^8:(30|2\d)$/)).toHaveLength(2);
    screen.getByRole('link', { name: 'Chờ xác nhận 2' });
    expect(document.title).toBe('(2) Chờ xác nhận | Đặt sân');
  });

  it('confirms one booking, says so, and takes it off the list', async () => {
    const { state, answers } = ownerApi();
    fakeApi({
      ...answers,
      'POST /bookings/b1/confirm': () => {
        state.waiting = [other];
        return Response.json({ ...booking, status: 'CONFIRMED' });
      },
    });
    openApp('/manage');

    await confirmFirst();

    await screen.findByText(/Đã xác nhận 18:00–19:30.*cho Nguyễn Văn An/);
    await waitFor(() =>
      expect(screen.getAllByRole('button', { name: 'Xác nhận' })).toHaveLength(
        1,
      ),
    );
    expect(document.title).toBe('(1) Chờ xác nhận | Đặt sân');
  });

  it('does not let a double click confirm the next booking too', async () => {
    const { state, answers } = ownerApi();
    const requests = fakeApi({
      ...answers,
      'POST /bookings/b1/confirm': () => {
        state.waiting = [other];
        return Response.json({ ...booking, status: 'CONFIRMED' });
      },
      'POST /bookings/b2/confirm': () =>
        Response.json({ ...other, status: 'CONFIRMED' }),
    });
    openApp('/manage');
    await confirmFirst();
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { name: 'Nguyễn Văn An' }),
      ).toBeNull(),
    );

    // The next row has moved up to where the second click lands.
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận' }), {
      detail: 2,
    });
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(requests.filter(({ method }) => method === 'POST')).toHaveLength(1);
  });

  it('takes one confirmation at a time, so that no refusal goes unseen', async () => {
    fakeApi({
      ...ownerApi().answers,
      'POST /bookings/b1/confirm': () => new Promise(() => {}), // no answer yet
    });
    openApp('/manage');

    await confirmFirst();

    await waitFor(() =>
      expect(
        screen
          .getAllByRole<HTMLButtonElement>('button', { name: 'Xác nhận' })
          .map(({ disabled }) => disabled),
      ).toEqual([true, true]),
    );
  });

  it('says that a booking does not wait any more', async () => {
    const { state, answers } = ownerApi();
    fakeApi({
      ...answers,
      'POST /bookings/b1/confirm': () => {
        state.waiting = []; // both customers have cancelled meanwhile
        return refuse(409, 'BOOKING_NOT_PENDING');
      },
    });
    openApp('/manage');

    await confirmFirst();

    await screen.findByText('Lượt đặt này không còn chờ xác nhận.');
    await screen.findByText(/Không có lượt đặt nào đang chờ/);
    expect(screen.queryByRole('link', { name: 'Xem lượt đặt' })).toBeNull();
    expect(document.title).toBe('Chờ xác nhận | Đặt sân');
  });

  it('shows where to look when the answer got lost', async () => {
    const { state, answers } = ownerApi();
    fakeApi({
      ...answers,
      'POST /bookings/b1/confirm': () => {
        state.waiting = [other]; // the API has confirmed it
        throw new TypeError('Failed to fetch');
      },
    });
    openApp('/manage');

    await confirmFirst();

    await screen.findByText(/Có thể lượt đặt này đã được xác nhận rồi/);
    const link = screen.getByRole('link', { name: 'Xem lượt đặt' });
    expect(link.getAttribute('href')).toBe('/bookings/b1');
  });

  it('finds new bookings by itself, also in a hidden tab', async () => {
    const { state, answers } = ownerApi();
    state.waiting = [];
    fakeApi(answers);
    openApp('/manage');
    await screen.findByText(/Không có lượt đặt nào đang chờ/);

    focusManager.setFocused(false);
    state.waiting = [booking];
    await act(() => vi.advanceTimersByTimeAsync(15_000));

    screen.getByRole('heading', { name: 'Nguyễn Văn An' });
    expect(document.title).toBe('(1) Chờ xác nhận | Đặt sân');
  });

  it('says when it cannot find out what is new, and keeps the old list', async () => {
    const { answers } = ownerApi();
    fakeApi(answers);
    openApp('/manage');
    await screen.findByRole('heading', { name: 'Nguyễn Văn An' });

    fakeApi({
      ...answers,
      'GET /bookings/pending': () => {
        throw new TypeError('Failed to fetch');
      },
    });
    // The next request, and the two attempts after it.
    await act(() => vi.advanceTimersByTimeAsync(15_000 + 3_000));

    screen.getByText(/Không kết nối được máy chủ/);
    screen.getByRole('heading', { name: 'Nguyễn Văn An' });
  });

  it.each(['/manage', '/manage/upcoming'])(
    '%s is not for customers',
    async (page) => {
      const requests = fakeApi(ownerApi('USER').answers);
      openApp(page);

      await screen.findByRole('heading', {
        name: 'Trang này dành cho chủ sân',
      });
      expect(document.title).toBe('Trang này dành cho chủ sân | Đặt sân');
      expect(screen.queryByRole('link', { name: /Chờ xác nhận/ })).toBeNull();
      expect(requests.some(({ url }) => url.includes('/bookings/'))).toBe(
        false,
      );
    },
  );
});

describe('UpcomingPage', () => {
  /** `total` bookings are coming, and the API returns these ones. */
  const upcoming = (data: Booking[], total = data.length) => ({
    ...ownerApi().answers,
    'GET /bookings/upcoming': () =>
      Response.json({ data, meta: { page: 1, limit: 20, total } }),
  });
  const confirmed: Booking = { ...booking, status: 'CONFIRMED' };

  it('shows who comes next, and who still has to pay', async () => {
    fakeApi(
      upcoming([
        { ...confirmed, paymentStatus: 'SUCCEEDED' },
        { ...other, status: 'CONFIRMED' },
      ]),
    );
    openApp('/manage');

    fireEvent.click(await screen.findByRole('link', { name: 'Sắp tới' }));

    await screen.findByText('2 lượt, gần giờ chơi nhất đứng trước');
    const [first, second] = screen.getAllByRole('listitem');
    within(first).getByRole('link', { name: 'Nguyễn Văn An' });
    within(first).getByText('Sân tennis Quận 7');
    within(first).getByText('Đã thanh toán');
    within(second).getByRole('link', { name: 'Trần Thị Bình' });
    within(second).getByText('Trả tại sân');
    expect(document.title).toBe('Sắp tới | Đặt sân');
    // The links to the other list, here and in the header, are not marked.
    expect(
      screen
        .getAllByRole('link', { current: 'page' })
        .map((link) => link.textContent),
    ).toEqual(['Sắp tới']);
  });

  it('finds a booking that has just been paid by itself', async () => {
    fakeApi(upcoming([]));
    openApp('/manage/upcoming');
    await screen.findByText('Chưa có lượt nào sắp tới.');

    fakeApi(upcoming([confirmed]));
    await act(() => vi.advanceTimersByTimeAsync(15_000));

    screen.getByRole('link', { name: 'Nguyễn Văn An' });
  });

  it('has more than one page when there are many', async () => {
    const requests = fakeApi(upcoming([confirmed], 21));
    const app = openApp('/manage/upcoming');

    fireEvent.click(await screen.findByRole('link', { name: 'Trang sau' }));

    await screen.findByText('Trang 2/2');
    expect(app.address()).toBe('/manage/upcoming?page=2');
    expect(requests.at(-1)?.url).toMatch(/upcoming\?page=2&limit=20$/);
  });
});
