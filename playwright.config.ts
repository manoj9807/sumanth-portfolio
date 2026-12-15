import { defineConfig, devices } from '@playwright/test';

// E2E_PORT lets several runs work side by side: each builds into its own folder (no typecheck, so a teammate's
// half-written file elsewhere cannot block it) and serves on its own port. The default run is unchanged.
const PORT = Number(process.env.E2E_PORT ?? 4173);
const OUT = `.e2e-dist/${PORT}`;
const SERVE = process.env.E2E_PORT
  ? // Vite 8 refuses a second build or preview of the same project at once unless the lock is bypassed.
    `npx vite build --bypass-lock --outDir ${OUT} --emptyOutDir && npx vite preview --bypass-lock --outDir ${OUT} --port ${PORT} --strictPort`
  : 'npm run build && npm run preview -- --port 4173 --strictPort';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 720 } } }],
  webServer: {
    command: SERVE,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // Side-by-side runs share the CPU, so their builds take longer.
    timeout: process.env.E2E_PORT ? 480_000 : 180_000,
  },
});
