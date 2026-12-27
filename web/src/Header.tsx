import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, NavLink, useLocation } from 'react-router';
import { errorMessage } from './api/error-message.ts';
import { logout } from './api/session.ts';
import { useMe } from './auth/use-me.ts';
import { PENDING_BOOKINGS } from './bookings/use-bookings.ts';

export function Header() {
  return (
    <header className="flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 sm:gap-x-8">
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
    <>
      {/* On a narrow screen the links get their own line, under the rest. */}
      <nav className="order-last flex w-full gap-x-6 sm:order-none sm:w-auto">
        {me.data.role !== 'USER' && <PendingLink />}
        <NavLink to="/bookings" className={NAV_LINK}>
          Lượt đặt của tôi
        </NavLink>
      </nav>
      {/* A long name is cut short. It must not push the button to a new line. */}
      <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
        <span className="max-w-60 truncate">{me.data.fullName}</span>
        <button
          type="button"
          className="button-quiet shrink-0 px-4"
          disabled={leave.isPending}
          onClick={() => leave.mutate()}
        >
          Đăng xuất
        </button>
      </div>
      {leave.isError && (
        <p role="alert" className="order-last w-full text-danger">
          Chưa đăng xuất được. {errorMessage(leave.error)}
        </p>
      )}
    </>
  );
}

const NAV_LINK =
  'inline-flex min-h-11 items-center gap-2 font-semibold hover:underline aria-[current=page]:underline';

/** Only for owners. Asks every 15 seconds, also while they look at another tab. */
function PendingLink() {
  const pending = useQuery({
    ...PENDING_BOOKINGS,
    refetchInterval: 15_000,
    refetchIntervalInBackground: true,
  });
  const count = pending.data?.meta.total ?? 0;

  return (
    <NavLink to="/manage" end className={NAV_LINK}>
      Chờ xác nhận
      {count > 0 && (
        <span className="min-w-6 border border-ink bg-ball px-1.5 text-center tabular-nums">
          {count}
        </span>
      )}
    </NavLink>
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
