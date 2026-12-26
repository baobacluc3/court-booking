import { fireEvent, screen } from '@testing-library/react';
import { fakeApi, openApp, refuse } from './test-utils.tsx';

const noBookings = { data: [], meta: { page: 1, limit: 10, total: 0 } };
const answers = {
  'GET /users/me': () =>
    Response.json({ id: 'u1', fullName: 'Nguyễn Văn An', role: 'USER' }),
  'GET /bookings/me': () => Response.json(noBookings),
};

it('shows a page of its own for an unknown address', () => {
  const requests = fakeApi({});
  openApp('/khong-co');

  screen.getByRole('heading', { name: 'Không có trang này' });
  expect(document.title).toBe('Không có trang này | Đặt sân');
  expect(requests).toEqual([]);
});

it('says so when a logout fails', async () => {
  localStorage.setItem('session', '1');
  fakeApi({ ...answers, 'POST /auth/logout': () => refuse(503, 'UNKNOWN') });
  openApp('/bookings');

  fireEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));

  await screen.findByText(/^Chưa đăng xuất được/);
  screen.getByText('Nguyễn Văn An');
});

it('is never just white, also when a page breaks', async () => {
  localStorage.setItem('session', '1');
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  // To the API /bookings/me is a list. This page expects one booking.
  fakeApi(answers);
  openApp('/bookings/me');

  await screen.findByRole('heading', { name: 'Trang này gặp lỗi' });
  log.mockRestore();
});
