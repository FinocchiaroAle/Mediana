import { existsSync } from 'node:fs';
import { chromium, defineConfig } from '@playwright/test';

const hasBundledChromium = existsSync(chromium.executablePath());

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
    ...(hasBundledChromium ? {} : { channel: 'chrome' as const }),
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
