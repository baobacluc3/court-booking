import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { App } from './App.tsx';

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

function openPage(path: string) {
  // No retry: a test must not wait for the second attempt.
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('App', () => {
  it('shows how many courts the API has', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ data: [], meta: { total: 30 } }),
    );
    openPage('/');

    await screen.findByText('Đang có 30 sân.');
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/courts?limit=1');
  });

  it('says so when the API fails', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ data: [], meta: { total: 30 } }, { status: 503 }),
    );
    openPage('/');

    await screen.findByText(
      'Không tải được danh sách sân. Thử lại sau ít phút.',
    );
  });

  it('shows a page of its own for an unknown address', () => {
    openPage('/khong-co');

    screen.getByRole('heading', { name: 'Không có trang này' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
