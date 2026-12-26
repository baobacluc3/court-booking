import { useEffect, useRef } from 'react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router';

/** What every page shares. */
export function Layout() {
  const main = useStartOfPage();

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16">
      <header className="flex min-h-16 items-center">
        <Link to="/" className="flex items-center gap-2 text-xl font-extrabold">
          <Ball />
          Đặt sân
        </Link>
      </header>
      <main ref={main} tabIndex={-1} className="pt-4 outline-none">
        <Outlet />
      </main>
    </div>
  );
}

function Ball() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-7">
      <circle cx="12" cy="12" r="11" className="fill-ball" />
      <path
        d="M4.5 4.5a10.5 10.5 0 0 1 0 15M19.500 4.500a10.500 10.500 0 0 0 0 15"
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

/**
 * A link here changes the page without a page load, so the browser keeps the old
 * scroll position and focus. This starts the new page at its top, for the eyes
 * and for screen readers. Back and Forward are left to the browser.
 */
function useStartOfPage() {
  const { pathname } = useLocation();
  const navigationType = useNavigationType();
  const main = useRef<HTMLElement>(null);
  const shown = useRef(pathname);

  useEffect(() => {
    if (shown.current === pathname) {
      return;
    }
    shown.current = pathname;
    if (navigationType !== 'POP') {
      window.scrollTo(0, 0);
      main.current?.focus({ preventScroll: true });
    }
  }, [pathname, navigationType]);

  return main;
}
