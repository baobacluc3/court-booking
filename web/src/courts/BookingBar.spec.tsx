import { fireEvent, screen, within } from '@testing-library/react';
import type { Booking, Court } from '../api/endpoints.ts';
import { toInstant } from '../lib/vietnam-time.ts';
import { fakeApi, openApp, refuse } from '../test-utils.tsx';

const court: Court = {
  id: 'c1',
  ownerId: 'o1',
  name: 'Sân tennis Quận 7',
  sport: 'TENNIS',
  district: 'Quận 7',
  address: '7 Đường Số 7',
  pricePerHour: 200_000,
  openTime: '06:00',
  closeTime: '22:00',
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};
const at = (time: string) => toInstant('2027-01-11', time).toISOString();
const booking: Booking = {
  id: 'b1',
  courtId: 'c1',
  courtName: court.name,
  courtDistrict: court.district,
  courtAddress: court.address,
  userId: 'u1',
  customerName: 'Nguyễn Văn An',
  startAt: at('18:00'),
  endAt: at('19:30'),
  status: 'PENDING',
  expiresAt: '2027-01-10T14:00:00.000Z',
  totalPrice: 300_000,
  paymentStatus: null,
  createdAt: '2027-01-10T13:50:00.000Z',
};
const CHOSEN = '/courts/c1?date=2027-01-11&start=18:00&minutes=90';
const listOf = (...data: Booking[]) =>
  Response.json({ data, meta: { page: 1, limit: 10, total: data.length } });

/** The API with one court. `taken` closes 18:00 to 19:30, as after a booking. */
function courtApi() {
  const state = { taken: false };
  const answers = {
    'GET /users/me': () => Response.json({ id: 'u1', role: 'USER' }),
    'GET /courts/c1': () => Response.json(court),
    'GET /courts/c1/availability': () =>
      Response.json({
        date: '2027-01-11',
        slots: state.taken
          ? [
              { startAt: at('06:00'), endAt: at('18:00') },
              { startAt: at('19:30'), endAt: at('22:00') },
            ]
          : [{ startAt: at('06:00'), endAt: at('22:00') }],
      }),
    'GET /bookings/me': () => listOf(),
    'GET /bookings/b1': () => Response.json(booking),
  };
  return { state, answers };
}
const bookButton = () => screen.findByRole('button', { name: 'Đặt sân' });
const isBooking = ({ method, url }: Request) =>
  method === 'POST' && url.endsWith('/bookings');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: toInstant('2027-01-10', '20:50') });
  localStorage.setItem('session', '1');
});
afterEach(() => {
  vi.useRealTimers();
});

describe('BookingBar', () => {
  it('books the chosen hours and opens the booking', async () => {
    const { answers } = courtApi();
    const requests = fakeApi({
      ...answers,
      'POST /bookings': () => Response.json(booking, { status: 201 }),
    });
    const app = openApp(CHOSEN);

    fireEvent.click(await bookButton());

    await screen.findByRole('heading', { name: 'Chờ xác nhận' });
    expect(app.address()).toBe('/bookings/b1');
    expect(await requests.find(isBooking)!.json()).toEqual({
      courtId: 'c1',
      startAt: at('18:00'),
      endAt: at('19:30'),
    });
  });

  it('sends a guest to the login page instead', async () => {
    localStorage.clear();
    fakeApi(courtApi().answers);
    openApp(CHOSEN);

    await screen.findByRole('link', { name: 'Đăng nhập để đặt sân' });
    expect(screen.queryByRole('button', { name: 'Đặt sân' })).toBeNull();
  });

  it('says that somebody was faster and shows the new free hours', async () => {
    const { state, answers } = courtApi();
    fakeApi({
      ...answers,
      'POST /bookings': () => {
        state.taken = true;
        return refuse(409, 'SLOT_TAKEN');
      },
    });
    openApp(CHOSEN);

    fireEvent.click(await bookButton());

    await screen.findByText(/Giờ này vừa có người đặt/);
    await screen.findByRole('img', {
      name: 'Giờ trống: 06:00–18:00, 19:30–22:00',
    });
    expect(screen.queryByRole('radio', { name: '18:00' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đặt sân' })).toBeNull();

    // Another choice: the message is about the old one, so it goes.
    fireEvent.click(screen.getByRole('radio', { name: '20:00' }));
    await bookButton();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    [
      'the answer got lost',
      () => {
        throw new TypeError('Failed to fetch');
      },
    ],
    [
      'it was sent before and the hours are taken',
      () => refuse(409, 'SLOT_TAKEN'),
    ],
  ])('finds the booking that was made although %s', async (_name, answer) => {
    const requests = fakeApi({
      ...courtApi().answers,
      'GET /bookings/me': () =>
        listOf(
          { ...booking, id: 'b0', status: 'CANCELLED' },
          { ...booking, id: 'b2', startAt: at('17:00') },
          booking,
        ),
      'POST /bookings': answer,
    });
    const app = openApp(CHOSEN);

    fireEvent.click(await bookButton());

    await screen.findByRole('heading', { name: 'Chờ xác nhận' });
    expect(app.address()).toBe('/bookings/b1');
    expect(requests.filter(isBooking)).toHaveLength(1);
  });

  it('sends the visitor to look for it when nobody knows if it was booked', async () => {
    const offline = () => {
      throw new TypeError('Failed to fetch');
    };
    fakeApi({
      ...courtApi().answers,
      'POST /bookings': offline,
      'GET /bookings/me': offline,
    });
    openApp(CHOSEN);

    fireEvent.click(await bookButton());

    const bar = await screen.findByRole('region', { name: 'Bạn đang chọn' });
    await within(bar).findByText(/Không kết nối được máy chủ/);
    within(bar).getByText(/Có thể bạn đã đặt được giờ này rồi/);
    within(bar).getByRole('link', { name: 'Lượt đặt của tôi' });
  });

  it('can ask again who is logged in', async () => {
    let answer = () => refuse(403, 'FORBIDDEN'); // a 4xx fails at once
    fakeApi({ ...courtApi().answers, 'GET /users/me': () => answer() });
    openApp(CHOSEN);

    const again = await screen.findByRole('button', { name: 'Thử lại' });
    answer = () => Response.json({ id: 'u1', role: 'USER' });
    fireEvent.click(again);

    await bookButton();
  });

  it('warns when the owner’s confirmation would be final', async () => {
    fakeApi(courtApi().answers);
    vi.setSystemTime(toInstant('2027-01-11', '16:01'));
    openApp(CHOSEN);

    const bar = await screen.findByRole('region', { name: 'Bạn đang chọn' });
    within(bar).getByText(/không hủy được nữa/);
  });

  it('does not warn when there are 2 hours left', async () => {
    fakeApi(courtApi().answers);
    vi.setSystemTime(toInstant('2027-01-11', '16:00'));
    openApp(CHOSEN);

    const bar = await screen.findByRole('region', { name: 'Bạn đang chọn' });
    expect(within(bar).queryByText(/không hủy được nữa/)).toBeNull();
  });
});
