# MixSongs backend & API notes

Reference for the Cloud Functions contract, Spotify endpoints, error/retry behaviour, data model, security rules and activity actions.

---

## 1. Cloud Functions (callable, v2)

All functions are `onCall` HTTPS callables. Default options: region from `FUNCTIONS_REGION` (default `us-central1`), `maxInstances: 20`, `timeoutSeconds: 120`, `memory: '256MiB'`, CORS restricted by `ALLOWED_ORIGINS` when set. Every callable except `trackCampaignVisit` requires a Firebase Auth ID token; the function uses `request.auth.uid` and never trusts a client-supplied user id.

| Function | Auth | Purpose |
| --- | --- | --- |
| `spotifyExchangeCode` | required | Exchange a Spotify PKCE authorization code for tokens, fetch the Spotify profile, store tokens in `spotifyAccounts/{uid}`, write a sanitized summary to `users/{uid}/spotifyConnection/current`, return `{ connection }`. |
| `spotifyDisconnect` | required | Delete `spotifyAccounts/{uid}` and reset the connection summary to disconnected. Returns `{ connection }`. |
| `spotifyApi` | required | Whitelisted Spotify Web API proxy. Input: `{ action: string, params?: object }`. Returns `{ ok: true, data }`. |
| `trackCampaignVisit` | public | Count a landing-page view for `{ slug }`. Returns `{ counted: boolean, visitCount: number, status: string }`. |

### 1.1 `spotifyExchangeCode`

Input (validated with Zod):

```ts
{ code: string, codeVerifier: string /* 43–128 chars, RFC 7636 charset */, redirectUri: string /* URL */ }
```

- The server uses `SPOTIFY_REDIRECT_URI` when configured, otherwise the client-supplied `redirectUri`.
- Token request goes to `${SPOTIFY_ACCOUNTS_BASE_URL}/api/token` with `grant_type=authorization_code`. When `SPOTIFY_CLIENT_SECRET` is set, credentials use HTTP Basic auth (`client_id:client_secret`); otherwise `client_id` is sent in the body (PKCE-only).
- No refresh token → error `unavailable` asking the user to remove MixSongs from their Spotify account apps and retry.
- Tokens are **never** returned to the browser. The returned `connection` summary contains Spotify user id/display name/email/image/product/country/scopes/timestamps and status flags only.

### 1.2 `spotifyDisconnect`

Deletes the private token document and updates the summary. Logged as `spotify.disconnected` activity by the client.

### 1.3 `spotifyApi` operations

Paths and limits follow Spotify's Web API as of 2026. Inputs are validated with Zod; playlist mutation operations verify ownership/collaboration access first.

| `action` | Spotify endpoint | Notes |
| --- | --- | --- |
| `getMe` | `GET /me` | current user profile |
| `getMyPlaylists` | `GET /me/playlists` | `limit` 1–50 (default 50), `offset` ≥ 0 |
| `getPlaylist` | `GET /playlists/{id}` | |
| `getPlaylistItems` | `GET /playlists/{id}/items` | `limit` 1–100 (default 100), `offset` |
| `createPlaylist` | `POST /me/playlists` | `name` 1–100, `description` ≤ 300, `public`, `collaborative`. Public + collaborative is rejected. |
| `updatePlaylist` | `PUT /playlists/{id}` | ownership checked; collaborative forces `public: false`; can't make a collaborative playlist public without turning collaboration off |
| `addPlaylistItems` | `POST /playlists/{id}/items` | 1–100 URIs per call, optional `position`; edit access checked |
| `removePlaylistItems` | `DELETE /playlists/{id}/items` | 1–100 URIs, optional `snapshot_id`; edit access checked |
| `reorderPlaylistItems` | `PUT /playlists/{id}/items` | range start / insert before / range length / optional snapshot; edit access checked |
| `replacePlaylistItems` | `PUT /playlists/{id}/items` | 1–100 URIs; edit access checked |
| `dedupePlaylist` | reads `/playlists/{id}/items` then `DELETE` | keeps first occurrence of each track URI |
| `followPlaylist` | `PUT /me/library?uris=spotify:playlist:{id}` | follow / add to library |
| `unfollowPlaylist` | `DELETE /me/library?uris=spotify:playlist:{id}` | unfollow — Spotify has no third-party playlist delete endpoint |
| `getSavedPlaylists` | `GET /me/library/contains` | up to 40 URIs |
| `uploadPlaylistCover` | `PUT /playlists/{id}/images` | base64 JPEG; requires `ugc-image-upload`; ownership checked |
| `search` | `GET /search` | `q`, types (artist/track/album), `limit` 1–10 per type; client uses ≤ 10 |
| `getArtist` | `GET /artists/{id}` | |
| `getArtists` | `GET /artists?ids=` | up to 50 ids |
| `getArtistAlbums` | `GET /artists/{id}/albums` | include groups / limit / offset |
| `getAlbum` | `GET /albums/{id}` | |
| `getAlbumTracks` | `GET /albums/{id}/tracks` | limit/offset |
| `getTracks` | `GET /tracks?ids=` | up to 50 ids |

**Deliberately not used:** `/artists/{id}/top-tracks`, `/recommendations`, `/artists/{id}/related-artists`, audio-features/audio-analysis endpoints. Top tracks/recommendations are unavailable to newer/Personal-tier apps; MixSongs uses search with the artist name and labels the section accordingly. No stream counts, listener counts, saves or demographics are requested or invented.

### 1.4 `trackCampaignVisit`

Input: `{ slug }` validated as `/^[a-z0-9][a-z0-9-]{2,78}[a-z0-9]$/`.

- Looks up `publicCampaigns/{slug}` inside a Firestore transaction.
- Counts a visit only when `status === 'active'` and today's UTC date (`YYYY-MM-DD`) falls within `startDate..endDate` (inclusive; missing dates are unbounded).
- Increments `visitCount` and `dailyVisits.<YYYY-MM-DD>`, sets `lastVisitAt` on `publicCampaigns/{slug}` and mirrors the increment into the owner's private `users/{ownerId}/campaigns/{campaignId}.visitCount` (resolved through `ownerId` + `campaignId` stored on the public mirror) so the dashboard and campaign manager update live.
- Throttles per `ip:slug` for 15 minutes in memory (best-effort per function instance; IP derived from `rawRequest.ip` or first `x-forwarded-for` entry). The Firestore increment itself is transactional.
- Draft, paused and completed campaigns return `counted: false` and never increment.
- These are **MixSongs landing-page views**, not Spotify streams or listeners.

---

## 2. Spotify auth & token lifecycle

- **Flow:** Authorization Code + PKCE (S256). The browser generates `code_verifier` and `code_challenge`, a random `state` nonce stored in `sessionStorage`, and redirects to `${SPOTIFY_ACCOUNTS_BASE_URL}/authorize` with the scopes below.
- **Scopes:** `user-read-private user-read-email playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private ugc-image-upload`.
- **Callback route:** `/auth/spotify/callback`. Validates `state`, shows Spotify's `error` param if denied, then calls `spotifyExchangeCode` with the code and verifier.
- **Storage:** access token, refresh token, expiry and scopes live in `spotifyAccounts/{uid}` (Admin SDK only). The browser can read only `users/{uid}/spotifyConnection/current`, which excludes tokens.
- **Refresh:** access tokens are refreshed ~60 seconds before expiry. On a 401 from Spotify the client refreshes once and retries the request.
- **Revoked/expired refresh token:** `invalid_grant` → stored tokens are deleted, summary marked `needsReauth`, error code `reauth`. The UI asks the user to reconnect.
- **Misconfigured client:** `invalid_client` → configuration error surfaced to the user without leaking secret values.
- **`needsReauth`** connections hide Spotify-gated pages behind a reconnect prompt until the user re-authorizes.

### Error / retry behaviour

| Spotify response | Handling |
| --- | --- |
| `429` with `error.reason === 'QUOTA_EXCEEDED'` | **Not retried.** Mapped to `quota`; surfaced immediately. |
| `429` (plain rate limit) | Retried up to 2 times, honouring `Retry-After` when ≤ 4 seconds (otherwise 1s/2s backoff), then `rate_limited`. |
| `401` | Refresh token once and retry the request; if refresh fails with `invalid_grant` → `reauth`. |
| `5xx` | One retry, then `unavailable`. |
| `403` on ownership/edit checks | `forbidden` with a clear message. |
| `404` | `not_found`. |
| Other 4xx | Mapped to `invalid_request`/`bad_request` with Spotify's message. |

Callable errors are `HttpsError`s whose `details.code` is one of: `invalid_request`, `bad_request`, `unauthenticated`, `not_configured`, `reauth`, `forbidden`, `not_allowlisted`, `not_found`, `rate_limited`, `quota`, `unavailable`, `internal`. The frontend maps these to human-readable toasts (`src/lib/errors.ts`).

---

## 3. Data model (Firestore)

All workspace data is nested under the signed-in user's document. Clients read/write through security rules that validate exact field sets.

| Path | Description |
| --- | --- |
| `users/{uid}` | Public profile: `name`, `email`, `photoURL`, `createdAt`, `updatedAt`. |
| `users/{uid}/spotifyConnection/current` | Read-only summary written by functions: `connected`, `status` (`connected` / `needsReauth` / `disconnected`), `spotifyUserId`, `displayName`, `email`, `image`, `product`, `country`, `scope`, `connectedAt`, `tokenExpiresAt`, `refreshTokenExpiresAt`, `lastRefreshedAt`, `updatedAt`. |
| `users/{uid}/settings/preferences` | `theme` (`dark`/`light`/`system`), `defaultPublic`, `defaultCollaborative`, `confirmDestructive`, `compactRows`, `activityLogging`, `updatedAt`. |
| `users/{uid}/artists/{spotifyArtistId}` | Managed artists: Spotify id/name/image/genres/followers/popularity/url, `addedAt`, `updatedAt`. |
| `users/{uid}/playlists/{spotifyPlaylistId}` | Synced/imported/created playlists: Spotify id, name, description, owner, public/collaborative, trackCount, image, snapshotId, `isOwned`, `followed`, `linkedArtistId`, `syncedAt`, `updatedAt`. |
| `users/{uid}/tracks/{spotifyTrackId}` | Saved track library: Spotify track fields, album/artist info, `savedAt`, `updatedAt`. |
| `users/{uid}/activity/{eventId}` | Append-only activity events (client cannot update/delete). Keeps the most recent 500 loaded in the UI. |
| `users/{uid}/campaigns/{campaignId}` | Campaign content: title, description, slug, playlist refs, status (`draft`/`active`/`paused`/`completed`), start/end date (`YYYY-MM-DD`), channels, cover URL, visit fields (function-only), timestamps. |
| `users/{uid}/smartTemplates/{templateId}` | Saved Smart Builder rule sets: name, description, config, timestamps. |
| `spotifyAccounts/{uid}` | **Server-only** Spotify tokens and scopes (deny all client access). |
| `publicCampaigns/{slug}` | Sanitised public mirror for `/c/:slug`: title, description, owner display name, `ownerId`/`campaignId` references, playlist Spotify id/name/url, status, dates, `visitCount`, `dailyVisits`, `lastVisitAt`. Publicly readable; owner updates limited to content fields (references and visit fields are immutable from clients). Drafts are not shown as live and never count visits. |

### Storage

- `users/{uid}/campaigns/{campaignId}/{fileName}` — public read, owner-only write/delete, ≤ 2 MB, `image/png|jpeg|jpg|webp`.
- Everything else denied (see `storage.rules`).

### Firestore indexes

`firestore.indexes.json` defines composite indexes for:

- `activity`: `category ASC, timestamp DESC`
- `activity`: `playlistId ASC, timestamp DESC`
- `campaigns`: `status ASC, updatedAt DESC`

---

## 4. Analytics model

All analytics are derived from real workspace data and the activity log — nothing is fabricated and no Spotify stream/listener metrics are claimed.

- **Spotify-provided** badges: playlist track totals, follower counts, popularity, albums/releases.
- **MixSongs-calculated** labels: track adds/removes over time, most-added tracks/artists, smart playlist runs, campaign landing-page views and per-day visit chart (UTC days).
- Playlist analytics filters activity events by `playlistId`.
- Activity analytics scans the most recent 500 events loaded for the workspace and states that limit.
- Campaign visits come from `publicCampaigns/{slug}.visitCount` / `dailyVisits` and are always worded as "landing-page views".

---

## 5. Import / export

- **Playlist import:** accepts a Spotify playlist URL, URI or ID, normalises it, fetches the playlist + tracks through `spotifyApi`, and stores it in the workspace (regardless of ownership, marked `isOwned` only when owned).
- **Track-list import:** accepts CSV, JSON or plain text (`Artist - Title` per line, max 50 rows). Each row is resolved via Spotify track search with a minimum match score; rows below threshold are marked "No match". Resolved tracks can be appended to a playlist the user owns via `addPlaylistItems` (batched ≤ 100).
- **Exports:** Playlists/Track library/Artists/Campaigns/Activity CSV, playlist track CSV/JSON, smart builder result CSV, and a full workspace JSON backup (`app: "MixSongs"`, `formatVersion: 1`, counts + all workspace collections + activity). Exports are generated in the browser from loaded real data and never include Spotify tokens.

---

## 6. Activity actions

Append-only events with `action`, `category` (`spotify`, `playlist`, `track`, `artist`, `smart`, `campaign`, `import_export`), `title`, optional `description`, `playlistId`/`playlistName`, `entityId`/`entityType`, `metadata` (including track/artist references), and `timestamp`.

Actions used in the app:

- Spotify: `spotify.connected`, `spotify.disconnected`
- Playlists: `playlist.synced`, `playlist.created`, `playlist.updated`, `playlist.followed`, `playlist.unfollowed`, `playlist.removed_from_workspace`, `playlist.reordered`, `playlist.deduped`
- Tracks: `track.added`, `track.removed`, `tracks.saved`, `track.removed_from_library`, `tracks.removed_from_library`
- Artists: `artist.added`, `artist.removed`
- Smart Builder: `smart.saved`, `smart.applied`, `smart.merged`, `smart.split`, `smart.template_saved`, `smart.template_updated`
- Campaigns: `campaign.created`, `campaign.updated`, `campaign.status_changed`, `campaign.deleted`
- Import/export: `import.playlist`, `import.tracks_added`, `export.downloaded`, `export.activity`

Logging is skipped when the user disables "Activity logging" in Settings; the Activity page shows a banner explaining that new events are not being recorded. Existing events remain viewable and exportable.

---

## 7. Mock Spotify server & test coverage

`tests/mocks/spotify-server.mjs` (started on port 8791 by `tests/e2e/global-setup.mjs` and by the integration runner) implements:

- `GET /authorize` — validates `client_id`, `response_type=code`, `redirect_uri`, `code_challenge_method=S256`, `state`; stores the pending challenge and 302-redirects to `redirect_uri?code=...&state=...`.
- `POST /api/token` — authorization_code (verifies PKCE verifier against the challenge) and refresh_token grants; supports `invalid_grant` and `invalid_client` injection.
- `GET /me`, `GET /me/playlists` (owned + collaborative fixtures), playlist details/items, `POST/PUT/DELETE /playlists/{id}/items`, playlist image upload, `/me/library` follow/unfollow and `/me/library/contains`.
- `GET /search` (tracks/artists/albums), `/artists/{id}`, `/artists?ids=`, `/artists/{id}/albums`, `/albums/{id}`, `/albums/{id}/tracks`, `/tracks?ids=`.
- Failure injection for quota 429, plain 429 with `Retry-After`, 401 refresh-once, transient 5xx and `invalid_client`.
- Fixtures include artists with full metadata and `artist-4` ("Minimal Artist") lacking `followers`, `popularity` and `genres` to verify honest fallbacks.

The integration suite (`tests/integration/run.mjs`, 270 checks) exercises Firestore/Storage rules, callable auth and validation, token exchange/refresh/revocation, ownership checks, rate-limit/quota/5xx retry behaviour, campaign visit counting/throttling and workspace export shapes against the emulators (`demo-mixsongs`) with the mock Spotify server.

The E2E suite (`tests/e2e/`, Playwright/Chromium) covers auth/public pages, dashboard checklist, Spotify connect/disconnect, playlist CRUD, track add/remove, settings/theme/preferences, profile editing, confirm/activity-logging preferences, artists, track library, Smart Builder build/merge/split/templates, campaigns + public landing pages + visit counting, import/export, activity filters, light theme route smoke and mobile drawer navigation.
