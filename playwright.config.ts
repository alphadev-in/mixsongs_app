import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://127.0.0.1:5173';
const mockPort = process.env.MOCK_SPOTIFY_PORT || '8791';

/**
 * Browser E2E configuration.
 *
 * The suite is launched through `npm run test:e2e`, which builds the app with
 * emulator/mock environment variables, starts the mock Spotify server, and
 * wraps Playwright in `firebase emulators:exec` for the isolated demo project
 * `demo-mixsongs`. Never run against a real Firebase project.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.mjs',
  globalTeardown: './tests/e2e/global-teardown.mjs',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    launchOptions: {
      // The mock serves artwork from img.example, which is intentionally not
      // reachable; abort those image requests so tests never wait on them.
      args: ['--disable-features=IsolateOrigins,site-per-process'],
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: `npx vite preview --host 127.0.0.1 --port 5173 --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { MOCK_SPOTIFY_PORT: mockPort },
  },
});
