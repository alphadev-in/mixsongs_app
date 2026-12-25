# MixSongs

**Spotify playlist management for artists, DJs, producers, labels and managers.**

MixSongs is a production-oriented SaaS web app built with **Vite + React + TypeScript + Tailwind CSS**, backed by **Firebase** (Auth, Firestore, Storage, Cloud Functions) and the **Spotify Web API** (OAuth 2.0 PKCE). It combines a real playlist workspace, an artist manager, a track library, a rule-based smart playlist builder, campaign landing pages with QR sharing, CSV/JSON import & export, an activity log and honest analytics — all from real Spotify and workspace data.

> **Status:** The frontend, Cloud Functions, Firestore/Storage rules and test suites are implemented and verified locally against Firebase Emulators and a mock Spotify server. Live Spotify OAuth against a real developer app has **not** been exercised in this environment (it requires your own Spotify Client ID and, for new apps in Development mode, an allowlisted Spotify account). See [Limitations](#honest-limitations--known-constraints).

---

## Table of contents

- [Features](#features)
- [Architecture](#architecture)
- [Quick start (local development)](#quick-start-local-development)
- [Firebase setup](#firebase-setup)
- [Spotify Developer app setup](#spotify-developer-app-setup)
- [Deployment](#deployment)
- [Testing](#testing)
- [Security model & secret rotation](#security-model--secret-rotation)
- [Honest limitations & known constraints](#honest-limitations--known-constraints)
- [Project structure](#project-structure)
- [Migration notes](#migration-notes)
- [Further documentation](#further-documentation)

---

## Features

### Public
- **Landing page** with product overview and auth entry points.
- **Email/password** registration and sign-in, **Google sign-in**, **password reset**, persistent sessions.
- **Public campaign landing pages** at `/c/:slug` with a Spotify playlist link and MixSongs-counted landing-page views.
- **404 page** and a **route-level error boundary**.

### Workspace (authenticated)
- **Dashboard** — greeting, onboarding checklist based on real workspace state, workspace stats, recent activity and playlists.
- **Spotify Connect** — OAuth 2.0 PKCE flow, granted-scope display, session health, disconnect, explicit re-consent when a token expires or is revoked.
- **My Playlists** — browse playlists from your Spotify library, search, filter (all / owned / collaborative / workspace), sort, sync into the workspace, re-sync, unfollow, remove from workspace.
- **Create Playlist / Edit Playlist** — create and update Spotify playlists (name, description, public/collaborative flags, cover image upload).
- **Playlist Details** — load up to 1,000 tracks, search within the playlist, select rows, add tracks via Spotify search, remove tracks, remove duplicates, drag-to-reorder, save tracks to the library, add to another playlist, export loaded tracks as CSV/JSON, follow/unfollow, link to an artist.
- **Playlist Analytics** — MixSongs-calculated activity: adds/removes over time, top added tracks/artists, remove events, timeline, playlist details. **Never presented as Spotify streams or listeners.**
- **Artist Manager** — discover artists on Spotify, add them to the workspace with real Spotify metadata (with honest "not provided" fallbacks), refresh, remove.
- **Artist Details** — profile, releases from Spotify, linked workspace playlists, refresh, remove, hand-off to Smart Builder.
- **Track Library** — saved tracks with search, sort, pagination, CSV export, bulk add to owned playlists, removal; Spotify search tab to save tracks or push them straight to a playlist.
- **Smart Playlist Builder** — four tabs:
  - **Build** — combine playlists, managed artists, workspace track library and manual Spotify picks; filter by genre keywords, explicit flag, year range, duration, popularity, mood/energy; cap results, sort, limit, dedupe by URI and by similar title+artist; preview and save as a new playlist, append to an existing owned playlist, or export CSV.
  - **Merge** — merge ≥2 playlists (append or interleave) with optional dedupe, preview and save.
  - **Split** — split a playlist by tracks-per-playlist or into N balanced parts, preview and create private playlists.
  - **Templates** — save the Build rules as reusable templates, load, overwrite, delete.
- **Campaign Manager** — create draft/active campaigns tied to a playlist, schedule dates, promotion channels, optional cover upload, edit, activate/pause/complete, delete, share link/QR code, track landing-page visits.
- **Import / Export** — import a playlist from a Spotify link/URI/ID into the workspace; import a track list (CSV/JSON/plain text, max 50 rows) and resolve each row against Spotify search before appending matched tracks to an owned playlist; export playlists, tracks, artists, campaigns and activity as CSV, or a complete JSON workspace backup (format version 1).
- **Activity History** — append-only log of workspace actions (most recent 500 events) with search, category/playlist/date filters, pagination and CSV export. Stops recording when disabled in Settings.
- **Settings** — dark/light/system theme (previewed immediately, saved to the account), default playlist visibility, confirm-destructive-actions toggle, compact track rows, activity logging toggle.
- **User Profile** — display name edit, profile photo via direct image URL (no avatar hosting), read-only email/providers/joined date, workspace snapshot, Spotify summary.

### Design system
- Dark default theme (`#090909` background, `#101010` sidebar, `#171717` card, `#1ED760` primary, `#A1A1AA` secondary text, `#292929` border) with a full light theme via the `.light` class.
- Responsive layout with an off-canvas navigation drawer on mobile.
- Reusable UI primitives (buttons, cards, dialogs, confirm dialogs, toasts, tabs, switches, checkboxes, dropdown menus, skeletons, empty/error states), accessible labels and focus rings.
- Fonts bundled locally (`@fontsource-variable/inter`, `@fontsource-variable/sora`).

---

## Architecture

```
Browser (Vite SPA, React 18, React Router, TanStack Query, Zustand, Recharts, dnd-kit)
   │
   ├── Firebase Auth (email/password, Google) ── ID token on every callable
   ├── Cloud Firestore (user-scoped workspace data, live onSnapshot)
   ├── Firebase Storage (campaign cover images, 2 MB image limit)
   └── Cloud Functions callables (region configurable, default us-central1)
          ├── spotifyExchangeCode   PKCE code → tokens; refresh token stored server-side only
          ├── spotifyDisconnect     deletes stored tokens + connection summary
          ├── spotifyApi            whitelisted Spotify Web API proxy (ownership checks, refresh, retry)
          └── trackCampaignVisit    public visit counter with 15-min per-IP+slug throttle
                 │
                 └── Spotify Accounts API + Spotify Web API (2026 endpoints)
```

### Key architectural decisions
- **Tokens never reach the browser.** PKCE is generated client-side, the authorization code is exchanged in a Cloud Function, and access/refresh tokens live in `spotifyAccounts/{uid}` (Admin SDK only; Firestore rules deny all client access). The client only sees a read-only summary at `users/{uid}/spotifyConnection/current`.
- **All Spotify calls go through `spotifyApi`.** A whitelist of typed operations validates input with Zod, checks playlist ownership before mutating, handles token refresh and rate limits server-side, and never exposes `SPOTIFY_CLIENT_SECRET`.
- **User-scoped data model.** Everything lives under `users/{uid}/...`: `profile` (`users/{uid}`), `settings/preferences`, `artists`, `playlists`, `tracks`, `activity`, `campaigns`, `smartTemplates`. Rules validate exact field sets per document type.
- **Public campaign data is a sanitised mirror.** `publicCampaigns/{slug}` is publicly readable; the owner can update only content fields while visit fields (`visitCount`, `dailyVisits`, `lastVisitAt`) are writable only by the Cloud Function. Drafts are visible only to the owner, and the public page shows a "not live yet" screen for drafts.
- **Analytics are workspace-derived.** There are no fake statistics. Charts are built from real workspace data and MixSongs activity events, and are explicitly labelled **"MixSongs-calculated"**. Spotify-provided metadata (e.g. playlist track totals/followers from Spotify) is labelled **"Spotify-provided"**. Campaign visits are labelled **"landing-page views"** and are never described as streams.
- **Preferences are real.** Every Settings toggle is wired: theme, default public/collaborative on Create Playlist, confirm-destructive dialogs, compact track rows, and activity logging.

For endpoint-level detail see [`docs/API_NOTES.md`](docs/API_NOTES.md). For a step-by-step setup walkthrough see [`docs/SETUP.md`](docs/SETUP.md).

---

## Quick start (local development)

### Prerequisites
- **Node.js 22+** (project tested with Node 25; Cloud Functions target Node 22)
- **Java 21+** (required by the Firestore emulator)
- **Firebase CLI**: `npm install -g firebase-tools`
- A Firebase project (you can create a free Spark project; Cloud Functions deployment requires the Blaze plan)
- A Spotify Developer app (see [Spotify Developer app setup](#spotify-developer-app-setup))
- For E2E tests only: `npx playwright install chromium`

### 1. Install dependencies
```bash
npm install
npm --prefix functions install
```

### 2. Configure environment
```bash
cp .env.example .env.local          # frontend (Vite) — values prefixed VITE_ are public
cp functions/.env.example functions/.env   # Cloud Functions — local/emulator only
```
Fill in `.env.local` with your Firebase Web App config and `VITE_SPOTIFY_CLIENT_ID`. Fill in `functions/.env` with `SPOTIFY_CLIENT_ID` and (recommended) `SPOTIFY_CLIENT_SECRET`. Neither file is committed (see `.gitignore`).

Add the emulator block to `.env.local` for local development:
```env
VITE_USE_FIREBASE_EMULATORS=true
VITE_EMULATOR_HOST=127.0.0.1
VITE_SPOTIFY_REDIRECT_URI=http://127.0.0.1:5173/auth/spotify/callback
```

### 3. Start emulators + the app
```bash
npm run emulators     # Auth :9099, Firestore :8080, Functions :5001, Storage :9199, UI :4000
npm run dev           # Vite at http://127.0.0.1:5173
```
The emulators run against the isolated demo project **`demo-mixsongs`** — your real Firebase project is never touched. Open the Emulator UI at `http://127.0.0.1:4000` to inspect Auth/Firestore/Storage data.

> To test the Spotify OAuth browser flow end-to-end without real Spotify credentials, use the automated browser suite (`npm run test:e2e`), which wires the app to an in-memory mock Spotify server that implements `/authorize`, `/api/token` and the Web API endpoints MixSongs uses.

---

## Firebase setup

Full step-by-step instructions (including screenshots-style checks and troubleshooting) are in [`docs/SETUP.md`](docs/SETUP.md). Summary:

1. **Create a Firebase project** (Blaze plan needed for Cloud Functions deployment) and register a **Web App**. Copy the config values into `.env.local` (`VITE_FIREBASE_*`).
2. **Authentication** → Sign-in method: enable **Email/Password** and **Google**. Add your Hosting domains (and `127.0.0.1` if you test against the real project locally) under Authentication → Settings → Authorized domains.
3. **Firestore** → create the database in production mode. Rules and indexes are in this repo:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes --project <your-project-id>
   ```
   `firestore.rules` denies client access to `spotifyAccounts/**`; all workspace data is scoped to `users/{uid}/**`; `publicCampaigns/{slug}` is publicly readable with visit fields writable only by Cloud Functions.
4. **Storage** → enable Storage. Deploy rules (`storage.rules`, owner-only 2 MB image uploads under `users/{uid}/campaigns/...`, public read). Apply CORS for browser uploads/downloads from your origins:
   ```bash
   gsutil cors set storage.cors.json gs://<your-project-id>.appspot.com
   ```
   Edit `storage.cors.json` to list only your production/staging origins.
5. **Cloud Functions** → set runtime config. For local emulators copy `functions/.env.example` to `functions/.env`. For production, prefer Secret Manager:
   ```bash
   firebase functions:secrets:set SPOTIFY_CLIENT_SECRET
   ```
   (and set `SPOTIFY_CLIENT_ID`, optional `SPOTIFY_REDIRECT_URI`, optional `ALLOWED_ORIGINS`, `FUNCTIONS_REGION`). See [`docs/SETUP.md`](docs/SETUP.md#cloud-functions-configuration) for the exact options — if you use Secret Manager, bind the secret to the functions in `functions/src/index.ts` or set it via the functions `.env` file in your deploy pipeline.
6. **Functions region**: default `us-central1`. If you change it, set both `FUNCTIONS_REGION` (functions) and `VITE_FUNCTIONS_REGION` (frontend) to the same value and rebuild.
7. **`.firebaserc`** points the `default` alias at `mixsongsuk`. Change it (or pass `--project <id>`) if you deploy to a different project:
   ```json
   { "projects": { "default": "<your-project-id>" } }
   ```

---

## Spotify Developer app setup

1. Create an app at the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Copy the **Client ID** into `.env.local` (`VITE_SPOTIFY_CLIENT_ID`) and `functions/.env` (`SPOTIFY_CLIENT_ID`). Store the **Client Secret** only in `functions/.env` locally or Secret Manager in production (`SPOTIFY_CLIENT_SECRET`). Never put it in `VITE_*` variables or commit it.
3. Add **Redirect URIs** (must match exactly, including scheme/host/port/trailing slash):
   - Local: `http://127.0.0.1:5173/auth/spotify/callback` (and `http://localhost:5173/auth/spotify/callback` if you use `localhost`)
   - Production: `https://<your-domain>/auth/spotify/callback`
   Set `VITE_SPOTIFY_REDIRECT_URI` accordingly (it defaults to `<current origin>/auth/spotify/callback`). If you pin `SPOTIFY_REDIRECT_URI` in functions config, it must equal the value used by the frontend.
4. **Scopes requested**: `user-read-private`, `user-read-email`, `playlist-read-private`, `playlist-read-collaborative`, `playlist-modify-public`, `playlist-modify-private`, `ugc-image-upload`.
5. **Development mode**: new Spotify apps start in Development mode. Only accounts added under *User Management* (up to 25 users) can authorize the app. To let arbitrary users connect, apply for Extended Quota Mode / production access in the Spotify Developer Dashboard. New apps are also subject to Spotify's **Personal** access-tier restrictions (see below).
6. **Authorized redirect URIs and HTTPS**: Spotify requires HTTPS for redirect URIs except for explicit loopback addresses (`http://127.0.0.1:...` / `http://localhost:...`).

### Spotify API notes relevant to development
- MixSongs uses Spotify's current playlist-items endpoints (`/playlists/{id}/items`) and the library endpoints (`PUT/DELETE /me/library?uris=`, `GET /me/library/contains`) for follow/unfollow.
- **Spotify has no "delete playlist" endpoint** for third-party apps. MixSongs offers "Unfollow" (removes the playlist from your Spotify library) with clear wording, and "Remove from workspace" (local only).
- **Not available on the Personal tier:** `/artists/{id}/top-tracks` and `/recommendations`. MixSongs does **not** call them; the Smart Builder uses artist track *search* (10 results per artist) instead, and says so in the UI.
- Newer Spotify apps may omit follower counts, popularity and genres from artist payloads. MixSongs displays "not provided by Spotify" rather than inventing numbers.

See [`docs/API_NOTES.md`](docs/API_NOTES.md) for the full endpoint, retry and error-handling matrix.

---

## Deployment

```bash
# 1. Set production env: .env.local / .env.production with VITE_* values (remove emulator flags)
# 2. Set functions config: functions/.env or Secret Manager (SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, ...)
# 3. Point .firebaserc at your project (or pass --project)
# 4. Apply Storage CORS (once per bucket, or after changing origins)
gsutil cors set storage.cors.json gs://<your-project-id>.appspot.com
# 5. Build and deploy hosting + functions + rules + indexes
npm run deploy
```

`npm run deploy` runs `vite build` (with `tsc --noEmit`), compiles Cloud Functions (`functions/lib`), and deploys Hosting (`dist`), Functions, Firestore rules/indexes and Storage rules. If you deploy functions with Secret Manager, ensure the functions runtime can access the secret as described in [`docs/SETUP.md`](docs/SETUP.md#cloud-functions-configuration).

**Firebase App Hosting (GitHub push-to-deploy):** `apphosting.yaml` and `server.mjs` are configured to build the Vite app (`npm run build`) and serve `dist/` on Cloud Run (`node server.mjs`, listening on `$PORT`). A push to the backend's live branch triggers a rollout once the App Hosting backend is connected to this GitHub repository (root directory `/`, live branch `main`). Set the frontend `VITE_*` variables in App Hosting → backend → **Settings → Environment** so they are available at build time. `npm run deploy` still targets Firebase Hosting, not App Hosting.

### Production checklist
- [ ] Rotate every credential that was present in the old repository history (see [Security model & secret rotation](#security-model--secret-rotation)).
- [ ] `.env*`, service-account JSONs and `functions/.env` are absent from git (`git status`, `git log --all -- .env*`).
- [ ] Firebase Auth authorized domains contain only your production host(s) + localhost for dev.
- [ ] `storage.cors.json` lists only your origins; Storage rules deployed.
- [ ] `ALLOWED_ORIGINS` set on functions (comma-separated) to restrict callable CORS.
- [ ] Spotify dashboard redirect URIs contain only your production + local URIs.
- [ ] Firestore indexes deployed (`firebase deploy --only firestore:indexes`).
- [ ] Verify the Spotify connection flow on the deployed HTTPS origin with an allowlisted Spotify account.
- [ ] Optionally configure Firebase App Check and enforce it on callables (`onCall` options support `enforceAppCheck`); not enabled by default because it requires registering your web app with a reCAPTCHA provider.

---

## Testing

All suites run locally against `demo-mixsongs` emulators and never touch your real Firebase project.

| Command | What it covers | Requirements |
| --- | --- | --- |
| `npm test` | 70 unit tests (Vitest): PKCE, importers, CSV/export builders, normalization, Smart rules, analytics helpers, utils | Node only |
| `npm run test:integration` | 270 checks: Firestore & Storage rules, callables (`spotifyExchangeCode`, `spotifyDisconnect`, `spotifyApi`, `trackCampaignVisit`), mock Spotify failure injection (429 quota, plain 429 retries, 401 refresh/reauth, 5xx retry, `invalid_client`), cover upload, exports | Firebase CLI, Java |
| `npm run test:e2e` | Playwright browser suite on Chromium: auth/public pages, dashboard/Spotify connect & disconnect, playlists CRUD, add/remove tracks, settings/theme/profile, activity logging, artists, track library, Smart Builder, campaigns + public landing visits, import/export, responsive drawer, route smoke | Firebase CLI, Java, `npx playwright install chromium` |
| `npm run test:all` | Unit + integration | as above |

Run a subset of E2E:
```bash
npm run test:e2e -- auth.spec.ts
npm run test:e2e -- workspace.spec.ts -g "sync, search"
```
`scripts/test-e2e.mjs` builds functions, builds the frontend with emulator + mock Spotify env baked in, starts the mock Spotify server via Playwright global setup, serves the built app with `vite preview`, and wraps Playwright in `firebase emulators:exec`.

Mock Spotify (`tests/mocks/spotify-server.mjs`) implements `/authorize` (validates PKCE challenge and redirects back with a code), `/api/token`, playlists/items, library follow/unfollow/contains, search, artists/albums/tracks, and failure injection. The integration suite also verifies expired/revoked token handling, rate-limit retries, ownership checks, public campaign visits and throttling.

---

## Security model & secret rotation

- **Never commit secrets.** `.gitignore` excludes `.env*` (except `.env.example`), `functions/.env*`, service-account JSON, etc. Vite only exposes variables prefixed `VITE_`, so only public identifiers belong there.
- **Previous repository history contains leaked credentials.** The earlier Firebase Studio / Next.js starter in this repository had committed `.env` files, a Firebase service-account key and an AI API key. Those files have been **deleted from the working tree**, but they remain in git history. You must:
  1. **Rotate/revoke** the Spotify Client Secret, the Firebase service-account private key, any AI/Gemini API key and any other credential from that starter.
  2. Consider purging history before pushing this repository anywhere public (e.g. `git filter-repo --invert-paths --path .env --path .env.local --path .env.production ...` on a fresh clone, or start a new repository from the current tree). History was intentionally **not** rewritten automatically here.
- **Server-side token custody.** Refresh tokens are stored in `spotifyAccounts/{uid}` and are inaccessible to clients under `firestore.rules`. The frontend holds only the access-token-free connection summary.
- **PKCE + state.** The OAuth flow uses S256 PKCE, a random `state` nonce stored in `sessionStorage`, and validates the returned state before exchanging the code.
- **Callable validation.** Every callable requires Firebase Auth (except `trackCampaignVisit`), validates inputs with Zod, and enforces resource ownership before calling Spotify.
- **Campaign writes.** Rules allow owners to update campaign content fields but never `visitCount`, `dailyVisits` or `lastVisitAt`; the public mirror strips private fields.

---

## Honest limitations & known constraints

- **Live Spotify OAuth was not tested in this environment.** Automated tests use the mock Spotify server. First-time live setup may require checking redirect URIs, Development-mode user allowlisting and Personal-tier field availability.
- **Personal-tier Spotify apps** may not receive artist `followers`/`popularity`/`genres` and cannot use top-tracks/recommendations. MixSongs shows fallbacks and uses search-based artist sources instead — it never invents data.
- **No Spotify playlist deletion.** Use Unfollow (removes from your library) or Remove from workspace (local only); the UI says so explicitly.
- **Campaign visits are landing-page views**, counted once per IP+slug every 15 minutes while the campaign is active and today (UTC) is within `startDate..endDate`. They are not Spotify streams, listeners or unique users. The throttle is in-memory per function instance and best-effort.
- **Analytics are limited to MixSongs workspace data.** Spotify does not expose stream counts, saves or listener demographics through the Web API to this app, and none are fabricated. Charts cover the last 500 activity events / configurable day windows.
- **Profile photos are URL-only.** MixSongs does not host avatars; users paste an image URL. Campaign cover uploads are stored in Firebase Storage (2 MB, PNG/JPEG/WebP).
- **Drafts are preview-only.** Visiting a draft campaign shows a "not live yet" page with no playlist link and no visit counting.
- **Google sign-in** requires enabling the Google provider in Firebase Auth and adding your domains to authorized domains. It is implemented with `signInWithPopup`.
- **Functions rate limit / visit throttle** use in-memory state per instance; horizontally scaled instances each keep their own throttle window. Visit counting itself is transactional in Firestore.
- **Email verification / account deletion / team collaboration** are not part of this scope.
- **Large playlists:** playlist operations load up to 1,000 tracks (500 for split, 300 per playlist for merge) to respect Spotify rate limits; the UI displays these limits and truncation warnings.
- **Import matching** requires a plausible Spotify search match (minimum score). Rows without a match are skipped and shown as "No match".
- **Deployment not performed.** Nothing has been deployed to `mixsongsuk` or any other project.

---

## Project structure

```
.
├── src/                       React SPA
│   ├── components/            UI primitives, layout (Sidebar/Topbar/AppShell), tracks, campaigns, common
│   ├── pages/                 Route pages (landing, auth, dashboard, playlists, artists, tracks, smart, analytics, campaigns, import/export, activity, settings, profile, public campaign, 404)
│   ├── routes/                Router + ProtectedRoute
│   ├── hooks/                 useAuth, WorkspaceProvider
│   ├── services/              Firestore services (users, playlists, tracks, artists, campaigns, templates, activity, exports, storage, spotifyOps)
│   ├── spotify/               PKCE helpers, callable wrapper, normalizers, types
│   ├── store/                 Zustand stores (auth, workspace, ui)
│   ├── lib/                   pure helpers: smart rules, analytics, importers, csv, exports, utils
│   └── firebase/              Firebase app init + emulator wiring
├── functions/                 Cloud Functions (TypeScript)
│   └── src/                   auth/exchange, spotify client/operations, campaigns/visits, utils, index
├── tests/
│   ├── unit/                  Vitest suites
│   ├── integration/run.mjs    Emulator + rules + callable integration suite
│   ├── e2e/                   Playwright specs + fixtures + mock Spotify global setup
│   └── mocks/spotify-server.mjs  In-memory mock Spotify Accounts + Web API server
├── scripts/                   test-integration.mjs, test-e2e.mjs
├── docs/                      SETUP.md, API_NOTES.md
├── firestore.rules            Firestore security rules
├── firestore.indexes.json     Composite/single-field index definitions
├── storage.rules              Storage security rules
├── storage.cors.json          Storage CORS config (edit origins before use)
├── firebase.json              Hosting, Functions, Firestore, Storage, emulator config
├── apphosting.yaml            App Hosting build/run config (Vite build + static server)
├── server.mjs                 Serves dist/ on $PORT for App Hosting / Cloud Run
├── .firebaserc                Project alias (defaults to mixsongsuk)
├── .env.example               Frontend env template
├── functions/.env.example     Functions env template
├── playwright.config.ts       Playwright config
└── vite.config.ts / tailwind.config.ts / tsconfig.json
```

---

## Migration notes

This repository originally contained a Firebase Studio **Next.js 15** starter (with Genkit AI and a different `src/app/...` layout) that also had committed secrets and used deprecated/unsupported Spotify endpoints (`/artists/{id}/top-tracks`, `/recommendations`). That app was replaced in the working tree by the current Vite SPA + Firebase architecture:

- Removed: Next.js app directory, Next configs, Firebase Studio `.idx` config, old Next.js `apphosting.yaml`, old Spotify route handlers, Genkit AI flows, old `docs/blueprint.md`, old images.
- Re-added: `apphosting.yaml` + `server.mjs` so Firebase App Hosting can build the Vite SPA and serve `dist/` on Cloud Run for GitHub push-to-deploy. Genkit flows and old secrets were not migrated.
- History: old files and secrets remain in git history (see [Security model & secret rotation](#security-model--secret-rotation)). No commits were made during this migration; review the working tree and create a clean initial commit as appropriate.

---

## Further documentation

- [`docs/SETUP.md`](docs/SETUP.md) — detailed Firebase, Spotify, emulator, deployment and troubleshooting guide.
- [`docs/API_NOTES.md`](docs/API_NOTES.md) — Cloud Functions contract, Spotify endpoint matrix, error/retry behaviour, Firestore/Storage model and rules, activity actions, limitations.
