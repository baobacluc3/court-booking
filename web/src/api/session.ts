import { ApiError, type Method, type RequestOptions, send } from './client.ts';

// Keeps the login alive. Both tokens are httpOnly cookies, so no script can read
// them, this file included. The API accepts a refresh token once. Sending the
// same one twice ends the login, so only one refresh may run at a time, counting
// all tabs of the browser.

/**
 * Says that somebody is logged in. It is in localStorage, which all tabs share,
 * and it gets another random value with every login and refresh. Not a secret.
 */
const KEY = 'session';
const session = () => localStorage.getItem(KEY);
const renewed = () => localStorage.setItem(KEY, String(Math.random()));
const ended = () => localStorage.removeItem(KEY);

export const isLoggedIn = () => session() !== null;

/** One at a time in all tabs. Without HTTPS only localhost has these locks. */
const exclusive = <T>(work: () => Promise<T>): Promise<T> =>
  navigator.locks ? navigator.locks.request('session', work) : work();

export const login = (credentials: { email: string; password: string }) =>
  exclusive(async () => {
    await send('POST', '/auth/login', { body: credentials, keepalive: true });
    renewed();
  });

export const logout = () =>
  exclusive(async () => {
    await send('POST', '/auth/logout', { keepalive: true });
    ended();
  });

/** Calls the API. When the access token has expired: refreshes it and tries once more. */
export async function api<T>(
  method: Method,
  path: string,
  options?: RequestOptions,
): Promise<T> {
  const before = session();
  try {
    return await send<T>(method, path, options);
  } catch (error) {
    if (isUnauthorized(error) && (await refresh(before))) {
      return send<T>(method, path, options);
    }
    throw error;
  }
}

/** True when there is a new access token. `before` is the session the failed call had. */
const refresh = (before: string | null) =>
  exclusive(async () => {
    if (!isLoggedIn()) {
      return false;
    }
    if (session() !== before) {
      // Another call or another tab has just done it. News from another tab may
      // come a moment late. This tab then refreshes too, already with the new
      // cookie, so that does no harm.
      return true;
    }
    try {
      await send('POST', '/auth/refresh', { keepalive: true });
    } catch (error) {
      if (!isUnauthorized(error)) {
        throw error; // no connection or a server error does not end the login
      }
      ended();
      return false;
    }
    renewed();
    return true;
  });

const isUnauthorized = (error: unknown) =>
  error instanceof ApiError && error.status === 401;

/** Starts the page over when it may still show somebody who has logged out. */
export function followOtherTabs(): void {
  // Another tab logged in or out. A refresh there changes one value to another.
  window.addEventListener('storage', ({ key, oldValue, newValue }) => {
    if (key === KEY && (oldValue === null || newValue === null)) {
      // Keeps the lock until the page is gone, so the reload cannot interrupt a refresh.
      void exclusive(() => new Promise<never>(() => location.reload()));
    }
  });
  // Back after a logout: the browser shows the page it kept in memory.
  window.addEventListener('pageshow', ({ persisted }) => {
    if (persisted) {
      location.reload();
    }
  });
}
