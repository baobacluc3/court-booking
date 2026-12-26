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
      // Bookings left in memory may belong to somebody who used this tab before.
      queryClient.removeQueries({ queryKey: ['bookings'] });
      return getMe();
    },
    onSuccess: (me) => queryClient.setQueryData(['me'], me),
    // The login itself may have worked, and only getMe() failed. Then ask again.
    onError: () => queryClient.invalidateQueries({ queryKey: ['me'] }),
  });
}
