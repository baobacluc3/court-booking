import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // The browser sees one origin, as in production, so CORS is not needed.
    // Not the short form '/api': 'http://...': it also rewrites the Host header.
    proxy: { '/api': { target: 'http://localhost:3000' } },
  },
  test: {
    globals: true,
    environment: 'happy-dom',
    // Not e2e/: those tests run in a real browser, with Playwright.
    include: ['src/**/*.spec.{ts,tsx}'],
    // The same result with and without a web/.env on this computer.
    env: { VITE_DEMO_PASSWORD: '' },
  },
});
