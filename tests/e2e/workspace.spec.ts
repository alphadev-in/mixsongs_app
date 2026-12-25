import { connectSpotify, expect, signUp, test } from './fixtures';

test.describe('Dashboard & Spotify connection', () => {
  test('dashboard checklist, connect, inspect, disconnect and reconnect Spotify', async ({ page }) => {
    await signUp(page);

    await expect(page.getByText('Connect Spotify to unlock your playlists')).toBeVisible();
    await page.getByRole('button', { name: 'Connect Spotify' }).first().click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30_000 });
    await expect(page.getByRole('link', { name: 'Spotify connected' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('Connect Spotify to unlock your playlists')).toHaveCount(0);

    await page.goto('/spotify');
    await expect(page.getByRole('heading', { name: 'Spotify connection' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Test Listener' })).toBeVisible();
    await expect(page.getByText('Session health')).toBeVisible();
    await expect(page.getByText('Granted permissions')).toBeVisible();

    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm.getByText('Disconnect Spotify?')).toBeVisible();
    await confirm.getByRole('button', { name: 'Disconnect Spotify' }).click();
    await expect(page.getByRole('heading', { name: 'Connect your Spotify account' })).toBeVisible();

    await page.getByRole('button', { name: 'Connect Spotify' }).first().click();
    await expect(page).toHaveURL(/\/spotify$/, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Test Listener' })).toBeVisible({ timeout: 30_000 });
  });

  test('Spotify-gated pages show a connect gate while disconnected', async ({ page }) => {
    await signUp(page);
    await page.goto('/playlists');
    await expect(page.getByText('Connect Spotify to see your playlists')).toBeVisible();
    await page.goto('/artists');
    await expect(page.getByText('Connect Spotify to manage artists')).toBeVisible();
    await page.goto('/smart-playlist');
    await expect(page.getByRole('heading', { name: 'Smart playlist builder' })).toBeVisible();
  });
});

test.describe('Playlists', () => {
  test('sync, search, create, add tracks, save to library, edit, analytics and remove tracks', async ({ page }) => {
    await signUp(page);
    await connectSpotify(page);

    await page.goto('/playlists');
    await expect(page.getByRole('heading', { name: 'My Playlists' })).toBeVisible();
    const myMixCard = page.getByTestId('playlist-card').filter({ hasText: 'My Mix' });
    await expect(myMixCard).toBeVisible();

    // Search + filters narrow the Spotify library.
    await page.getByPlaceholder('Search your playlists…').fill('My Mix');
    await expect(page.getByTestId('playlist-card')).toHaveCount(1);
    await expect(myMixCard).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await page.getByRole('tab', { name: 'Owned' }).click();
    await expect(page.getByTestId('playlist-card').filter({ hasText: 'My Mix' })).toBeVisible();
    await expect(page.getByTestId('playlist-card').filter({ hasText: 'Shared Collab' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'All' }).click();

    // Sync a playlist into the workspace.
    await myMixCard.getByRole('button', { name: 'Sync', exact: true }).click();
    await expect(myMixCard.getByText('In workspace')).toBeVisible();
    await expect(myMixCard.getByRole('button', { name: /Re-sync/ })).toBeVisible();

    // Create a new playlist on Spotify.
    await page.getByRole('link', { name: 'New playlist' }).click();
    await expect(page).toHaveURL(/\/playlists\/new$/);
    const playlistName = `E2E Mix ${Date.now()}`;
    await page.locator('#name').fill(playlistName);
    await page.locator('#description').fill('Created by the browser E2E suite');
    await page.getByRole('switch', { name: 'Public playlist' }).click();
    await page.getByRole('button', { name: 'Create playlist' }).click();
    await expect(page).toHaveURL(/\/playlists\/new-pl-\d+$/, { timeout: 30_000 });
    const playlistId = page.url().split('/playlists/')[1];
    await expect(page.getByRole('heading', { name: playlistName })).toBeVisible();
    await expect(page.getByText('This playlist is empty')).toBeVisible();

    // Add a track via the Spotify search dialog.
    await page.getByTestId('add-tracks-button').click();
    const dialog = page.getByRole('dialog');
    await dialog.getByPlaceholder('Search songs or artists…').fill('Daft');
    await expect(dialog.getByText('One More Time').first()).toBeVisible({ timeout: 20_000 });
    await dialog.getByRole('button', { name: 'Select', exact: true }).first().click();
    await dialog.getByRole('button', { name: /Add to playlist \(1\)/ }).click();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByTestId('track-row').filter({ hasText: 'One More Time' })).toHaveCount(1, { timeout: 20_000 });

    // Save the track to the MixSongs track library.
    await page.getByRole('button', { name: 'Save One More Time to track library' }).click();
    await expect(page.getByText(/Saved to track library|Track refreshed/).first()).toBeVisible({ timeout: 15_000 });

    // Edit playlist details on Spotify.
    await page.getByRole('link', { name: 'Edit details' }).click();
    await expect(page).toHaveURL(new RegExp(`/playlists/${playlistId}/edit$`));
    const renamed = `${playlistName} Renamed`;
    await page.locator('#name').fill(renamed);
    await page.locator('#description').fill('Updated description from E2E');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(new RegExp(`/playlists/${playlistId}$`), { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: renamed })).toBeVisible({ timeout: 20_000 });

    // Playlist analytics page renders.
    await page.goto(`/playlists/${playlistId}/analytics`);
    await expect(page.getByText('Playlist analytics', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: renamed })).toBeVisible();
    await expect(page.getByText('Playlist details')).toBeVisible();

    // Remove the track from the playlist.
    await page.goto(`/playlists/${playlistId}`);
    await expect(page.getByTestId('track-row').filter({ hasText: 'One More Time' })).toHaveCount(1, { timeout: 20_000 });
    await page.getByRole('checkbox', { name: 'Select One More Time' }).check();
    await page.getByRole('button', { name: 'Remove from playlist' }).click();
    const removeDialog = page.getByRole('alertdialog');
    await expect(removeDialog.getByText(/Remove 1 track from this playlist/i)).toBeVisible();
    await removeDialog.getByRole('button', { name: 'Remove tracks' }).click();
    await expect(page.getByTestId('track-row')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByText('This playlist is empty')).toBeVisible();

    // Track library now contains the saved track.
    await page.goto('/tracks');
    await expect(page.getByRole('heading', { name: 'Track library' })).toBeVisible();
    await expect(page.getByText('One More Time').first()).toBeVisible({ timeout: 20_000 });
  });

  test('playlist details handles a followed playlist, export menu and errors for missing playlists', async ({ page }) => {
    await signUp(page);
    await connectSpotify(page);

    await page.goto('/playlists/pl-followed');
    await expect(page.getByRole('heading', { name: 'Followed Playlist' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('By Spotify')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add tracks' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Remove from library' })).toBeVisible();

    // Export dropdown downloads the loaded tracks as CSV.
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: /Export loaded tracks as CSV/ }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.csv$/i);

    // Unknown playlist renders an error state instead of crashing.
    await page.goto('/playlists/does-not-exist');
    await expect(page.getByText(/not available|could not|Invalid playlist/i).first()).toBeVisible({ timeout: 20_000 });
  });
});
