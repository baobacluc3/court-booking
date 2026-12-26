import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { usePageTitle } from '../lib/use-page-title.ts';
import { useMe } from './use-me.ts';

/** What the login and register pages share. Sends a logged-in user back. */
export function AuthPage({
  title,
  other,
  aside,
  children,
}: {
  title: string;
  other: { question: string; name: string; to: string };
  aside?: ReactNode;
  children: ReactNode;
}) {
  usePageTitle(title);
  const me = useMe();
  // The page that the visitor came from, with the court and hours chosen there.
  const location = useLocation();
  const state = location.state as { from?: string } | null;

  if (me.data) {
    return <Navigate to={state?.from ?? '/'} replace />;
  }
  return (
    <div className="grid items-start gap-x-16 gap-y-10 md:grid-cols-2">
      <div>
        <h1>{title}</h1>
        {children}
        <p className="mt-6">
          {other.question}{' '}
          <Link to={other.to} state={state} className="underline">
            {other.name}
          </Link>
        </p>
      </div>
      {aside}
    </div>
  );
}
