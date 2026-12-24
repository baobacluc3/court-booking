import { loadEnvFile } from '../src/config/load-env-file.js';

/** Points the process at the test database. Refuses any other database. */
export function useTestEnv(): string {
  loadEnvFile();

  const testUrl = process.env.TEST_DATABASE_URL;
  if (!testUrl || !new URL(testUrl).pathname.endsWith('_test')) {
    throw new Error(
      'TEST_DATABASE_URL must be set and its database name must end with "_test"',
    );
  }

  process.env.DATABASE_URL = testUrl;
  process.env.NODE_ENV = 'test';
  process.env.PORT ??= '3000';
  process.env.JWT_SECRET ??= 'e2e-only-secret-0123456789-0123456789';
  return testUrl;
}
