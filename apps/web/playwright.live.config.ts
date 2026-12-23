/**
 * The published site, as visitors get it: ROOTLINE_URL=https://… npm run e2e:live
 * Each test has a browser of its own, so it writes nowhere else. BROWSER=firefox or webkit for the others.
 */
import { defineConfig } from '@playwright/test'

const baseURL = process.env.ROOTLINE_URL
if (!baseURL) throw new Error('Set ROOTLINE_URL to the address of the site')
const browserName = (process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit'

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['live/*.spec.ts', 'demo.spec.ts'],
  fullyParallel: true,
  workers: 4,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: 'line',
  use: { baseURL, browserName, ...(browserName === 'chromium' && { channel: 'chrome' }), viewport: { width: 1280, height: 800 }, serviceWorkers: 'allow' },
})
