import { useQuery } from '@tanstack/react-query';
import { getMe } from '../api/endpoints.ts';
import { isLoggedIn } from '../api/session.ts';

/** The logged-in user, or null for a guest. */
export function useMe() {
  return useQuery({
    queryKey: ['me'],
    // A guest needs no request: it would only answer 401.
    queryFn: () => (isLoggedIn() ? getMe() : null),
    staleTime: Infinity,
  });
}
