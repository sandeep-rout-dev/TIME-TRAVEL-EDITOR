/**
 * The main steps in Firefox and in WebKit, the engine of Safari: npm run e2e:browsers
 * Needs both once: npx playwright install firefox webkit
 */
import { defineConfig } from '@playwright/test'
import base from './playwright.config.ts'

const { channel: _chrome, ...use } = base.use!
// Without speed, storage, screenshots, and what needs Chrome's own tools.
const testMatch = /(base|comparison|demo|docs|hood|landing|offline|policy|review|site|start|tte|tte-ask|tte-run|tte-studio|tte-time|upgrade)\.spec\.ts/

export default defineConfig({
  ...base,
  use,
  timeout: 60_000,
  expect: { timeout: 15_000 }, // these builds start and lay out long texts more slowly
  projects: [
    { name: 'firefox', use: { browserName: 'firefox' }, testMatch },
    { name: 'webkit', use: { browserName: 'webkit' }, testMatch },
  ],
})
