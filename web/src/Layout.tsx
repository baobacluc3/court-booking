import { useEffect, useRef } from 'react';
import { Outlet, useLocation, useNavigationType } from 'react-router';
import { Header } from './Header.tsx';

/** What every page shares. */
export function Layout() {
  const main = useStartOfPage();

  return (
    <div className="mx-auto max-w-5xl px-4 pb-16">
      <Header />
      <main ref={main} tabIndex={-1} className="pt-4 outline-none">
        <Outlet />
      </main>
    </div>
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
