import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  const valid = {
    NODE_ENV: 'development',
    PORT: '3000',
    DATABASE_URL: 'postgres://user:secret@localhost:5432/db',
    REDIS_URL: 'redis://localhost:6379',
    JWT_SECRET: 'x'.repeat(32),
    PAYMENT_WEBHOOK_SECRET: 'y'.repeat(32),
  };

  it('accepts a complete config and turns PORT into a number', () => {
    expect(validateEnv(valid).PORT).toBe(3000);
  });

  it.each([
    'NODE_ENV',
    'PORT',
    'DATABASE_URL',
    'REDIS_URL',
    'JWT_SECRET',
    'PAYMENT_WEBHOOK_SECRET',
  ])('requires %s', (name) => {
    expect(() => validateEnv({ ...valid, [name]: undefined })).toThrow(name);
  });

  it.each([
    ['NODE_ENV', 'staging'],
    ['PORT', 'abc'],
    ['PORT', '70000'],
    ['DATABASE_URL', 'mysql://localhost/db'],
    ['REDIS_URL', 'localhost:6379'],
    ['JWT_SECRET', 'too-short'],
    ['PAYMENT_WEBHOOK_SECRET', 'too-short'],
    ['CLIENT_IP_HEADER', 'not a header'],
  ])('rejects %s=%s', (name, value) => {
    expect(() => validateEnv({ ...valid, [name]: value })).toThrow(name);
  });

  describe.each(['JWT_SECRET', 'PAYMENT_WEBHOOK_SECRET'])(
    'a %s published in this repo',
    (name) => {
      it.each([
        'dev-only-secret-do-not-use-in-production',
        'ci-only-secret-0123456789-0123456789',
        'e2e-only-secret-0123456789-0123456789',
      ])('is rejected in production only: %s', (key) => {
        const config = { ...valid, [name]: key };
        expect(() => validateEnv(config)).not.toThrow();
        expect(() =>
          validateEnv({ ...config, NODE_ENV: 'production' }),
        ).toThrow(name);
      });
    },
  );

  it('accepts a private key in production', () => {
    expect(() =>
      validateEnv({ ...valid, NODE_ENV: 'production' }),
    ).not.toThrow();
  });

  it('does not put values in the error message', () => {
    expect(() =>
      validateEnv({ ...valid, DATABASE_URL: 'mysql://user:secret@host/db' }),
    ).toThrow(expect.not.stringContaining('secret'));
  });
});
