import { fireEvent, screen, waitFor } from '@testing-library/react';
import { fakeApi, openApp, refuse } from '../test-utils.tsx';

const an = {
  id: 'u1',
  email: 'an@example.com',
  fullName: 'Nguyễn Văn An',
  role: 'USER',
  createdAt: '2026-12-01T00:00:00.000Z',
};
const noContent = () => new Response(null, { status: 204 });
const CHOSEN = '/courts/c1?date=2027-01-11&start=18:00&minutes=90';
const answers = {
  'GET /courts/c1': () => refuse(404, 'COURT_NOT_FOUND'), // the page itself does not matter here
  'GET /users/me': () => Response.json(an),
  'POST /auth/login': noContent,
  'POST /auth/register': () => Response.json(an, { status: 201 }),
};
const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('LoginPage', () => {
  it('goes back to the court, the day and the hours that were chosen', async () => {
    fakeApi(answers);
    const app = openApp(CHOSEN);
    fireEvent.click(await screen.findByRole('link', { name: 'Đăng nhập' }));

    type(/Email/, an.email);
    type(/Mật khẩu/, 'mat-khau-cua-an');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await screen.findByText('Nguyễn Văn An');
    await waitFor(() => expect(app.address()).toBe(CHOSEN));
  });

  it('says that the password is wrong and stays', async () => {
    fakeApi({
      'POST /auth/login': () => refuse(401, 'INVALID_CREDENTIALS'),
    });
    const app = openApp('/login');

    type(/Email/, an.email);
    type(/Mật khẩu/, 'sai-mat-khau');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await screen.findByText('Email hoặc mật khẩu không đúng.');
    expect(app.address()).toBe('/login');
  });

  it('finds the user after all when only the question after the login failed', async () => {
    let calls = 0;
    fakeApi({
      ...answers,
      'GET /users/me': () =>
        ++calls === 1 ? refuse(500, 'INTERNAL_ERROR') : Response.json(an),
    });
    openApp('/login');

    type(/Email/, an.email);
    type(/Mật khẩu/, 'mat-khau-cua-an');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await screen.findByText('Nguyễn Văn An');
  });

  it('shows the demo accounts only in a build that has their password', async () => {
    const requests = fakeApi(answers);
    openApp('/login');
    expect(screen.queryByText(/Dùng thử/)).toBeNull();

    vi.stubEnv('VITE_DEMO_PASSWORD', 'demo-password');
    openApp('/login');
    fireEvent.click(screen.getByRole('button', { name: 'Khách đặt sân' }));

    await screen.findByText('Nguyễn Văn An');
    expect(await requests[0].json()).toEqual({
      email: 'user1@example.com',
      password: 'demo-password',
    });
  });
});

describe('RegisterPage', () => {
  it('creates the account, logs in and goes back', async () => {
    const requests = fakeApi(answers);
    const app = openApp(CHOSEN);
    fireEvent.click(await screen.findByRole('link', { name: 'Đăng nhập' }));
    fireEvent.click(screen.getByRole('link', { name: 'Đăng ký' }));

    type(/Họ tên/, an.fullName);
    type(/Email/, an.email);
    type(/Mật khẩu/, 'mat-khau-cua-an');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng ký' }));

    await screen.findByText('Nguyễn Văn An');
    await waitFor(() => expect(app.address()).toBe(CHOSEN));
    const sent = requests.filter((request) => request.method === 'POST');
    expect(await sent[0].json()).toEqual({
      fullName: an.fullName,
      email: an.email,
      password: 'mat-khau-cua-an',
    });
    expect(sent[1].url).toContain('/auth/login');
  });

  it('says that the email is taken', async () => {
    fakeApi({ 'POST /auth/register': () => refuse(409, 'EMAIL_TAKEN') });
    openApp('/register');

    type(/Họ tên/, an.fullName);
    type(/Email/, an.email);
    type(/Mật khẩu/, 'mat-khau-cua-an');
    fireEvent.click(screen.getByRole('button', { name: 'Đăng ký' }));

    await screen.findByText('Email này đã có tài khoản. Hãy đăng nhập.');
  });
});
