import { loadEnvFile } from '../src/config/load-env-file.js';

/** Points the process at the test database and Redis. Refuses any other database. */
export function useTestEnv(): string {
  loadEnvFile();

  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl || !new URL(testUrl).pathname.endsWith('_test')) {
    throw new Error(
      'TEST_DATABASE_URL must be set and its database name must end with "_test"',
    );
  }

  // Its own Redis database: a dev app sharing the queue would take the test jobs.
  const testRedisUrl = process.env.TEST_REDIS_URL;
  if (!testRedisUrl) {
    throw new Error('TEST_REDIS_URL must be set');
  }

  process.env.DATABASE_URL = testUrl;
  process.env.REDIS_URL = testRedisUrl;
  process.env.NODE_ENV = 'test';
  process.env.PORT ??= '3000';
  process.env.JWT_SECRET ??= 'e2e-only-secret-0123456789-0123456789';
  process.env.PAYMENT_WEBHOOK_SECRET ??=
    'e2e-only-webhook-secret-0123456789-0123456789';
  return testUrl;
}
