// vitest.browser.config.js
// The tests that drive real browsers (Chromium, Firefox, WebKit) through
// Playwright. They are a config of their own, run by `pnpm run test:browser`,
// so that neither `pnpm test` nor `pnpm run test:all` needs a browser installed.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/browser/**/*.browser.test.js'],
    reporters: ['verbose'],
    // One browser at a time: three engines side by side cost memory for no gain.
    fileParallelism: false,
    testTimeout: 120000,
    hookTimeout: 120000,
  },
});
