import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: 3,
  timeout: 40_000,
  reporter: 'line',
  use: { baseURL: 'http://127.0.0.1:4173', channel: 'chrome', viewport: { width: 1280, height: 800 } },
  // Tests run against the real build.
  webServer: { command: 'npm run build && npm run preview', url: 'http://127.0.0.1:4173/app', reuseExistingServer: false, timeout: 120_000 },
})
