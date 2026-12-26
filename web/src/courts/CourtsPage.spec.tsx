import { fireEvent, screen } from '@testing-library/react';
import type { Court } from '../api/endpoints.ts';
import { fakeApi, openApp, refuse } from '../test-utils.tsx';

const court: Court = {
  id: 'c1',
  ownerId: 'o1',
  name: 'Sân tennis Quận 7',
  sport: 'TENNIS',
  district: 'Quận 7',
  address: '7 Đường Số 7',
  pricePerHour: 210_000,
  openTime: '06:00',
  closeTime: '24:00',
  isActive: true,
  createdAt: '2026-12-01T00:00:00.000Z',
};
const page = (total: number) =>
  Response.json({ data: [court], meta: { page: 1, limit: 10, total } });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CourtsPage', () => {
  it('lists the courts, cheapest first', async () => {
    const requests = fakeApi({ 'GET /courts': () => page(1) });
    openApp('/');

    await screen.findByRole('link', { name: 'Sân tennis Quận 7' });
    screen.getByText('1 sân, giá từ thấp đến cao');
    screen.getByText(/210\.000/);
    expect(new URL(requests[0].url).search).toBe(
      '?page=1&limit=10&sort=pricePerHour&order=asc',
    );
  });

  it('keeps the filters in the address and goes back to page 1', async () => {
    const requests = fakeApi({ 'GET /courts': () => page(30) });
    const app = openApp('/?page=2&district=Quận+7');
    await screen.findByText('Trang 2/3');

    fireEvent.click(screen.getByRole('radio', { name: 'Tennis' }));

    await screen.findByText('Trang 1/3');
    expect(app.address()).toBe('/?district=Quận+7&sport=TENNIS');
    expect(new URL(requests.at(-1)!.url).searchParams.get('sport')).toBe(
      'TENNIS',
    );
  });

  it('removes a filter from the address instead of leaving it empty', async () => {
    const requests = fakeApi({ 'GET /courts': () => page(1) });
    const app = openApp('/?maxPrice=200000');
    await screen.findByText('1 sân, giá từ thấp đến cao');

    fireEvent.change(screen.getByLabelText('Giá mỗi giờ'), {
      target: { value: '' },
    });

    expect(app.address()).toBe('/');
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    expect(requests[1].url).not.toContain('maxPrice');
  });

  it('offers to try again when the API fails', async () => {
    let broken = true;
    fakeApi({
      'GET /courts': () => (broken ? refuse(400, 'BAD_REQUEST') : page(1)),
    });
    openApp('/');
    await screen.findByRole('alert');

    broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    await screen.findByRole('link', { name: 'Sân tennis Quận 7' });
  });
});
