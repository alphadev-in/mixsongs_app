import { test as base, expect, type Page } from '@playwright/test';

export const TEST_PASSWORD = 'MixSongs-Passw0rd!';

let counter = 0;

export function uniqueEmail(prefix = 'e2e'): string {
  counter += 1;
  return `${prefix}-${Date.now()}-${counter}@example.com`;
}

const MOCK_SPOTIFY_URL = `http://127.0.0.1:${process.env.MOCK_SPOTIFY_PORT || '8791'}`;

/**
 * Custom test:
 * - resets the in-memory mock Spotify server before every test so mutable
 *   fixtures (playlists, library, tokens) never leak between tests;
 * - blocks unreachable mock artwork hosts to keep navigation snappy.
 */
export const test = base.extend<{ resetMockSpotify: void }>({
  resetMockSpotify: [
    async ({}, use) => {
      const response = await fetch(`${MOCK_SPOTIFY_URL}/__reset`, { method: 'POST' });
      if (!response.ok) throw new Error(`Could not reset mock Spotify (${response.status})`);
      await use();
    },
    { auto: true },
  ],
  page: async ({ page }, use) => {
    await page.route(/https:\/\/img\.example\/.*/, (route) => route.abort());
    await use(page);
  },
});

export { expect };

export interface TestUser {
  email: string;
  password: string;
  name: string;
}

/** Register a fresh account through the UI and wait for the dashboard. */
export async function signUp(page: Page, overrides: Partial<TestUser> = {}): Promise<TestUser> {
  const user: TestUser = {
    name: overrides.name ?? 'E2E Tester',
    email: overrides.email ?? uniqueEmail(),
    password: overrides.password ?? TEST_PASSWORD,
  };
  await page.goto('/register');
  await page.locator('#name').fill(user.name);
  await page.locator('#email').fill(user.email);
  await page.locator('#password').fill(user.password);
  await page.locator('#confirmPassword').fill(user.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 });
  return user;
}

/** Sign in to an existing account through the login form. */
export async function signIn(page: Page, email: string, password = TEST_PASSWORD): Promise<void> {
  await page.goto('/login');
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}

/** Sign out via the account menu in the top bar. */
export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Account menu' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
}

/**
 * Completes the mock Spotify PKCE flow from the given page by clicking a
 * "Connect Spotify" button. The mock /authorize redirects straight back to
 * /auth/spotify/callback and the Cloud Function exchanges the code.
 */
export async function connectSpotify(page: Page): Promise<void> {
  await page.goto('/spotify');
  await page.getByRole('button', { name: /Connect Spotify/i }).first().click();
  await expect(page).toHaveURL(/\/spotify$/, { timeout: 30_000 });
  await expect(page.getByText('Spotify connected', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Test Listener' })).toBeVisible();
}
