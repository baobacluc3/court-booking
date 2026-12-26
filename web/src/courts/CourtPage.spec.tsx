import { focusManager } from '@tanstack/react-query';
import { act, fireEvent, screen } from '@testing-library/react';
import type { Court } from '../api/endpoints.ts';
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
  closeTime: '24:00',
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};
const TODAY = '2027-01-10';

/** Free from 06:00 to 08:00 and from 20:00 to 24:00. */
const freeSlots = (date: string) => [
  {
    startAt: toInstant(date, '06:00').toISOString(),
    endAt: toInstant(date, '08:00').toISOString(),
  },
  {
    startAt: toInstant(date, '20:00').toISOString(),
    endAt: toInstant(date, '24:00').toISOString(),
  },
];
const answers = {
  'GET /courts/c1': () => Response.json(court),
  'GET /courts/c1/availability': (request: Request) => {
    const date = new URL(request.url).searchParams.get('date')!;
    return Response.json({ date, slots: freeSlots(date) });
  },
};
const startTimes = () =>
  screen
    .getAllByRole<HTMLInputElement>('radio')
    .filter((radio) => radio.name === 'start')
    .map((radio) => radio.parentElement!.textContent);

beforeEach(() => {
  // Only the date is fake: Testing Library needs the real timers to wait.
  vi.useFakeTimers({ toFake: ['Date'], now: toInstant(TODAY, '20:15') });
});
afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});

describe('CourtPage', () => {
  it('offers only the hours of today that can still be booked', async () => {
    fakeApi(answers);
    openApp('/courts/c1');

    await screen.findByText('Giờ bắt đầu');
    // The API also says that 06:00 to 08:00 and 20:00 are free.
    expect(startTimes()).toEqual([
      '20:30',
      '21:00',
      '21:30',
      '22:00',
      '22:30',
      '23:00',
    ]);
    screen.getByRole('img', { name: 'Giờ trống: 20:15–24:00' });
  });

  it('keeps the choice in the address and shows the price', async () => {
    fakeApi(answers);
    const app = openApp('/courts/c1');

    fireEvent.click(await screen.findByRole('radio', { name: /11\/01/ }));
    fireEvent.click(await screen.findByRole('radio', { name: '06:30' }));
    fireEvent.click(screen.getByRole('radio', { name: '1,5 giờ' }));

    screen.getByText('06:30–08:00, Thứ Hai, 11/01/2027');
    screen.getByText(/300\.000/);
    expect(app.address()).toBe(
      '/courts/c1?date=2027-01-11&start=06:30&minutes=90',
    );
  });

  it('opens with the choice in the address, and writes midnight as 24:00', async () => {
    fakeApi(answers);
    openApp('/courts/c1?date=2027-01-11&start=22:00&minutes=120');

    await screen.findByText('22:00–24:00, Thứ Hai, 11/01/2027');
  });

  it('shortens the booking when the start leaves less time', async () => {
    fakeApi(answers);
    openApp('/courts/c1?date=2027-01-11&start=22:30&minutes=240');

    await screen.findByText('22:30–24:00, Thứ Hai, 11/01/2027');
  });

  it('chooses nothing when the start in the address is taken', async () => {
    fakeApi(answers);
    openApp('/courts/c1?date=2027-01-11&start=10:00');

    await screen.findByText('Giờ bắt đầu');
    expect(screen.queryByText('Thời lượng')).toBeNull();
  });

  it('does not take the start of a day that has passed over to today', async () => {
    fakeApi(answers);
    openApp('/courts/c1?date=2027-01-09&start=20:30&minutes=60');

    await screen.findByRole('radio', { name: '20:30' });
    expect(screen.queryByText('Thời lượng')).toBeNull();
  });

  it('writes the day next to the start, also when it is today', async () => {
    fakeApi(answers);
    const app = openApp('/courts/c1');

    fireEvent.click(await screen.findByRole('radio', { name: '20:30' }));

    expect(app.address()).toBe(`/courts/c1?date=${TODAY}&start=20:30`);
  });

  it('keeps the page and the choice when a later update fails', async () => {
    fakeApi(answers);
    openApp('/courts/c1?date=2027-01-11&start=22:00&minutes=120');
    await screen.findByText('22:00–24:00, Thứ Hai, 11/01/2027');

    const gone = () => refuse(404, 'COURT_NOT_FOUND');
    fakeApi({ 'GET /courts/c1': gone, 'GET /courts/c1/availability': gone });
    vi.setSystemTime(toInstant(TODAY, '20:16'));
    act(() => focusManager.setFocused(false));
    act(() => focusManager.setFocused(true)); // back from another app

    await screen.findByText('Sân này không còn nhận đặt.');
    screen.getByRole('heading', { name: court.name });
    screen.getByText('22:00–24:00, Thứ Hai, 11/01/2027');
  });

  it('says that nothing can be booked on a day', async () => {
    fakeApi({
      ...answers,
      'GET /courts/c1/availability': () =>
        Response.json({ date: TODAY, slots: [] }),
    });
    openApp('/courts/c1');

    await screen.findByText(/hiện không có giờ nào đặt được/);
    screen.getByRole('img', { name: 'Không có giờ nào đặt được' });
  });

  it('shows the page for unknown addresses when the court is hidden', async () => {
    fakeApi({ 'GET /courts/c1': () => refuse(404, 'COURT_NOT_FOUND') });
    openApp('/courts/c1');

    await screen.findByRole('heading', { name: 'Không có trang này' });
  });
});
