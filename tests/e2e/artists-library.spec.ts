import fs from 'node:fs/promises';
import { connectSpotify, expect, signUp, test } from './fixtures';

test.describe('Artist manager', () => {
  test('discover, add, inspect, refresh, use in Smart Builder and remove an artist', async ({ page }) => {
    await signUp(page);
    await connectSpotify(page);

    await page.goto('/artists');
    await expect(page.getByRole('heading', { name: 'Artist manager', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No managed artists yet' })).toBeVisible();

    // Discover on Spotify.
    await page.getByRole('tab', { name: 'Discover on Spotify' }).click();
    await page.getByPlaceholder('Search artists on Spotify…').fill('Daft');
    const daftRow = page.locator('div').filter({ has: page.getByText('Daft Punk', { exact: true }) }).filter({ has: page.getByRole('button', { name: 'Add to workspace' }) }).last();
    await expect(daftRow.getByText('1,000 followers')).toBeVisible({ timeout: 20_000 });
    await daftRow.getByRole('button', { name: 'Add to workspace' }).click();
    await expect(page.getByText('Artist added')).toBeVisible({ timeout: 15_000 });
    await expect(daftRow.getByRole('button', { name: 'Open artist' })).toBeVisible();

    // Managed list shows the real Spotify metadata and links to details.
    await page.getByRole('tab', { name: /Managed artists \(1\)/ }).click();
    const managedCard = page.locator('.surface-hover').filter({ hasText: 'Daft Punk' });
    await expect(managedCard).toBeVisible();
    await expect(managedCard.getByText('1K', { exact: true })).toBeVisible();
    await expect(managedCard.getByText('electronic')).toBeVisible();

    // Refresh metadata.
    await managedCard.getByRole('button', { name: 'Refresh' }).first().click();
    await expect(page.getByText('Artist refreshed').first()).toBeVisible({ timeout: 15_000 });

    // Open artist details.
    await managedCard.getByRole('link', { name: 'Daft Punk' }).click();
    await expect(page).toHaveURL(/\/artists\/artist-1$/);
    await expect(page.getByRole('heading', { name: 'Daft Punk', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Managed in workspace')).toBeVisible();
    await expect(page.getByText('1K followers')).toBeVisible();
    await expect(page.getByText('Discovery').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('link', { name: 'Open in Spotify' })).toHaveAttribute('href', /open\.spotify\.com\/artist\/artist-1/);

    // Refresh on the details page.
    await page.getByRole('button', { name: 'Refresh', exact: true }).click();
    await expect(page.getByText('Workspace details updated from Spotify.')).toBeVisible({ timeout: 15_000 });

    // Hand off to the Smart Builder with the artist preselected.
    await page.getByRole('button', { name: 'Use in Smart Builder' }).click();
    await expect(page).toHaveURL(/\/smart-playlist\?artist=artist-1$/);
    await expect(page.getByRole('heading', { name: 'Smart playlist builder' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Daft Punk', pressed: true })).toBeVisible();

    // Remove from the 404-safe details route and confirm.
    await page.goto('/artists/artist-1');
    await page.getByRole('button', { name: 'Remove from workspace' }).click();
    const confirm = page.getByRole('alertdialog');
    await expect(confirm.getByText('Remove Daft Punk from your workspace?')).toBeVisible();
    await confirm.getByRole('button', { name: 'Remove artist' }).click();
    await expect(page.getByText('Artist removed', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Not in workspace')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('button', { name: 'Add to workspace' })).toBeVisible();
  });

  test('artists with missing Spotify metadata show honest fallbacks', async ({ page }) => {
    await signUp(page);
    await connectSpotify(page);
    await page.goto('/artists/artist-4');
    await expect(page.getByRole('heading', { name: 'Minimal Artist', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Followers not provided by Spotify')).toBeVisible();
    await expect(page.getByText('Popularity not provided by Spotify')).toBeVisible();
    await expect(page.getByText('Genres not provided by Spotify')).toBeVisible();
  });
});

test.describe('Track library', () => {
  test('search, save, add to playlist, export, filter and remove tracks', async ({ page }) => {
    await signUp(page);
    await connectSpotify(page);

    // Sync an owned playlist so "Add to playlist" has a target.
    await page.goto('/playlists');
    const myMixCard = page.getByTestId('playlist-card').filter({ hasText: 'My Mix' });
    await myMixCard.getByRole('button', { name: 'Sync', exact: true }).click();
    await expect(myMixCard.getByText('In workspace')).toBeVisible({ timeout: 20_000 });

    await page.goto('/tracks');
    await expect(page.getByRole('heading', { name: 'Track library', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Your track library is empty' })).toBeVisible();

    // Spotify search.
    await page.getByRole('tab', { name: 'Search Spotify' }).click();
    await page.getByPlaceholder('Search songs, artists or albums on Spotify…').fill('Daft');
    const oneMoreTime = page.getByTestId('track-row').filter({ hasText: 'One More Time' });
    await expect(oneMoreTime).toHaveCount(1, { timeout: 20_000 });

    // Add a search result straight to a playlist owned in the workspace.
    await oneMoreTime.getByRole('button', { name: 'Add to playlist' }).click();
    await page.getByRole('menuitem', { name: /My Mix/ }).click();
    await expect(page.getByText('Added to "My Mix"')).toBeVisible({ timeout: 20_000 });

    // Save a track to the library from search.
    await page.getByRole('button', { name: 'Save One More Time to library' }).click();
    await expect(page.getByText('Saved to track library')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('tab', { name: /Saved tracks \(1\)/ })).toBeVisible({ timeout: 15_000 });

    // Saved tab lists it, search filter works and CSV export downloads a real file.
    await page.getByRole('tab', { name: /Saved tracks \(1\)/ }).click();
    const savedRow = page.getByTestId('track-row').filter({ hasText: 'One More Time' });
    await expect(savedRow).toBeVisible();
    await page.getByPlaceholder('Search saved tracks…').fill('zzz-no-match');
    await expect(page.getByRole('heading', { name: 'No saved tracks match your search' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).last().click();
    await expect(savedRow).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^mixsongs-track-library-\d{4}-\d{2}-\d{2}\.csv$/);
    const csv = await fs.readFile(await download.path(), 'utf8');
    expect(csv).toContain('One More Time');
    expect(csv).toContain('Daft Punk');

    // Bulk select and add to playlist from the library.
    await savedRow.getByRole('checkbox', { name: 'Select One More Time' }).check();
    await expect(page.getByRole('button', { name: 'Add 1 to playlist' })).toBeVisible();
    await page.getByRole('button', { name: 'Add 1 to playlist' }).click();
    await page.getByRole('menuitem', { name: /My Mix/ }).click();
    await expect(page.getByText('Added to "My Mix"')).toBeVisible({ timeout: 20_000 });
    await savedRow.getByRole('checkbox', { name: 'Select One More Time' }).uncheck();

    // Single removal asks for confirmation, then removes.
    await page.getByRole('button', { name: 'Remove One More Time from library' }).click();
    const removeDialog = page.getByRole('alertdialog');
    await expect(removeDialog.getByText('Remove track from your library?')).toBeVisible();
    await removeDialog.getByRole('button', { name: 'Remove track' }).click();
    await expect(page.getByText('Track removed')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'Your track library is empty' })).toBeVisible({ timeout: 15_000 });
  });
});
