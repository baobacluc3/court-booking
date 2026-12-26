import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { ApiError } from './api/client.ts';
import { isLoggedIn } from './api/session.ts';

/** A 4xx answer stays the same however often the request is repeated. */
function shouldRetry(failureCount: number, error: Error): boolean {
  const refused =
    error instanceof ApiError && error.status >= 400 && error.status < 500;
  return !refused && failureCount < 2;
}

export function createQueryClient(): QueryClient {
  // A request may find out that the login is over. Forget the user then, and
  // RequireLogin shows the login page.
  const onError = () => {
    if (!isLoggedIn()) {
      client.setQueryData(['me'], null);
    }
  };
  const client = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      // networkMode: without a connection, fail now. By default a request waits for
      // the connection and is then sent on its own, long after the click.
      queries: { retry: shouldRetry, staleTime: 30_000, networkMode: 'always' },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
  return client;
}
