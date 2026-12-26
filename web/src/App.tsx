import { useQuery } from '@tanstack/react-query';
import { Link, Route, Routes } from 'react-router';

export function App() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <Routes>
        <Route index element={<HomePage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </main>
  );
}

/** Placeholder until phase W1. It shows that the browser reaches the API and the database. */
function HomePage() {
  const courts = useQuery({ queryKey: ['courts'], queryFn: countCourts });

  return (
    <>
      <h1 className="text-3xl font-bold">Đặt sân thể thao</h1>
      <p className="mt-2">
        {courts.isPending && 'Đang tải…'}
        {courts.isError && 'Không tải được danh sách sân. Thử lại sau ít phút.'}
        {courts.isSuccess && `Đang có ${courts.data} sân.`}
      </p>
    </>
  );
}

async function countCourts(): Promise<number> {
  const response = await fetch('/api/v1/courts?limit=1');
  if (!response.ok) {
    throw new Error(`GET /courts answered ${response.status}`);
  }
  const page = (await response.json()) as { meta: { total: number } };
  return page.meta.total;
}

function NotFoundPage() {
  return (
    <>
      <h1 className="text-3xl font-bold">Không có trang này</h1>
      <p className="mt-2">
        Địa chỉ có thể đã bị gõ sai.{' '}
        <Link to="/" className="underline">
          Về trang chủ
        </Link>
      </p>
    </>
  );
}
