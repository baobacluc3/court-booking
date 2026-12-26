import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { RefreshToken } from '../src/auth/refresh-token.entity.js';
import type { TokenPair } from '../src/auth/token-cookies.js';
import { User } from '../src/users/user.entity.js';
import { createTestApp } from './utils/create-test-app.js';

const AN = {
  email: 'an@example.com',
  password: 'mat-khau-cua-an',
  fullName: 'Nguyễn Văn An',
};

/** The tokens in the cookies that an answer sets. */
function tokensOf(res: request.Response): TokenPair {
  const cookies = res.get('Set-Cookie') ?? [];
  const valueOf = (name: string) =>
    cookies
      .find((cookie) => cookie.startsWith(`${name}=`))!
      .slice(name.length + 1)
      .split(';')[0];
  return {
    accessToken: valueOf('access_token'),
    refreshToken: valueOf('refresh_token'),
  };
}

describe('Auth', () => {
  let app: INestApplication<App>;
  let db: DataSource;

  // A new app per test also resets the in-memory rate limit counters.
  beforeEach(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    await db.query('TRUNCATE users CASCADE');
  });

  afterEach(async () => {
    await app.close();
  });

  const post = (path: string, body: object) =>
    request(app.getHttpServer()).post(`/api/v1/auth/${path}`).send(body);
  const register = (body: object = AN) => post('register', body);
  const postWithToken = (path: string, refreshToken: string) =>
    request(app.getHttpServer())
      .post(`/api/v1/auth/${path}`)
      .set('Cookie', `refresh_token=${refreshToken}`);
  const refresh = (refreshToken: string) =>
    postWithToken('refresh', refreshToken);
  const logout = (refreshToken: string) =>
    postWithToken('logout', refreshToken);
  const me = (authorization?: string) => {
    const req = request(app.getHttpServer()).get('/api/v1/users/me');
    return authorization ? req.set('Authorization', authorization) : req;
  };
  const login = async (): Promise<TokenPair> => {
    const { email, password } = AN;
    return tokensOf(await post('login', { email, password }).expect(204));
  };

  describe('POST /auth/register', () => {
    it('creates a USER and does not return the password hash', async () => {
      const res = await register().expect(201);

      expect(res.body).toEqual({
        id: expect.any(String),
        email: AN.email,
        fullName: AN.fullName,
        role: 'USER',
        createdAt: expect.any(String),
      });
    });

    it('stores the password as argon2id', async () => {
      await register().expect(201);

      const user = await db.manager.findOneByOrFail(User, { email: AN.email });
      expect(user.passwordHash).toMatch(/^\$argon2id\$/);
    });

    it('answers 409 for an email in use, whatever its letter case', async () => {
      await register().expect(201);
      const res = await register({ ...AN, email: ' AN@Example.com ' });

      expect(res.status).toBe(409);
      expect(res.body.code).toBe('EMAIL_TAKEN');
    });

    it('creates one account when the same email registers 5 times at once', async () => {
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => register()),
      );

      const statuses = responses.map((res) => res.status).sort((a, b) => a - b);
      expect(statuses).toEqual([201, 409, 409, 409, 409]);
      expect(await db.manager.count(User)).toBe(1);
    });

    it('answers 400 when the client sends a role', async () => {
      const res = await register({ ...AN, role: 'ADMIN' }).expect(400);

      expect(res.body.details).toEqual(['property role should not exist']);
      expect(await db.manager.count(User)).toBe(0);
    });

    it.each([
      ['a bad email', { email: 'not-an-email' }],
      ['half a character in the email', { email: '\ud800an@example.com' }],
      ['a short password', { password: '1234567' }],
      ['a long password', { password: 'x'.repeat(73) }],
      ['a blank name', { fullName: '   ' }],
      ['a NUL character in the name', { fullName: 'An\u0000' }],
      ['a missing name', { fullName: undefined }],
    ])('answers 400 for %s', async (_name, change) => {
      const res = await register({ ...AN, ...change }).expect(400);

      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('POST /auth/login', () => {
    it('gives the same answer for a wrong email and a wrong password', async () => {
      await register().expect(201);
      const wrongPassword = await post('login', {
        email: AN.email,
        password: 'wrong-password',
      }).expect(401);
      const wrongEmail = await post('login', {
        email: 'nobody@example.com',
        password: AN.password,
      }).expect(401);

      expect(wrongPassword.body.code).toBe('INVALID_CREDENTIALS');
      expect(wrongEmail.body).toEqual(wrongPassword.body);
    });

    it('stores only the SHA-256 of the refresh token, valid for 7 days', async () => {
      await register().expect(201);
      const { refreshToken } = await login();

      const [stored] = await db.manager.find(RefreshToken);
      expect(Buffer.from(refreshToken, 'base64url')).toHaveLength(32);
      expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/);
      expect(JSON.stringify(stored)).not.toContain(refreshToken);
      const days = (stored.expiresAt.getTime() - Date.now()) / 86_400_000;
      expect(days).toBeCloseTo(7, 2);
    });

    it('answers 429 after 10 attempts in a minute', async () => {
      const attempt = () =>
        post('login', { email: AN.email, password: 'wrong-password' });
      for (let i = 0; i < 10; i++) {
        await attempt().expect(401);
      }

      const res = await attempt().expect(429);
      expect(res.body.code).toBe('TOO_MANY_REQUESTS');
    });
  });

  it('limits POST /auth/register too', async () => {
    for (let i = 0; i < 10; i++) {
      await register({}).expect(400);
    }

    await register().expect(429);
  });

  describe('GET /users/me', () => {
    beforeEach(async () => {
      await register().expect(201);
    });

    it('returns the current user', async () => {
      const { accessToken } = await login();
      const res = await me(`Bearer ${accessToken}`).expect(200);

      expect(res.body).toMatchObject({ email: AN.email, role: 'USER' });
      expect(res.body).not.toHaveProperty('passwordHash');
    });

    it('signs access tokens for 15 minutes', async () => {
      const { accessToken } = await login();
      const { iat, exp } = app
        .get(JwtService, { strict: false })
        .decode<{ iat: number; exp: number }>(accessToken);

      expect(exp - iat).toBe(15 * 60);
    });

    it('answers 401 without a usable access token', async () => {
      const { accessToken, refreshToken } = await login();
      const jwt = app.get(JwtService, { strict: false });
      const user = await db.manager.findOneByOrFail(User, { email: AN.email });
      const payload = { sub: user.id, role: 'ADMIN' };
      const expired = jwt.sign(payload, { expiresIn: '-1s' });
      const forged = jwt.sign(payload, { secret: 'y'.repeat(32) });
      const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${accessToken.split('.')[1]}.`;

      for (const header of [
        undefined,
        accessToken,
        `Basic ${accessToken}`,
        `Bearer ${expired}`,
        `Bearer ${forged}`,
        `Bearer ${unsigned}`,
        `Bearer ${refreshToken}`,
      ]) {
        const res = await me(header);
        expect(res.status, header).toBe(401);
        expect(res.body.code).toBe('UNAUTHORIZED');
      }
    });

    it('answers 401 when the user no longer exists', async () => {
      const { accessToken } = await login();
      await db.query('TRUNCATE users CASCADE');

      await me(`Bearer ${accessToken}`).expect(401);
    });
  });

  describe('POST /auth/refresh', () => {
    beforeEach(async () => {
      await register().expect(201);
    });

    it('returns a new pair that works', async () => {
      const first = await login();
      const second = tokensOf(await refresh(first.refreshToken).expect(204));

      expect(second.refreshToken).not.toBe(first.refreshToken);
      await me(`Bearer ${second.accessToken}`).expect(200);
      await refresh(second.refreshToken).expect(204);
    });

    it('ends the whole family when an old token is used again', async () => {
      const first = await login();
      const second = tokensOf(await refresh(first.refreshToken).expect(204));

      const reused = await refresh(first.refreshToken).expect(401);
      expect(reused.body.code).toBe('INVALID_REFRESH_TOKEN');
      await refresh(second.refreshToken).expect(401);
    });

    it('does not end other logins of the same user', async () => {
      const phone = await login();
      const laptop = await login();
      await refresh(phone.refreshToken).expect(204);
      await refresh(phone.refreshToken).expect(401);

      await refresh(laptop.refreshToken).expect(204);
    });

    it('answers 401 for an expired or unknown token', async () => {
      const { refreshToken } = await login();
      await db.query(`UPDATE refresh_tokens SET expires_at = now()`);

      await refresh(refreshToken).expect(401);
      await refresh('unknown').expect(401);
      const res = await post('refresh', {}).expect(401); // no cookie at all
      expect(res.body.code).toBe('INVALID_REFRESH_TOKEN');
    });

    it('lets one request win when a token is used 5 times at once', async () => {
      const { refreshToken } = await login();
      const responses = await Promise.all(
        Array.from({ length: 5 }, () => refresh(refreshToken)),
      );

      const statuses = responses.map((res) => res.status).sort((a, b) => a - b);
      expect(statuses).toEqual([204, 401, 401, 401, 401]);
      expect(await activeTokens()).toBe(0);
    });

    it('leaves no live token when reuse and rotation happen at once', async () => {
      for (let i = 0; i < 8; i++) {
        const first = await login();
        const second = tokensOf(await refresh(first.refreshToken).expect(204));

        await Promise.all([
          refresh(second.refreshToken),
          refresh(first.refreshToken),
        ]);
        expect(await activeTokens()).toBe(0);
      }
    });
  });

  const activeTokens = async (): Promise<number> => {
    const [{ count }] = await db.query<[{ count: number }]>(
      'SELECT count(*)::int AS count FROM refresh_tokens WHERE revoked_at IS NULL',
    );
    return count;
  };

  describe('POST /auth/logout', () => {
    it('makes the refresh token useless and can be repeated', async () => {
      await register().expect(201);
      const { refreshToken } = await login();

      await logout(refreshToken).expect(204);
      await refresh(refreshToken).expect(401);
      await logout(refreshToken).expect(204);
      await logout('unknown').expect(204);
      await post('logout', {}).expect(204); // no cookie at all
    });
  });

  describe('cookies', () => {
    beforeEach(async () => {
      await register().expect(201);
    });
    afterEach(() => {
      vi.unstubAllEnvs();
    });

    const { email, password } = AN;

    it('hides the tokens from scripts and from other sites', async () => {
      const res = await post('login', { email, password }).expect(204);

      expect(res.text).toBe('');
      const [access, refreshCookie] = res.get('Set-Cookie')!;
      expect(access).toMatch(
        /^access_token=[^;]+; Max-Age=900; Path=\/api\/v1; Expires=[^;]+; HttpOnly; SameSite=Strict$/,
      );
      expect(refreshCookie).toMatch(
        /^refresh_token=[^;]+; Max-Age=604800; Path=\/api\/v1\/auth; Expires=[^;]+; HttpOnly; SameSite=Strict$/,
      );
    });

    it('sends them over HTTPS only in production', async () => {
      vi.stubEnv('NODE_ENV', 'production');
      const res = await post('login', { email, password }).expect(204);

      for (const cookie of res.get('Set-Cookie')!) {
        expect(cookie).toContain('; Secure');
      }
    });

    it('keeps a browser logged in until it logs out', async () => {
      const browser = request.agent(app.getHttpServer());
      const openMe = () => browser.get('/api/v1/users/me');

      await browser.post('/api/v1/auth/login').send({ email, password });
      await openMe().expect(200);
      await browser.post('/api/v1/auth/refresh').expect(204);
      await openMe().expect(200);
      await browser.post('/api/v1/auth/logout').expect(204);
      await openMe().expect(401);
    });

    it('ignores the cookie when there is an Authorization header', async () => {
      const { accessToken } = await login();
      const cookie = `other=1; access_token=${accessToken}`;

      await me().set('Cookie', cookie).expect(200);
      await me('Bearer wrong').set('Cookie', cookie).expect(401);
    });

    it('refuses a POST that a page of another origin started', async () => {
      const { refreshToken } = await login();

      // Another port of the same host is the same site, so SameSite lets the
      // cookie through. The check of the origin is what stops it.
      const res = await logout(refreshToken)
        .set('Sec-Fetch-Site', 'same-site')
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
      expect(await activeTokens()).toBe(1);

      await logout(refreshToken)
        .set('Origin', 'https://evil.example')
        .expect(403);
      await logout(refreshToken)
        .set('Sec-Fetch-Site', 'same-origin')
        .expect(204);
      expect(await activeTokens()).toBe(0);
    });
  });
});
