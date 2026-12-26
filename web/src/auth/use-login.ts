import { useMutation, useQueryClient } from '@tanstack/react-query';
import { getMe, register } from '../api/endpoints.ts';
import { login } from '../api/session.ts';

export const useLogin = () => useAuthMutation(login);

export const useRegister = () =>
  useAuthMutation(async (input: Parameters<typeof register>[0]) => {
    await register(input);
    await login({ email: input.email, password: input.password });
  });

/** After this, useMe() has the user, and the login page sends them back. */
function useAuthMutation<T>(logIn: (input: T) => Promise<void>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: T) => {
      await logIn(input);
      return getMe();
    },
    onSuccess: (me) => {
      // Bookings left in memory may belong to somebody who used this tab before.
      queryClient.removeQueries({ queryKey: ['bookings'] });
      queryClient.setQueryData(['me'], me);
    },
  });
}
