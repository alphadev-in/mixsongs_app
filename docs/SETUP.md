# MixSongs setup guide

This guide walks through running MixSongs locally (emulators), configuring Firebase and Spotify, and deploying it to your own project. Nothing in this repository has been deployed to the existing `mixsongsuk` project.

---

## 1. Prerequisites

| Tool | Version | Why |
| --- | --- | --- |
| Node.js | 22+ | Vite frontend, Cloud Functions runtime (`nodejs22`) |
| npm | 10+ | dependency management |
| Java | 21+ | Firestore emulator |
| Firebase CLI | 14/15+ | emulators and deployment (`npm i -g firebase-tools`) |
| Google Cloud SDK (`gsutil`) | optional | applying Storage CORS in production |
| Playwright Chromium | optional | E2E tests (`npx playwright install chromium`) |

---

## 2. Install

```bash
npm install
npm --prefix functions install
```

---

## 3. Environment variables

### 3.1 Frontend (`.env.local`)

Copy `.env.example` to `.env.local`. Vite embeds every `VITE_*` variable into the browser bundle, so **only public identifiers belong here**. Never put a Spotify client secret or a service-account key in a `VITE_*` variable.

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_FIREBASE_API_KEY` | production | Firebase Web App config |
| `VITE_FIREBASE_AUTH_DOMAIN` | production | e.g. `<project>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | production | |
| `VITE_FIREBASE_STORAGE_BUCKET` | production | e.g. `<project>.appspot.com` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | production | |
| `VITE_FIREBASE_APP_ID` | production | |
| `VITE_SPOTIFY_CLIENT_ID` | yes | Spotify Developer Dashboard → your app → Client ID |
| `VITE_SPOTIFY_REDIRECT_URI` | recommended | Must exactly match a Redirect URI in the Spotify dashboard. Defaults to `${window.location.origin}/auth/spotify/callback`. |
| `VITE_APP_URL` | optional | Public URL used for campaign share links. Defaults to `window.location.origin`. |
| `VITE_FUNCTIONS_REGION` | yes | Defaults to `us-central1`; must equal `FUNCTIONS_REGION`. |
| `VITE_USE_FIREBASE_EMULATORS` | local | `true` to connect Auth/Firestore/Functions/Storage SDKs to the emulators |
| `VITE_EMULATOR_HOST` | local | Defaults to `127.0.0.1` |

When `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID` or `VITE_FIREBASE_APP_ID` is missing the app boots to a "Setup required" screen instead of crashing.

Local `.env.local` example:

```env
VITE_FIREBASE_API_KEY=demo-api-key
VITE_FIREBASE_AUTH_DOMAIN=demo-mixsongs.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-mixsongs
VITE_FIREBASE_STORAGE_BUCKET=demo-mixsongs.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=0
VITE_FIREBASE_APP_ID=1:0:web:0
VITE_SPOTIFY_CLIENT_ID=<your-spotify-client-id>
VITE_SPOTIFY_REDIRECT_URI=http://127.0.0.1:5173/auth/spotify/callback
VITE_FUNCTIONS_REGION=us-central1
VITE_USE_FIREBASE_EMULATORS=true
VITE_EMULATOR_HOST=127.0.0.1
```

> With the emulators you can use any non-empty "demo" values if you are only testing auth/workspace features without Spotify. Signing in with Google requires a real Firebase project because the emulator cannot complete the Google popup flow; use email/password locally.

### 3.2 Cloud Functions (`functions/.env`)

Copy `functions/.env.example` to `functions/.env` (gitignored).

| Variable | Required | Notes |
| --- | --- | --- |
| `SPOTIFY_CLIENT_ID` | yes | Same Client ID as the frontend. |
| `SPOTIFY_CLIENT_SECRET` | recommended | Server-only. Used as HTTP Basic auth for token exchange/refresh. If omitted, the functions fall back to PKCE-only token requests (`client_id` in the body). |
| `SPOTIFY_REDIRECT_URI` | optional | Pin the redirect URI used during token exchange. When empty, the value the client sends is used and validated against Spotify. |
| `FUNCTIONS_REGION` | yes | Default `us-central1`. Must match `VITE_FUNCTIONS_REGION`. |
| `ALLOWED_ORIGINS` | production | Comma-separated list of browser origins allowed to call the functions. Empty = allow all (convenient for local dev, not recommended for production). |
| `SPOTIFY_API_BASE_URL` | tests only | Overridden by the test runners to point at the mock Spotify server. |
| `SPOTIFY_ACCOUNTS_BASE_URL` | tests only | Same. |

---

## 4. Firebase project setup

1. Create a project at <https://console.firebase.google.com>. Cloud Functions deployment requires the **Blaze** (pay-as-you-go) plan.
2. Add a **Web App** (`</>`), copy the config values into `.env.local`.
3. **Authentication** → *Sign-in method*: enable **Email/Password** and **Google**.
4. **Authentication** → *Settings* → *Authorized domains*: add your Hosting domain(s) (and `localhost` / `127.0.0.1` if you test directly against the live project locally).
5. **Firestore Database**: create the database in **production mode** (the app also requests `(default)` and uses the emulators locally).
6. **Storage**: enable it (required for campaign cover uploads).
7. Point `.firebaserc` at your project (currently `mixsongsuk` is still listed — change it or always pass `--project <id>`):

   ```json
   { "projects": { "default": "<your-project-id>" } }
   ```

8. Deploy rules and indexes:

   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage --project <your-project-id>
   ```

### Firestore rules and indexes

- `firestore.rules` — everything is scoped to `users/{uid}/...`; each document type validates its exact field set. `spotifyAccounts/{uid}` denies all client reads/writes (Admin SDK only). `publicCampaigns/{slug}` is publicly readable; owners may update only content fields, while `visitCount`, `dailyVisits` and `lastVisitAt` are Cloud Function-only.
- `firestore.indexes.json` — composite indexes for `activity(category, timestamp)`, `activity(playlistId, timestamp)` and `campaigns(status, updatedAt)`.

### Cloud Functions configuration

For **local development**, `functions/.env` is read by the Functions emulator.

For **production**, two options:

1. **Deploy the functions `.env` file.** Create `functions/.env` locally with real production values and run `npm run deploy`. The Firebase CLI loads `.env` variables into deployed functions (the file stays untracked thanks to `.gitignore`). This is the simplest path given the code reads `process.env` directly.
2. **Secret Manager.** Store the secret:

   ```bash
   firebase functions:secrets:set SPOTIFY_CLIENT_SECRET
   ```

   Then either declare `defineSecret('SPOTIFY_CLIENT_SECRET')` in `functions/src/index.ts` and add it to each callable's options, or map it into `process.env` at deployment time. The current source reads `process.env.SPOTIFY_CLIENT_SECRET` and does **not** declare `defineSecret`, so creating the secret alone is not sufficient until you add that binding or use option 1.

Never commit `functions/.env` or service-account JSON. Both are gitignored.

### Storage CORS

Campaign cover uploads use client-side resumable uploads. Apply CORS to the bucket (edit `storage.cors.json` to list only your origins first):

```bash
gsutil cors set storage.cors.json gs://<your-project-id>.appspot.com
```

Storage rules (`storage.rules`) allow public read only under `users/{uid}/campaigns/{campaignId}/...`, owner-only writes, a 2 MB size limit and `image/png|jpeg|jpg|webp` content types. Everything else is denied.

### Emulators

```bash
npm run emulators    # auth:9099, firestore:8080, functions:5001, storage:9199, UI:4000
npm run dev          # Vite dev server at http://127.0.0.1:5173
```

The emulator command always uses `--project demo-mixsongs`, so your real project is never touched. If port 5001 or 8080 is busy, stop the conflicting process or change ports in `firebase.json` and `src/firebase/config.ts` (`connectToEmulators`).

---

## 5. Spotify Developer app setup

1. Create an app at the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Copy the **Client ID** to `.env.local` (`VITE_SPOTIFY_CLIENT_ID`) and `functions/.env` (`SPOTIFY_CLIENT_ID`). Put the **Client Secret** only in `functions/.env` (or Secret Manager).
3. Add **Redirect URIs** — exact matches including scheme, host, port and path:
   - Local: `http://127.0.0.1:5173/auth/spotify/callback` (add `http://localhost:5173/auth/spotify/callback` if you use `localhost`)
   - Production: `https://<your-domain>/auth/spotify/callback`
4. **Scopes** requested by MixSongs:
   `user-read-private user-read-email playlist-read-private playlist-read-collaborative playlist-modify-public playlist-modify-private ugc-image-upload`
5. **Development mode:** new apps start in Development mode and only allowlisted accounts (added under *User Management*, up to 25) can authorize. To let any user connect, apply for Extended Quota Mode via the dashboard.
6. **Personal tier limitations:** newer/limited Spotify apps may not receive artist `followers`, `popularity` or `genres`, and `/artists/{id}/top-tracks` and `/recommendations` are unavailable. MixSongs does not call those endpoints; it shows "not provided by Spotify" fallbacks and uses artist search for smart playlists. See `docs/API_NOTES.md`.

---

## 6. Deployment

```bash
# 1. Build with production env (.env.production or .env.local without emulator flags)
#    VITE_USE_FIREBASE_EMULATORS=false (or remove it)
# 2. Ensure functions/.env has production SPOTIFY_* and ALLOWED_ORIGINS values
# 3. Update .firebaserc or pass --project <id>
# 4. Apply Storage CORS once (see above)
npm run deploy
```

`npm run deploy` runs:

1. `npm run build` → `tsc --noEmit && vite build` (outputs `dist/`)
2. `npm run functions:build` → compiles `functions/src` to `functions/lib`
3. `firebase deploy --only hosting,functions,firestore:rules,firestore:indexes,storage`

Hosting config in `firebase.json` rewrites all paths to `/index.html` (SPA routing), caches hashed assets for a year, marks `index.html` no-store, and sets `X-Content-Type-Options`, `X-Frame-Options` and `Referrer-Policy` headers.

**Warning:** `.firebaserc` defaults to `mixsongsuk`. Pass `--project <id>` if you want to deploy somewhere else. Do not run `npm run deploy` unless you intend to deploy to `mixsongsuk` (or have changed `.firebaserc`).

**App Hosting push-to-deploy:** `apphosting.yaml` runs `npm run build` and `node server.mjs` (serving `dist/` on `$PORT`). Connect the App Hosting backend to this GitHub repo with root directory `/`, live branch `main`, and set the required `VITE_*` variables in the backend's **Settings → Environment** so they are available at build time. Pushing to the live branch then triggers a rollout. `firebase.json` Hosting config is still used by `npm run deploy`.

### Production checklist

- [ ] Rotate every credential that appeared in the old repository history (Spotify secret, Firebase service-account key, Gemini/AI API key, anything in old `.env*` files).
- [ ] Confirm `.env*`, `functions/.env*` and service-account JSON are not tracked (`git status`, `git log --all -- .env*`).
- [ ] Purge old secrets from git history or start a fresh repository before pushing publicly (history was intentionally not rewritten).
- [ ] Auth authorized domains limited to production host(s) + localhost if needed.
- [ ] `ALLOWED_ORIGINS` set on functions.
- [ ] `storage.cors.json` origins limited; CORS applied to the bucket.
- [ ] Firestore rules + indexes deployed.
- [ ] Spotify dashboard redirect URIs limited to production (+ local).
- [ ] Real Spotify OAuth verified with an allowlisted account on the deployed HTTPS origin.
- [ ] Optional: enable Firebase App Check and enforce it on callables (not enabled by default because it requires a reCAPTCHA provider).

---

## 7. Testing

All automated suites run against the isolated demo project `demo-mixsongs` and a mock Spotify server; they never touch a real Firebase project or Spotify account.

```bash
npm test                    # 70 Vitest unit tests
npm run test:integration    # 270 emulator-backed checks (rules, callables, failure injection)
npm run test:e2e            # Playwright browser suite (Chromium)
npm run test:all            # unit + integration

# Run subsets
npm run test:e2e -- auth.spec.ts
npm run test:e2e -- workspace.spec.ts -g "sync, search"
npm run test:e2e -- smart-campaigns.spec.ts responsive.spec.ts
```

Prerequisites: `firebase` CLI on `PATH`, Java, and Chromium installed via `npx playwright install chromium`.

- `scripts/test-integration.mjs` builds functions, starts the mock Spotify server on port 8791 (override with `MOCK_SPOTIFY_PORT`) and runs `firebase emulators:exec --project demo-mixsongs --only auth,firestore,functions,storage`.
- `scripts/test-e2e.mjs` builds functions and the frontend with emulator/mock env baked in, starts `vite preview` on port 5173 (override with `E2E_APP_PORT`), starts the mock Spotify server in Playwright `globalSetup`, and runs Playwright inside the emulator wrapper.
- The mock server (`tests/mocks/spotify-server.mjs`) implements `/authorize` (PKCE S256 challenge validation + redirect), `/api/token` (authorization code + refresh token grant, `invalid_grant` and `invalid_client` scenarios), playlists, items, library follow/unfollow/contains, search, artists/albums/tracks and failure injection (quota 429, plain 429 with `Retry-After`, one 401 refresh, 5xx).

Tests may leave behind `test-results/` (screenshots, traces) and emulator debug logs; both are ignored by git.

---

## 8. Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| "Setup required" screen | `.env.local` missing `VITE_FIREBASE_*`; restart `npm run dev` after editing env files (Vite only reads them at startup). |
| Google sign-in popup fails locally | Expected against the emulator. Enable the Google provider in a real project or use email/password. |
| Spotify callback shows "Invalid state" | The OAuth `state` is stored in `sessionStorage`; opening the callback in a different tab/window or clearing storage mid-flow triggers this. Restart the flow from Connect Spotify. |
| Spotify callback shows redirect URI mismatch | The Redirect URI must match exactly in Spotify dashboard, `VITE_SPOTIFY_REDIRECT_URI` and (if set) `SPOTIFY_REDIRECT_URI`. |
| `invalid_client` error on connect | `SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` in `functions/.env` do not match the Spotify app. |
| "Spotify login expired / reconnect" (`needsReauth`) | Refresh token was revoked or expired. Click Connect Spotify again. |
| Functions callable fails with CORS | Set `ALLOWED_ORIGINS` to include your origin (comma-separated, no trailing slash). |
| Emulator port busy | Stop the other emulator/JVM, or update `firebase.json` and `src/firebase/config.ts`. |
| Firestore "missing index" error | Deploy indexes: `firebase deploy --only firestore:indexes`. |
| Cover upload fails in production | Apply Storage CORS and check the bucket name in `.env.local`. |
| Search artists shows no genres/followers | Spotify did not include them for your app (Personal tier); the UI shows "not provided by Spotify". |
