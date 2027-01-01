import { defineConfig } from '@playwright/test';

const WEB = 3111;

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: [/offline-(navigation|cold-start)\.spec\.js$/],
  timeout: 60000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['dot'], ['github']] : 'list',
  workers: 1,
  outputDir: 'test-results/offline',
  use: { baseURL: `http://localhost:${WEB}`, headless: true, serviceWorkers: 'allow' },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: {
    command: `E2E_AUTH_PASSTHROUGH=1 npx vite build --outDir dist-offline-e2e && npx vite preview --outDir dist-offline-e2e --port ${WEB} --strictPort`,
    port: WEB,
    reuseExistingServer: false,
    timeout: 180000,
  },
});
