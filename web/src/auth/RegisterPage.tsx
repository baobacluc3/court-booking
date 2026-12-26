import { FormError } from '../ui/FormError.tsx';
import { TextField } from '../ui/TextField.tsx';
import { AuthPage } from './AuthPage.tsx';
import { useRegister } from './use-login.ts';

export function RegisterPage() {
  const register = useRegister();

  return (
    <AuthPage
      title="Đăng ký"
      other={{ question: 'Đã có tài khoản?', name: 'Đăng nhập', to: '/login' }}
    >
      <form
        className="mt-6 grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          register.mutate({
            fullName: form.get('fullName') as string,
            email: form.get('email') as string,
            password: form.get('password') as string,
          });
        }}
      >
        <TextField
          label="Họ tên"
          hint="Chủ sân sẽ thấy tên này"
          name="fullName"
          autoComplete="name"
          maxLength={100}
          required
        />
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
        <TextField
          label="Mật khẩu"
          hint="Từ 8 đến 72 ký tự"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          maxLength={72}
          required
        />
        <FormError error={register.error} />
        <button type="submit" className="button" disabled={register.isPending}>
          Đăng ký
        </button>
      </form>
    </AuthPage>
  );
}
