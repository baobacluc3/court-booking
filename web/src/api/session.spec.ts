import { fakeApi, refuse } from '../test-utils.tsx';
import { api, isLoggedIn, login, logout } from './session.ts';

const noContent = () => new Response(null, { status: 204 });
const credentials = { email: 'an@example.com', password: 'mat-khau-cua-an' };

/** Answers like the real API: the access token has expired until it is refreshed. */
function apiWithExpiredToken(refresh: () => Response = noContent) {
  let expired = true;
  return fakeApi({
    'POST /auth/login': noContent,
    'POST /auth/logout': noContent,
    'POST /auth/refresh': () => {
      const answer = refresh();
      expired = !answer.ok;
      return answer;
    },
    'GET /users/me': () =>
      expired ? refuse(401, 'UNAUTHORIZED') : Response.json({ id: 'u1' }),
  });
}
const pathsOf = (requests: Request[]) =>
  requests.map((request) => new URL(request.url).pathname.slice(7));

beforeEach(() => {
  // happy-dom has no locks. This one runs the work one by one, like a browser.
  let queue: Promise<unknown> = Promise.resolve();
  vi.stubGlobal('navigator', {
    locks: {
      request: (_name: string, work: () => Promise<unknown>) => {
        const result = queue.then(work);
        queue = result.catch(() => undefined);
        return result;
      },
    },
  });
});

describe('session', () => {
  it('remembers a login and a logout, but no token', async () => {
    fakeApi({ 'POST /auth/login': noContent, 'POST /auth/logout': noContent });

    await login(credentials);
    expect(isLoggedIn()).toBe(true);
    expect(localStorage.getItem('session')).toMatch(/^[\d.e-]+$/);

    await logout();
    expect(isLoggedIn()).toBe(false);
  });

  it('is not logged in after a wrong password, and does not refresh', async () => {
    const requests = fakeApi({
      'POST /auth/login': () => refuse(401, 'INVALID_CREDENTIALS'),
    });

    await expect(login(credentials)).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(isLoggedIn()).toBe(false);
    expect(requests).toHaveLength(1);
  });

  it('refreshes an expired token and repeats the request', async () => {
    const requests = apiWithExpiredToken();
    await login(credentials);

    await expect(api('GET', '/users/me')).resolves.toEqual({ id: 'u1' });
    expect(pathsOf(requests)).toEqual([
      '/auth/login',
      '/users/me',
      '/auth/refresh',
      '/users/me',
    ]);
  });

  it('refreshes once for requests that fail together', async () => {
    // The clock stands still: all of this may happen within one millisecond.
    vi.useFakeTimers({ toFake: ['Date'] });
    const requests = apiWithExpiredToken();
    await login(credentials);

    await Promise.all([1, 2, 3].map(() => api('GET', '/users/me')));

    expect(
      pathsOf(requests).filter((path) => path === '/auth/refresh'),
    ).toHaveLength(1);
    vi.useRealTimers();
  });

  it('ends the login when the refresh token is refused', async () => {
    const requests = apiWithExpiredToken(() =>
      refuse(401, 'INVALID_REFRESH_TOKEN'),
    );
    await login(credentials);

    await expect(api('GET', '/users/me')).rejects.toMatchObject({
      status: 401,
    });
    expect(isLoggedIn()).toBe(false);

    // From now on it does not ask for a refresh again.
    await expect(api('GET', '/users/me')).rejects.toMatchObject({
      status: 401,
    });
    expect(
      pathsOf(requests).filter((path) => path === '/auth/refresh'),
    ).toHaveLength(1);
  });

  it('keeps the login when the server fails during a refresh', async () => {
    apiWithExpiredToken(() => refuse(503, 'SERVICE_UNAVAILABLE'));
    await login(credentials);

    await expect(api('GET', '/users/me')).rejects.toMatchObject({
      status: 503,
    });
    expect(isLoggedIn()).toBe(true);
  });
});
