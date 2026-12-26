import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api/client.ts';

/** A 4xx answer stays the same however often the request is repeated. */
function shouldRetry(failureCount: number, error: Error): boolean {
  const refused =
    error instanceof ApiError && error.status >= 400 && error.status < 500;
  return !refused && failureCount < 2;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      // networkMode: without a connection, fail now. By default a request waits for
      // the connection and is then sent on its own, long after the click.
      queries: { retry: shouldRetry, staleTime: 30_000, networkMode: 'always' },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}
