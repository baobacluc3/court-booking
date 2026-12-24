import { loadEnvFile } from '../src/config/load-env-file.js';

// Runs before each e2e file imports the app: point it at the test database.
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
