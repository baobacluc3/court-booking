import { Link } from 'react-router';
import { usePageTitle } from './lib/use-page-title.ts';

export function NotFoundPage({
  reason = 'Địa chỉ có thể đã bị gõ sai.',
}: {
  reason?: string;
}) {
  usePageTitle('Không có trang này');
  return (
    <>
      <h1>Không có trang này</h1>
      <p className="mt-2">
        {reason}{' '}
        <Link to="/" className="underline">
          Xem tất cả sân
        </Link>
      </p>
    </>
  );
}
