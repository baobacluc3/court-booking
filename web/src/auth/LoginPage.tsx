import { FormError } from '../ui/FormError.tsx';
import { TextField } from '../ui/TextField.tsx';
import { AuthPage } from './AuthPage.tsx';
import { useLogin } from './use-login.ts';

export function LoginPage() {
  const login = useLogin();

  return (
    <AuthPage
      title="Đăng nhập"
      other={{
        question: 'Chưa có tài khoản?',
        name: 'Đăng ký',
        to: '/register',
      }}
      aside={
        <DemoAccounts
          disabled={login.isPending}
          onChoose={(email, password) => login.mutate({ email, password })}
        />
      }
    >
      <form
        className="mt-6 grid gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          login.mutate({
            email: form.get('email') as string,
            password: form.get('password') as string,
          });
        }}
      >
        <TextField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          required
        />
        <TextField
          label="Mật khẩu"
          name="password"
          type="password"
          autoComplete="current-password"
          required
        />
        <FormError error={login.error} />
        <button type="submit" className="button" disabled={login.isPending}>
          Đăng nhập
        </button>
      </form>
    </AuthPage>
  );
}

const DEMO_ACCOUNTS = [
  { email: 'user1@example.com', role: 'Khách đặt sân' },
  { email: 'owner1@example.com', role: 'Chủ các sân có số lẻ ở cuối tên' },
  { email: 'owner2@example.com', role: 'Chủ các sân có số chẵn ở cuối tên' },
];

/** Only in a build that was given VITE_DEMO_PASSWORD. Everybody can read that password. */
function DemoAccounts({
  disabled,
  onChoose,
}: {
  disabled: boolean;
  onChoose: (email: string, password: string) => void;
}) {
  const password = import.meta.env.VITE_DEMO_PASSWORD;
  if (!password) {
    return null;
  }
  return (
    <section className="border-t-2 border-ink pt-4">
      <h2>Dùng thử, không cần đăng ký</h2>
      <p className="mt-1 text-muted">
        Vào thẳng bằng một tài khoản mẫu. Nhiều người dùng chung các tài khoản
        này, nên bạn có thể thấy lượt đặt của người khác.
      </p>
      <div className="mt-3 grid gap-2">
        {DEMO_ACCOUNTS.map(({ email, role }) => (
          <button
            key={email}
            type="button"
            className="button-quiet"
            disabled={disabled}
            onClick={() => onChoose(email, password)}
          >
            {role}
          </button>
        ))}
      </div>
    </section>
  );
}
