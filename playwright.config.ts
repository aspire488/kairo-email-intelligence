import { defineConfig } from '@playwright/test';

/**
 * Drives the real production server (`npm start` over `dist/`) in the locally
 * installed Chrome, so CSP, static serving and API routing are all exercised
 * exactly as deployed. No browser download is required on this machine.
 */
export default defineConfig({
  testDir: './tests/web',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'docs/qa/evidence/playwright-report', open: 'never' }],
  ],
  outputDir: 'docs/qa/evidence/playwright-artifacts',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    channel: 'chrome',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm start',
    url: 'http://127.0.0.1:3100/api/health',
    reuseExistingServer: true,
    timeout: 120_000,
    env: {
      PORT: '3100',
      HOST: '127.0.0.1',
      NODE_ENV: 'production',
    },
  },
});
