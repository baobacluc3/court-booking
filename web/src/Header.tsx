import { useMutation } from '@tanstack/react-query';
import { Link, useLocation } from 'react-router';
import { logout } from './api/session.ts';
import { useMe } from './auth/use-me.ts';

export function Header() {
  return (
    <header className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
      <Link to="/" className="flex items-center gap-2 text-xl font-extrabold">
        <Ball />
        Đặt sân
      </Link>
      <Account />
    </header>
  );
}

function Account() {
  const { pathname, search } = useLocation();
  const me = useMe();
  const leave = useMutation({
    mutationFn: logout,
    // A page load, so that nothing of this user stays in memory.
    onSuccess: () => window.location.assign('/'),
  });

  if (me.data === undefined) {
    return null; // not known yet
  }
  if (me.data === null) {
    const isLoginPage = pathname === '/login' || pathname === '/register';
    return (
      !isLoginPage && (
        <Link
          to="/login"
          state={{ from: pathname + search }}
          className="button-quiet"
        >
          Đăng nhập
        </Link>
      )
    );
  }
  return (
    <div className="flex items-center gap-4">
      <span className="max-w-40 truncate">{me.data.fullName}</span>
      <button
        type="button"
        className="button-quiet"
        disabled={leave.isPending}
        onClick={() => leave.mutate()}
      >
        Đăng xuất
      </button>
    </div>
  );
}

function Ball() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7">
      <circle cx="12" cy="12" r="11" className="fill-ball" />
      <path
        d="M4.5 4.5a10.5 10.5 0 0 1 0 15M19.5 4.5a10.5 10.5 0 0 0 0 15"
        fill="none"
        stroke="#fff"
        strokeWidth="2"
      />
      <circle
        cx="12"
        cy="12"
        r="11"
        fill="none"
        className="stroke-ink"
        strokeWidth="1.5"
      />
    </svg>
  );
}
