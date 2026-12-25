import { connectSpotify, expect, signUp, test } from './fixtures';

test.describe('Responsive shell & route smoke', () => {
  test('protected pages render in light theme after connecting Spotify', async ({ page }) => {
    await signUp(page);
    await connectSpotify(page);

    // Sync a playlist so workspace-backed pages have real data.
    await page.goto('/playlists');
    const myMixCard = page.getByTestId('playlist-card').filter({ hasText: 'My Mix' });
    await myMixCard.getByRole('button', { name: 'Sync', exact: true }).click();
    await expect(myMixCard.getByText('In workspace')).toBeVisible({ timeout: 20_000 });

    // Switch to the light theme and save it.
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Light' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText(/Preferences saved at/)).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('html')).toHaveClass(/light/);

    const routes: Array<{ path: string; heading: string | RegExp }> = [
      { path: '/dashboard', heading: /E2E/ },
      { path: '/spotify', heading: 'Spotify connection' },
      { path: '/playlists', heading: 'My Playlists' },
      { path: '/playlists/new', heading: 'Create playlist' },
      { path: '/playlists/pl-own-1', heading: 'My Mix' },
      { path: '/playlists/pl-own-1/edit', heading: 'Edit playlist' },
      { path: '/playlists/pl-own-1/analytics', heading: /My Mix|Playlist analytics/ },
      { path: '/artists', heading: 'Artist manager' },
      { path: '/artists/artist-1', heading: 'Daft Punk' },
      { path: '/tracks', heading: 'Track library' },
      { path: '/smart-playlist', heading: 'Smart playlist builder' },
      { path: '/analytics', heading: 'Analytics' },
      { path: '/campaigns', heading: 'Campaign manager' },
      { path: '/campaigns/new', heading: 'New campaign' },
      { path: '/import-export', heading: 'Import & export' },
      { path: '/activity', heading: 'Activity history' },
      { path: '/settings', heading: 'Settings' },
      { path: '/profile', heading: 'Profile' },
    ];

    for (const route of routes) {
      await page.goto(route.path);
      await expect(page.getByRole('heading', { name: route.heading }).first()).toBeVisible({ timeout: 25_000 });
      await expect(page.locator('html')).toHaveClass(/light/);
      await expect(page.getByText('Something went wrong')).toHaveCount(0);
    }

    // Dashboard checklist reflects the connected + synced state.
    await page.goto('/dashboard');
    await expect(page.getByText(/2 of 5 steps complete\./)).toBeVisible({ timeout: 20_000 });
  });

  test('mobile viewport uses the drawer navigation and shows core pages without crashing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signUp(page);

    await page.goto('/dashboard');
    const openNav = page.getByRole('button', { name: 'Open navigation' });
    await expect(openNav).toBeVisible();
    await openNav.click();
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav.getByRole('link', { name: 'Playlists' })).toBeVisible();
    await nav.getByRole('link', { name: 'Playlists' }).click();
    await expect(page).toHaveURL(/\/playlists$/);
    await expect(page.getByRole('heading', { name: 'My Playlists', level: 1 })).toBeVisible();
    // Drawer closes after navigating.
    await expect(page.getByRole('button', { name: 'Close navigation' })).toBeHidden();

    // Open it again and navigate to Settings.
    await openNav.click();
    await nav.getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await expect(page.getByRole('tab', { name: 'Light' })).toBeVisible();

    // Theme toggle in the top bar cycles the theme and persists locally.
    const themeButton = page.getByRole('button', { name: /switch theme/i });
    await themeButton.click();
    await expect(page.locator('html')).toHaveClass(/light/);
    await page.reload();
    await expect(page.locator('html')).toHaveClass(/light/);

    // Core pages fit the mobile viewport (no horizontal page overflow).
    for (const path of ['/dashboard', '/tracks', '/campaigns', '/activity', '/profile']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 20_000 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(2);
    }
  });
});
