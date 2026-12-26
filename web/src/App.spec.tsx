import { screen } from '@testing-library/react';
import { fakeApi, openApp } from './test-utils.tsx';

afterEach(() => {
  vi.unstubAllGlobals();
});

it('shows a page of its own for an unknown address', () => {
  const requests = fakeApi({});
  openApp('/khong-co');

  screen.getByRole('heading', { name: 'Không có trang này' });
  expect(document.title).toBe('Không có trang này | Đặt sân');
  expect(requests).toEqual([]);
});
