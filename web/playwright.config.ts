import { defineConfig } from '@playwright/test';

/**
 * Tests in a real browser, with the real API, PostgreSQL and Redis. The API has
 * to be running already, with the demo accounts and a fresh build of the web app.
 */
export default defineConfig({
  testDir: 'e2e',
  // One after the other: they share the demo accounts and the hours of the courts.
  workers: 1,
  reporter: 'list',
  forbidOnly: Boolean(process.env.CI),
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:3000',
    channel: 'chrome', // the Chrome of this computer, nothing to download
    timezoneId: 'America/New_York', // the pages must show Vietnam time anyway
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'log in', testMatch: 'log-in.setup.ts' },
    { name: 'tests', testMatch: '*.spec.ts', dependencies: ['log in'] },
  ],
});
