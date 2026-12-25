import { connectSpotify, expect, signUp, test } from './fixtures';

test.describe('Settings, profile & preferences', () => {
  test('theme previews immediately, preferences save and persist across reloads', async ({ page }) => {
    await signUp(page);
    await page.goto('/settings');
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();

    // Dark is the default.
    await expect(page.locator('html')).not.toHaveClass(/light/);

    // Choosing Light previews immediately, before saving.
    await page.getByRole('tab', { name: 'Light' }).click();
    await expect(page.locator('html')).toHaveClass(/light/);
    await expect(page.locator('#pref-default-public')).toHaveAttribute('data-state', 'unchecked');

    // Change every preference.
    await page.locator('#pref-default-public').click();
    await page.locator('#pref-compact').click();
    await page.locator('#pref-confirm').click();
    await expect(page.locator('#pref-default-public')).toHaveAttribute('data-state', 'checked');
    await expect(page.locator('#pref-confirm')).toHaveAttribute('data-state', 'unchecked');

    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText(/Preferences saved at/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Settings saved')).toBeVisible();

    // Reload: theme and toggles are restored from Firestore.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Settings', level: 1 })).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/light/);
    await expect(page.locator('#pref-default-public')).toHaveAttribute('data-state', 'checked');
    await expect(page.locator('#pref-compact')).toHaveAttribute('data-state', 'checked');
    await expect(page.locator('#pref-confirm')).toHaveAttribute('data-state', 'unchecked');

    // Theme choice applies to the app shell and survives navigation.
    await page.goto('/dashboard');
    await expect(page.locator('html')).toHaveClass(/light/);

    // Discarding a change restores the saved theme.
    await page.goto('/settings');
    await page.getByRole('tab', { name: 'Dark' }).click();
    await expect(page.locator('html')).not.toHaveClass(/light/);
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(page.getByText('Changes discarded')).toBeVisible();
    await expect(page.locator('html')).toHaveClass(/light/);
  });

  test('default visibility preferences seed the create playlist form', async ({ page }) => {
    await signUp(page);
    await connectSpotify(page);
    await page.goto('/settings');
    await page.locator('#pref-default-public').click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText(/Preferences saved at/)).toBeVisible({ timeout: 15_000 });

    await page.goto('/playlists/new');
    await expect(page.getByRole('switch', { name: 'Public playlist' })).toHaveAttribute('data-state', 'checked');
    await expect(page.getByRole('switch', { name: 'Collaborative playlist' })).toHaveAttribute('data-state', 'unchecked');
  });

  test('profile name and photo URL editing plus validation and read-only details', async ({ page }) => {
    const user = await signUp(page, { name: 'E2E Tester' });
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Profile', level: 1 })).toBeVisible();
    await expect(page.getByText(user.email).first()).toBeVisible();
    await expect(page.getByText('Email & password').first()).toBeVisible();

    // Name validation and save.
    await page.locator('#profile-name').fill('A');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText(/at least 2 characters/i).first()).toBeVisible();
    await page.locator('#profile-name').fill('Renamed Curator');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText('Name updated')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Renamed Curator', level: 2 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Account menu' })).toContainText('Renamed Curator');

    // Photo URL validation.
    await page.locator('#profile-photo').fill('not-a-url');
    await page.getByRole('button', { name: 'Save photo' }).click();
    await expect(page.getByText(/Enter a full image URL starting with https:\/\//)).toBeVisible();

    await page.locator('#profile-photo').fill('https://images.example.test/avatar.png');
    await page.getByRole('button', { name: 'Save photo' }).click();
    await expect(page.getByText('Photo updated')).toBeVisible({ timeout: 15_000 });

    // Persists across reload.
    await page.reload();
    await expect(page.locator('#profile-name')).toHaveValue('Renamed Curator');
    await expect(page.locator('#profile-photo')).toHaveValue('https://images.example.test/avatar.png');

    // Clearing the photo URL removes it.
    await page.locator('#profile-photo').fill('');
    await page.getByRole('button', { name: 'Save photo' }).click();
    await expect(page.getByText('Photo removed')).toBeVisible({ timeout: 15_000 });

    // Workspace snapshot shows real (zero) counts and profile links.
    await expect(page.getByText('Workspace snapshot')).toBeVisible();
    await expect(page.getByRole('link', { name: /Playlists/ }).first()).toBeVisible();
  });

  test('disabling confirmations removes destructive dialogs and activity logging stops new events', async ({ page }) => {
    await signUp(page);
    await connectSpotify(page);

    // Connecting wrote an activity event.
    await page.goto('/activity');
    await expect(page.getByRole('heading', { name: 'Activity history', level: 1 })).toBeVisible();
    await expect(page.getByText('Connected Spotify account').first()).toBeVisible({ timeout: 20_000 });

    // Save a track so we can remove it later.
    await page.goto('/tracks');
    await page.getByRole('tab', { name: 'Search Spotify' }).click();
    await page.getByPlaceholder('Search songs, artists or albums on Spotify…').fill('Daft');
    await page.getByRole('button', { name: 'Save One More Time to library' }).click();
    await expect(page.getByRole('tab', { name: /Saved tracks \(1\)/ })).toBeVisible({ timeout: 15_000 });

    // Turn off activity logging and destructive confirmations.
    await page.goto('/settings');
    await page.locator('#pref-activity').click();
    await page.locator('#pref-confirm').click();
    await expect(page.locator('#pref-activity')).toHaveAttribute('data-state', 'unchecked');
    await expect(page.locator('#pref-confirm')).toHaveAttribute('data-state', 'unchecked');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText(/Preferences saved at/)).toBeVisible({ timeout: 15_000 });

    // Removing a saved track happens without a confirmation dialog.
    await page.goto('/tracks');
    await page.getByRole('tab', { name: /Saved tracks/ }).click();
    await expect(page.getByText('One More Time').first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: 'Remove One More Time from library' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Your track library is empty' })).toBeVisible({ timeout: 15_000 });

    // Syncing a playlist while logging is off must not add an event.
    await page.goto('/playlists');
    const myMixCard = page.getByTestId('playlist-card').filter({ hasText: 'My Mix' });
    await myMixCard.getByRole('button', { name: 'Sync', exact: true }).click();
    await expect(myMixCard.getByText('In workspace')).toBeVisible({ timeout: 20_000 });

    await page.goto('/activity');
    await expect(page.getByText('Activity logging is turned off')).toBeVisible();
    await expect(page.getByText('Connected Spotify account').first()).toBeVisible();
    await expect(page.getByText('Synced "My Mix" to workspace')).toHaveCount(0);

    // Filters still work on existing events.
    await page.locator('#activity-category').selectOption('campaign');
    await expect(page.getByRole('heading', { name: 'No activity matches these filters' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).first().click();
    await expect(page.getByText('Connected Spotify account').first()).toBeVisible();
  });
});
