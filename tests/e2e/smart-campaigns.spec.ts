import fs from 'node:fs/promises';
import { connectSpotify, expect, signUp, test } from './fixtures';

function isoDate(offsetDays: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

test.describe('Smart playlist builder', () => {
  test('build, save as playlist, save/load/delete template, merge and split', async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page);
    await connectSpotify(page);

    await page.goto('/smart-playlist');
    await expect(page.getByRole('heading', { name: 'Smart playlist builder', level: 1 })).toBeVisible();

    // ── Build from My Mix (2 tracks in the mock library) ──────────────────
    await expect(page.getByText('My Mix', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    await page.locator('label').filter({ has: page.getByText('My Mix', { exact: true }) }).getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Build playlist (1 source)' }).click();

    await expect(page.getByRole('heading', { name: '3. Review & save' })).toBeVisible();
    await expect(page.getByTestId('track-row').filter({ hasText: 'One More Time' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('track-row').filter({ hasText: 'Latch' })).toBeVisible();
    await expect(page.getByTestId('track-row')).toHaveCount(2);

    // Export the result as CSV.
    const smartCsvPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const smartCsv = await smartCsvPromise;
    expect(smartCsv.suggestedFilename()).toMatch(/^mixsongs-smart-playlist-\d{4}-\d{2}-\d{2}\.csv$/);
    const smartCsvText = await fs.readFile(await smartCsv.path(), 'utf8');
    expect(smartCsvText).toContain('One More Time');
    expect(smartCsvText).toContain('Latch');

    // Save the result as a brand new Spotify playlist.
    await page.getByRole('button', { name: 'Save as new playlist' }).click();
    const newDialog = page.getByRole('dialog');
    await expect(newDialog.getByRole('heading', { name: 'Save as a new Spotify playlist' })).toBeVisible();
    await newDialog.locator('#smart-new-name').fill('Smart E2E Mix');
    await newDialog.getByRole('button', { name: 'Create playlist' }).click();
    await expect(page).toHaveURL(/\/playlists\/new-pl-\d+$/, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Smart E2E Mix', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('track-row')).toHaveCount(2, { timeout: 20_000 });

    // ── Templates: save, load and delete ──────────────────────────────────
    await page.goto('/smart-playlist');
    await page.locator('label').filter({ has: page.getByText('My Mix', { exact: true }) }).getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Save as template' }).click();
    const templateDialog = page.getByRole('dialog');
    await expect(templateDialog.getByRole('heading', { name: 'Save template' })).toBeVisible();
    await templateDialog.locator('#template-name').fill('E2E Template');
    await templateDialog.locator('#template-desc').fill('Rules saved by the browser test');
    await templateDialog.getByRole('button', { name: 'Save template' }).click();
    await expect(page.getByText('Template saved')).toBeVisible({ timeout: 15_000 });

    await page.getByRole('tab', { name: 'Templates' }).click();
    await expect(page.getByRole('heading', { name: 'E2E Template' })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Rules saved by the browser test')).toBeVisible();
    await page.getByRole('button', { name: 'Load into builder' }).click();
    await expect(page.getByText('Template loaded')).toBeVisible();
    await expect(page.getByRole('heading', { name: '1. Choose your sources' })).toBeVisible();
    await expect(page.locator('label').filter({ has: page.getByText('My Mix', { exact: true }) }).getByRole('checkbox')).toBeChecked();

    await page.getByRole('tab', { name: 'Templates' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    const deleteDialog = page.getByRole('alertdialog');
    await expect(deleteDialog.getByText('Delete template "E2E Template"?')).toBeVisible();
    await deleteDialog.getByRole('button', { name: 'Delete template' }).click();
    await expect(page.getByText('Template deleted')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('heading', { name: 'No templates saved yet' })).toBeVisible({ timeout: 15_000 });

    // ── Merge: My Mix (2) + Shared Collab (1) = 3 distinct tracks ─────────
    await page.getByRole('tab', { name: 'Merge' }).click();
    await expect(page.getByText('Shared Collab', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    await page.locator('label').filter({ has: page.getByText('My Mix', { exact: true }) }).getByRole('checkbox').check();
    await page.locator('label').filter({ has: page.getByText('Shared Collab', { exact: true }) }).getByRole('checkbox').check();
    await expect(page.getByRole('button', { name: 'Merge 2 playlists' })).toBeEnabled();
    await page.getByRole('button', { name: 'Merge 2 playlists' }).click();
    await expect(page.getByTestId('track-row')).toHaveCount(3, { timeout: 30_000 });
    await expect(page.getByText('Delilah (pull me out of this)')).toBeVisible();
    await expect(page.getByText('One More Time')).toBeVisible();

    await page.getByRole('button', { name: 'Save as new playlist' }).click();
    const mergeDialog = page.getByRole('dialog');
    await mergeDialog.locator('#smart-new-name').fill('Merged E2E Mix');
    await mergeDialog.getByRole('button', { name: 'Create playlist' }).click();
    await expect(page).toHaveURL(/\/playlists\/new-pl-\d+$/, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: 'Merged E2E Mix', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('track-row')).toHaveCount(3, { timeout: 20_000 });

    // ── Split: My Mix (2 tracks) into 2 parts ─────────────────────────────
    await page.goto('/smart-playlist');
    await page.getByRole('tab', { name: 'Split' }).click();
    await expect(page.locator('#split-source option[value="pl-own-1"]')).toHaveCount(1, { timeout: 20_000 });
    await page.locator('#split-source').selectOption('pl-own-1');
    await page.getByRole('tab', { name: 'Into a number of parts' }).click();
    await page.locator('input[aria-label="Number of parts"]').fill('2');
    await page.getByRole('button', { name: 'Load tracks & preview' }).click();
    await expect(page.getByText('Loaded 2 of 2 tracks')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText('2 parts')).toBeVisible();
    await page.getByRole('button', { name: 'Create 2 playlists' }).click();
    await expect(page).toHaveURL(/\/playlists$/, { timeout: 30_000 });
    await expect(page.getByText('Playlists created')).toBeVisible({ timeout: 15_000 });
  });
});

test.describe('Campaigns & public landing pages', () => {
  test('create an active campaign, share it, count one real landing-page visit and create a draft that never counts', async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page, { name: 'Campaign Curator' });
    await connectSpotify(page);

    await page.goto('/campaigns');
    await expect(page.getByRole('heading', { name: 'Campaign manager', level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'No campaigns yet' })).toBeVisible();

    // ── Active campaign ───────────────────────────────────────────────────
    await page.getByRole('link', { name: 'New campaign' }).click();
    await expect(page).toHaveURL(/\/campaigns\/new$/);
    await page.locator('#campaign-title').fill('E2E Launch');
    await page.locator('#campaign-description').fill('A real campaign created by the browser test.');
    await expect(page.locator('#campaign-playlist option[value="pl-own-1"]')).toHaveCount(1, { timeout: 20_000 });
    await page.locator('#campaign-playlist').selectOption('pl-own-1');
    await page.locator('#campaign-start').fill(isoDate(-1));
    await page.locator('#campaign-end').fill(isoDate(1));
    await page.locator('#campaign-status').selectOption('active');
    await page.getByRole('button', { name: 'Create campaign' }).click();

    await expect(page).toHaveURL(/\/campaigns$/, { timeout: 30_000 });
    await expect(page.getByText('Campaign created', { exact: true })).toBeVisible({ timeout: 15_000 });
    const activeCard = page.getByTestId('campaign-card').filter({ hasText: 'E2E Launch' });
    await expect(activeCard).toBeVisible({ timeout: 20_000 });
    await expect(activeCard.getByText('Active', { exact: true })).toBeVisible();

    // Share dialog exposes URL, QR code and a working copy button.
    await activeCard.getByRole('button', { name: 'Share', exact: true }).click();
    const shareDialog = page.getByRole('dialog');
    await expect(shareDialog.getByRole('heading', { name: 'Share "E2E Launch"' })).toBeVisible();
    const shareUrl = (await shareDialog.locator('span.font-mono').first().textContent())?.trim() ?? '';
    expect(shareUrl).toMatch(/\/c\/[a-z0-9-]+$/i);
    const slug = shareUrl.split('/c/')[1];
    await expect(shareDialog.locator('canvas[aria-label="QR code for the campaign link"]')).toBeVisible({ timeout: 15_000 });
    await shareDialog.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(shareDialog.getByRole('button', { name: 'Copied' })).toBeVisible();
    await shareDialog.getByRole('button', { name: 'Close dialog' }).click();
    await expect(shareDialog).toHaveCount(0);

    // Public landing page: content, playlist link and one counted view.
    await page.goto(`/c/${slug}`);
    await expect(page.getByRole('heading', { name: 'E2E Launch', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('A real campaign created by the browser test.').first()).toBeVisible();
    await expect(page.getByText('Campaign Curator').first()).toBeVisible();
    const playlistLink = page.getByRole('link', { name: /Open playlist on Spotify/i }).first();
    await expect(playlistLink).toHaveAttribute('href', /open\.spotify\.com\/playlist\/pl-own-1/);
    await expect(page.getByText(/1 landing-page view\b/).first()).toBeVisible({ timeout: 20_000 });

    // Reloading inside the 15-minute throttle window must not inflate the count.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'E2E Launch', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/1 landing-page view\b/).first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(800);
    await expect(page.getByText(/2 landing-page views/)).toHaveCount(0);

    // Card shows the real visit count, and the edit page shares the same link.
    await page.goto('/campaigns');
    await expect(activeCard.getByText('1', { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    await activeCard.getByRole('link', { name: 'E2E Launch' }).click();
    await expect(page).toHaveURL(/\/campaigns\/[^/]+\/edit$/);
    await expect(page.getByRole('heading', { name: 'Edit campaign', level: 1 })).toBeVisible();
    await expect(page.getByText(shareUrl)).toBeVisible();
    await expect(page.locator('p').filter({ hasText: 'landing-page visit so far' })).toContainText('1');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Campaign updated', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page).toHaveURL(/\/campaigns$/, { timeout: 30_000 });

    // ── Draft campaign never counts visits ────────────────────────────────
    await page.getByRole('link', { name: 'New campaign' }).click();
    await page.locator('#campaign-title').fill('E2E Draft');
    await expect(page.locator('#campaign-playlist option[value="pl-own-2"]')).toHaveCount(1, { timeout: 20_000 });
    await page.locator('#campaign-playlist').selectOption('pl-own-2');
    await page.locator('#campaign-start').fill(isoDate(-1));
    await page.locator('#campaign-end').fill(isoDate(1));
    await expect(page.locator('#campaign-status')).toHaveValue('draft');
    await page.getByRole('button', { name: 'Create campaign' }).click();
    await expect(page).toHaveURL(/\/campaigns$/, { timeout: 30_000 });

    const draftCard = page.getByTestId('campaign-card').filter({ hasText: 'E2E Draft' });
    await expect(draftCard).toBeVisible({ timeout: 20_000 });
    await draftCard.getByRole('button', { name: 'Share', exact: true }).click();
    const draftDialog = page.getByRole('dialog');
    const draftUrl = (await draftDialog.locator('span.font-mono').first().textContent())?.trim() ?? '';
    const draftSlug = draftUrl.split('/c/')[1];
    expect(draftSlug).toBeTruthy();
    await draftDialog.getByRole('button', { name: 'Close dialog' }).click();

    await page.goto(`/c/${draftSlug}`);
    await expect(page.getByRole('heading', { name: "This campaign isn't live yet" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/landing-page view/)).toHaveCount(0);
    await expect(page.getByRole('link', { name: /Open playlist on Spotify/i })).toHaveCount(0);

    // Still zero visits after opening the draft page.
    await page.goto('/campaigns');
    await draftCard.getByRole('link', { name: 'E2E Draft' }).click();
    await expect(page.locator('p').filter({ hasText: 'landing-page visits so far' })).toContainText('0');

    // Delete the draft via the card menu.
    await page.goto('/campaigns');
    await draftCard.getByRole('button', { name: 'More actions for E2E Draft' }).click();
    await page.getByRole('menuitem', { name: 'Delete campaign' }).click();
    const deleteDialog = page.getByRole('alertdialog');
    await expect(deleteDialog.getByText('Delete campaign "E2E Draft"?')).toBeVisible();
    await deleteDialog.getByRole('button', { name: 'Delete campaign' }).click();
    await expect(page.getByText('Campaign deleted', { exact: true })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('campaign-card').filter({ hasText: 'E2E Draft' })).toHaveCount(0, { timeout: 15_000 });
    await expect(activeCard).toBeVisible();
  });
});

test.describe('Import / export, activity & dashboard', () => {
  test('import a playlist and a track list, export CSV/JSON, filter activity and see dashboard progress', async ({ page }) => {
    test.setTimeout(120_000);
    await signUp(page);
    await connectSpotify(page);

    // ── Import a playlist by link ─────────────────────────────────────────
    await page.goto('/import-export');
    await expect(page.getByRole('heading', { name: 'Import & export', level: 1 })).toBeVisible();
    await page.getByLabel('Spotify playlist link, URI or ID').fill('https://open.spotify.com/playlist/pl-collab-1?si=e2e');
    await page.getByRole('button', { name: 'Import playlist' }).click();
    await expect(page.getByText('Playlist added to workspace')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Imported', { exact: true })).toBeVisible();
    await expect(page.getByText('Shared Collab').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /Open playlist/ })).toHaveAttribute('href', '/playlists/pl-collab-1');

    // Invalid link is rejected without calling Spotify.
    await page.getByLabel('Spotify playlist link, URI or ID').fill('not a playlist');
    await page.getByRole('button', { name: 'Import playlist' }).click();
    await expect(page.getByText(/That does not look like a Spotify playlist link/)).toBeVisible();

    // ── Import a track list: one matched row, one unmatched row ───────────
    await page.getByLabel('Track list to import').fill('Daft Punk - One More Time\nUnknown Artist - Nonexistent Song');
    await page.getByRole('button', { name: 'Preview track list' }).click();
    await expect(page.getByText(/2 tracks found \(CSV\)/)).toBeVisible();
    await expect(page.getByText('Pending')).toHaveCount(2);
    await page.getByRole('button', { name: 'Match with Spotify' }).click();
    await expect(page.getByText('Matched', { exact: true })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText('No match', { exact: true })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/1 matched/)).toBeVisible();

    await page.locator('#import-target').selectOption('pl-own-1');
    await page.getByRole('button', { name: 'Add 1 to playlist' }).click();
    await expect(page.getByText('Tracks added')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Added 1 track to the selected playlist.')).toBeVisible();

    // ── Exports: CSV + full workspace JSON ────────────────────────────────
    const playlistsCard = page.locator('div.rounded-2xl').filter({ has: page.getByRole('heading', { name: 'Playlists CSV' }) });
    const playlistsCsvPromise = page.waitForEvent('download');
    await playlistsCard.getByRole('button', { name: 'Download CSV' }).click();
    const playlistsCsv = await playlistsCsvPromise;
    expect(playlistsCsv.suggestedFilename()).toMatch(/^mixsongs-playlists-\d{4}-\d{2}-\d{2}\.csv$/);
    const playlistsCsvText = await fs.readFile(await playlistsCsv.path(), 'utf8');
    expect(playlistsCsvText).toContain('Shared Collab');
    expect(playlistsCsvText).toContain('pl-collab-1');

    const workspaceJsonPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Download workspace JSON' }).click();
    const workspaceJson = await workspaceJsonPromise;
    expect(workspaceJson.suggestedFilename()).toMatch(/^mixsongs-workspace-\d{4}-\d{2}-\d{2}\.json$/);
    const backup = JSON.parse(await fs.readFile(await workspaceJson.path(), 'utf8'));
    expect(backup.app).toBe('MixSongs');
    expect(backup.formatVersion).toBe(1);
    expect(backup.playlists.some((entry: { spotifyPlaylistId: string }) => entry.spotifyPlaylistId === 'pl-collab-1')).toBe(true);
    expect(backup.activity.some((entry: { action: string }) => entry.action === 'import.playlist')).toBe(true);
    expect(JSON.stringify(backup)).not.toContain('refresh-token');

    // ── Activity log: real events, filters and search ─────────────────────
    await page.goto('/activity');
    await expect(page.getByRole('heading', { name: 'Activity history', level: 1 })).toBeVisible();
    await expect(page.getByText('Connected Spotify account').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Imported playlist "Shared Collab" into the workspace')).toBeVisible();
    await expect(page.getByText('Imported 1 track into "My Mix"')).toBeVisible();
    await expect(page.getByText('Exported workspace JSON')).toBeVisible({ timeout: 15_000 });

    await page.locator('#activity-category').selectOption('import_export');
    await expect(page.getByText('Imported playlist "Shared Collab" into the workspace')).toBeVisible();
    await expect(page.getByText('Connected Spotify account')).toHaveCount(0);
    await expect(page.getByText(/Showing \d+ of \d+ loaded events/)).toBeVisible();

    await page.getByPlaceholder('Search activity…').fill('Shared Collab');
    await expect(page.getByText('Imported playlist "Shared Collab" into the workspace')).toBeVisible();
    await expect(page.getByText('Imported 1 track into "My Mix"')).toHaveCount(0);

    await page.getByRole('button', { name: 'Clear filters' }).first().click();
    await page.getByPlaceholder('Search activity…').fill('zzz-nothing-matches');
    await expect(page.getByRole('heading', { name: 'No activity matches these filters' })).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).first().click();
    await expect(page.getByText('Connected Spotify account').first()).toBeVisible();

    // Export the activity CSV from the page header.
    const activityCsvPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export CSV \(/ }).click();
    const activityCsv = await activityCsvPromise;
    expect(activityCsv.suggestedFilename()).toMatch(/^mixsongs-activity-\d{4}-\d{2}-\d{2}\.csv$/);
    const activityCsvText = await fs.readFile(await activityCsv.path(), 'utf8');
    expect(activityCsvText).toContain('spotify.connected');
    expect(activityCsvText).toContain('import.playlist');

    // ── Dashboard reflects the real workspace state ───────────────────────
    await page.goto('/dashboard');
    await expect(page.getByText(/2 of 5 steps complete\./)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Imported playlist "Shared Collab" into the workspace').first()).toBeVisible();
    await page.getByRole('link', { name: /My Playlists/ }).first().click();
    await expect(page).toHaveURL(/\/playlists$/);
    await expect(page.getByTestId('playlist-card').filter({ hasText: 'Shared Collab' })).toBeVisible({ timeout: 20_000 });
  });
});
