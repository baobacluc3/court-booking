import { Navigate, Outlet, useLocation } from 'react-router';
import type { User } from '../api/endpoints.ts';
import { LoadError } from '../ui/LoadError.tsx';
import { useMe } from './use-me.ts';

/**
 * Shows the routes inside it only to a logged-in user, or only to these roles.
 * This is for convenience. The API checks every request by itself.
 */
export function RequireLogin({ roles }: { roles?: User['role'][] }) {
  const me = useMe();
  const location = useLocation();

  if (me.isPending) {
    return <p role="status">Đang tải…</p>;
  }
  if (me.isError) {
    return <LoadError error={me.error} onRetry={() => me.refetch()} />;
  }
  if (me.data === null) {
    const from = location.pathname + location.search;
    return <Navigate to="/login" replace state={{ from }} />;
  }
  if (roles && !roles.includes(me.data.role)) {
    return (
      <>
        <h1>Trang này dành cho chủ sân</h1>
        <p className="mt-2">
          Bạn đang đăng nhập bằng {me.data.email}, tài khoản này không quản lý
          sân nào.
        </p>
      </>
    );
  }
  return <Outlet />;
}
