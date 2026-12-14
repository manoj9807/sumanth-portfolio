import { defineConfig } from '@playwright/test';

// Fast logic tests (no browser, no server): pure TypeScript modules exercised in Node by Playwright's runner.
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.test.ts',
  timeout: 30_000,
  reporter: [['list']],
});
