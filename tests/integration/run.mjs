/**
 * Emulator-backed integration tests for MixSongs.
 *
 * Runs against the Firebase Emulator Suite (Auth, Firestore, Functions,
 * Storage) and a local mock Spotify server. Started by
 * `scripts/test-integration.mjs` via `firebase emulators:exec`.
 *
 * Covers:
 *  - Firestore security rules (per-user isolation, validation, append-only
 *    activity, publicCampaigns visit-field protection, denied spotifyAccounts)
 *  - Storage rules (campaign cover uploads)
 *  - Cloud Functions: PKCE token exchange, token custody, Spotify API proxy
 *    ownership checks, rate-limit/quota/401/5xx handling, token rotation,
 *    reauth, disconnect, campaign visit counting/throttling/date window
 */
import { initializeApp, deleteApp } from 'firebase/app';
import {
  connectAuthEmulator,
  createUserWithEmailAndPassword,
  getAuth,
  signOut,
} from 'firebase/auth';
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getFirestore,
  setDoc,
  updateDoc,
  addDoc,
  collection,
  deleteDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import {
  connectStorageEmulator,
  deleteObject,
  getDownloadURL,
  getStorage,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';
import { startMockSpotify, DEFAULT_AUTH_CODE, TEST_CODE_VERIFIER } from '../mocks/spotify-server.mjs';

const PROJECT_ID = 'demo-mixsongs';
const HOST = '127.0.0.1';
const REGION = 'us-central1';
const MOCK_PORT = Number(process.env.MOCK_SPOTIFY_PORT || 8791);
const REDIRECT_URI = 'http://127.0.0.1:5173/auth/spotify/callback';

const firebaseConfig = {
  apiKey: 'demo-api-key',
  authDomain: `${PROJECT_ID}.firebaseapp.com`,
  projectId: PROJECT_ID,
  storageBucket: `${PROJECT_ID}.appspot.com`,
  messagingSenderId: '123456789',
  appId: '1:123456789:web:abcdef',
};

let passed = 0;
const failures = [];
const results = [];

function record(ok, label, detail = '') {
  if (ok) {
    passed += 1;
    results.push(`  ✓ ${label}`);
  } else {
    failures.push(`${label}${detail ? ` — ${detail}` : ''}`);
    results.push(`  ✗ ${label}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(name) {
  results.push(`\n${name}`);
}

async function expectAllowed(promise, label) {
  try {
    const value = await promise;
    record(true, label);
    return value;
  } catch (error) {
    record(false, label, `expected success but got ${error?.code ?? ''} ${error?.message ?? error}`);
    return undefined;
  }
}

async function expectDenied(promise, label) {
  try {
    await promise;
    record(false, label, 'expected permission-denied but succeeded');
  } catch (error) {
    const code = String(error?.code ?? '');
    const ok = code.includes('permission-denied') || code.includes('unauthenticated');
    record(ok, label, ok ? '' : `unexpected error ${code} ${error?.message ?? error}`);
  }
}

function describeCallError(error) {
  return `${error?.code ?? 'no-code'} details=${JSON.stringify(error?.details ?? null)} msg=${error?.message ?? error}`;
}

async function expectCallAllowed(promise, label) {
  try {
    const result = await promise;
    record(true, label);
    return result?.data;
  } catch (error) {
    record(false, label, `expected success but got ${describeCallError(error)}`);
    return undefined;
  }
}

async function expectCallError(promise, label, expectations = {}) {
  try {
    await promise;
    record(false, label, 'expected callable error but succeeded');
    return null;
  } catch (error) {
    const code = String(error?.code ?? '');
    const details = error?.details ?? {};
    const checks = [];
    if (expectations.httpsCode) checks.push(code === `functions/${expectations.httpsCode}` || code === expectations.httpsCode);
    if (expectations.appCode) checks.push(details.code === expectations.appCode);
    if (expectations.message) checks.push(expectations.message.test(String(error?.message ?? '')));
    const ok = checks.length > 0 && checks.every(Boolean);
    record(ok, label, ok ? '' : describeCallError(error));
    return error;
  }
}

function makeClient({ authenticate = true } = {}) {
  const app = initializeApp(firebaseConfig, `client-${Math.random().toString(36).slice(2)}`);
  const auth = getAuth(app);
  const db = getFirestore(app);
  const functions = getFunctions(app, REGION);
  const storage = getStorage(app);
  connectAuthEmulator(auth, `http://${HOST}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, HOST, 8080);
  connectFunctionsEmulator(functions, HOST, 5001);
  connectStorageEmulator(storage, HOST, 9199);
  return { app, auth, db, functions, storage, authenticate };
}

async function signUp(client, email, password = 'password123') {
  const credential = await createUserWithEmailAndPassword(client.auth, email, password);
  return credential.user;
}

async function adminGet(path) {
  const url = `http://${HOST}:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents/${path}`;
  const response = await fetch(url, { headers: { Authorization: 'Bearer owner' } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Admin GET ${path} failed with ${response.status}`);
  return response.json();
}

function adminValue(field) {
  if (!field) return undefined;
  if ('stringValue' in field) return field.stringValue;
  if ('booleanValue' in field) return field.booleanValue;
  if ('integerValue' in field) return Number(field.integerValue);
  if ('doubleValue' in field) return field.doubleValue;
  if ('nullValue' in field) return null;
  if ('timestampValue' in field) return field.timestampValue;
  if ('mapValue' in field) return Object.fromEntries(Object.entries(field.mapValue.fields ?? {}).map(([k, v]) => [k, adminValue(v)]));
  if ('arrayValue' in field) return (field.arrayValue.values ?? []).map(adminValue);
  return field;
}

function adminFields(docJson) {
  if (!docJson) return null;
  return Object.fromEntries(Object.entries(docJson.fields ?? {}).map(([key, value]) => [key, adminValue(value)]));
}

async function adminGetFields(path) {
  return adminFields(await adminGet(path));
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function makeDateKey(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

async function main() {
  const mock = await startMockSpotify({
    port: MOCK_PORT,
    clientId: process.env.SPOTIFY_CLIENT_ID || 'test-client-id',
    clientSecret: process.env.SPOTIFY_CLIENT_SECRET || 'test-client-secret',
  });
  console.log(`[integration] mock Spotify listening on ${mock.url}`);

  const clientA = makeClient();
  const clientB = makeClient();
  const anon = makeClient();
  const guest = makeClient();

  try {
    // ── Auth & profile ─────────────────────────────────────
    section('Auth + user profile rules');
    const userA = await expectAllowed(signUp(clientA, 'alice@example.com'), 'Auth emulator: create user A');
    const userB = await expectAllowed(signUp(clientB, 'bob@example.com'), 'Auth emulator: create user B');
    const userC = await expectAllowed(signUp(anon, 'carol@example.com'), 'Auth emulator: create user C');
    const uidA = userA.uid;
    const uidB = userB.uid;
    const uidC = userC.uid;
    record(uidA !== uidB, 'Auth: distinct user IDs');

    const now = Timestamp.now();
    const profileA = {
      uid: uidA,
      name: 'Alice',
      email: 'alice@example.com',
      photoURL: null,
      createdAt: now,
      updatedAt: now,
      spotifyConnected: false,
      onboarded: false,
    };
    await expectAllowed(setDoc(doc(clientA.db, 'users', uidA), profileA), 'Profile: create own valid profile');
    await expectAllowed(setDoc(doc(clientB.db, 'users', uidB), { ...profileA, uid: uidB, name: 'Bob', email: 'bob@example.com' }), 'Profile: create user B profile');

    // Invalid creates (use a fresh doc id that doesn't exist yet).
    await expectDenied(
      setDoc(doc(clientA.db, 'users', 'ghost-1'), { ...profileA, uid: 'ghost-1', email: '' }),
      'Profile: reject empty email',
    );
    await expectDenied(
      setDoc(doc(clientA.db, 'users', 'ghost-2'), { ...profileA, uid: 'ghost-2', role: 'admin' }),
      'Profile: reject extra fields',
    );
    await expectDenied(
      setDoc(doc(clientA.db, 'users', 'ghost-3'), { ...profileA, uid: 'ghost-3' }),
      'Profile: cannot create a profile for another uid',
    );

    await expectAllowed(updateDoc(doc(clientA.db, 'users', uidA), { name: 'Alice Updated', updatedAt: Timestamp.now() }), 'Profile: update allowed fields');
    await expectDenied(updateDoc(doc(clientA.db, 'users', uidA), { email: 'evil@example.com', updatedAt: Timestamp.now() }), 'Profile: reject email change');
    await expectDenied(updateDoc(doc(clientA.db, 'users', uidA), { uid: 'other', updatedAt: Timestamp.now() }), 'Profile: reject uid change');
    await expectDenied(updateDoc(doc(clientA.db, 'users', uidA), { name: '', updatedAt: Timestamp.now() }), 'Profile: reject empty name');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidC), { ...profileA, uid: uidC, email: 'carol@example.com' }), 'Profile: cannot create another user profile');
    await expectDenied(getDoc(doc(clientB.db, 'users', uidA)), 'Profile: user B cannot read user A profile');
    await expectDenied(getDoc(doc(anon.db, 'users', uidA)), 'Profile: unauthenticated cannot read profile');
    await expectDenied(deleteDoc(doc(clientA.db, 'users', uidA)), 'Profile: delete denied');
    const profileRead = await adminGetFields(`users/${uidA}`);
    record(profileRead?.name === 'Alice Updated', 'Profile: admin view reflects update');

    // ── Preferences ────────────────────────────────────────
    section('Preferences rules');
    const prefs = {
      theme: 'dark',
      defaultPublic: true,
      defaultCollaborative: false,
      confirmDestructive: true,
      compactRows: false,
      activityLogging: true,
      updatedAt: now,
    };
    const prefsRefA = doc(clientA.db, 'users', uidA, 'settings', 'preferences');
    await expectAllowed(setDoc(prefsRefA, prefs), 'Preferences: create full valid document');
    await expectAllowed(setDoc(prefsRefA, { ...prefs, theme: 'light', compactRows: true, updatedAt: Timestamp.now() }), 'Preferences: replace full document');
    await expectDenied(setDoc(prefsRefA, { theme: 'light', updatedAt: Timestamp.now() }), 'Preferences: reject partial document');
    await expectDenied(setDoc(prefsRefA, { ...prefs, theme: 'neon', updatedAt: Timestamp.now() }), 'Preferences: reject invalid theme');
    await expectDenied(setDoc(prefsRefA, { ...prefs, extra: true, updatedAt: Timestamp.now() }), 'Preferences: reject extra keys');
    await expectDenied(setDoc(doc(clientB.db, 'users', uidA, 'settings', 'preferences'), prefs), 'Preferences: user B cannot write user A');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'settings', 'other'), prefs), 'Preferences: reject other settings doc ids');
    // Leave a known preferences document for later browser/unit references.
    await expectAllowed(setDoc(prefsRefA, prefs), 'Preferences: restore valid document');

    // ── spotifyAccounts (private tokens) ───────────────────
    section('Spotify token collection rules');
    await expectDenied(getDoc(doc(clientA.db, 'spotifyAccounts', uidA)), 'spotifyAccounts: client read denied');
    await expectDenied(setDoc(doc(clientA.db, 'spotifyAccounts', uidA), { accessToken: 'x' }), 'spotifyAccounts: client write denied');
    await expectDenied(getDoc(doc(clientB.db, 'spotifyAccounts', uidB)), 'spotifyAccounts: owner client read denied');

    // ── Artists ────────────────────────────────────────────
    section('Artists rules');
    const artist = {
      spotifyArtistId: 'artist-1',
      name: 'Daft Punk',
      image: null,
      genres: ['electronic'],
      followers: 1000,
      popularity: 80,
      externalUrl: 'https://open.spotify.com/artist/artist-1',
      addedAt: now,
      updatedAt: now,
    };
    const artistRefA = doc(clientA.db, 'users', uidA, 'artists', 'artist-1');
    await expectAllowed(setDoc(artistRefA, artist), 'Artists: create valid artist');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'artists', 'artist-2'), artist), 'Artists: reject mismatched doc id');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'artists', 'artist-3'), { ...artist, spotifyArtistId: 'artist-3', extra: 1 }), 'Artists: reject extra fields');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'artists', 'artist-4'), { ...artist, spotifyArtistId: 'artist-4', name: '' }), 'Artists: reject empty name');
    await expectAllowed(updateDoc(artistRefA, { notes: 'Great catalogue', updatedAt: Timestamp.now() }), 'Artists: update notes');
    await expectDenied(updateDoc(artistRefA, { spotifyArtistId: 'other', updatedAt: Timestamp.now() }), 'Artists: reject id change');
    await expectDenied(setDoc(doc(clientB.db, 'users', uidA, 'artists', 'artist-1'), artist), 'Artists: user B cannot write user A');
    await expectDenied(getDoc(doc(clientB.db, 'users', uidA, 'artists', 'artist-1')), 'Artists: user B cannot read user A');
    await expectAllowed(deleteDoc(artistRefA), 'Artists: owner can delete');

    // ── Playlists ──────────────────────────────────────────
    section('Playlists rules');
    const playlist = {
      spotifyPlaylistId: 'pl-1',
      name: 'Road Trip',
      description: 'Windows down',
      coverImage: null,
      ownerId: 'spotify-user-1',
      ownerName: 'Test Listener',
      artistId: null,
      public: true,
      collaborative: false,
      trackCount: 3,
      isOwned: true,
      snapshotId: 'snap-1',
      source: 'spotify',
      createdAt: now,
      updatedAt: now,
      lastSyncedAt: now,
    };
    const playlistRefA = doc(clientA.db, 'users', uidA, 'playlists', 'pl-1');
    await expectAllowed(setDoc(playlistRefA, playlist), 'Playlists: create valid playlist');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'playlists', 'pl-2'), playlist), 'Playlists: reject mismatched doc id');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'playlists', 'pl-3'), { ...playlist, spotifyPlaylistId: 'pl-3', trackCount: -1 }), 'Playlists: reject negative track count');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'playlists', 'pl-4'), { ...playlist, spotifyPlaylistId: 'pl-4', extra: true }), 'Playlists: reject extra fields');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'playlists', 'pl-5'), { spotifyPlaylistId: 'pl-5', name: 'Partial' }), 'Playlists: reject incomplete document');
    await expectAllowed(updateDoc(playlistRefA, { trackCount: 5, updatedAt: Timestamp.now() }), 'Playlists: update track count');
    await expectDenied(setDoc(doc(clientB.db, 'users', uidA, 'playlists', 'pl-1'), playlist), 'Playlists: user B cannot write user A');
    await expectDenied(getDoc(doc(clientB.db, 'users', uidA, 'playlists', 'pl-9')), 'Playlists: user B cannot read user A');
    // Remove and recreate cleanly for later state.
    await expectAllowed(deleteDoc(playlistRefA), 'Playlists: owner can delete');

    // ── Tracks ─────────────────────────────────────────────
    section('Tracks rules');
    const trackDoc = {
      spotifyTrackId: 'track-1',
      uri: 'spotify:track:track-1',
      name: 'One More Time',
      artistNames: 'Daft Punk',
      artists: [{ id: 'artist-1', name: 'Daft Punk' }],
      album: { id: 'album-1', name: 'Discovery', image: null, releaseDate: '2001-03-12', releaseYear: 2001 },
      durationMs: 320000,
      explicit: false,
      popularity: 85,
      externalUrl: 'https://open.spotify.com/track/track-1',
      addedAt: now,
      source: 'manual',
      playlistIds: ['pl-1'],
    };
    const trackRefA = doc(clientA.db, 'users', uidA, 'tracks', 'track-1');
    await expectAllowed(setDoc(trackRefA, trackDoc), 'Tracks: create valid track');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'tracks', 'track-2'), trackDoc), 'Tracks: reject mismatched doc id');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'tracks', 'track-3'), { ...trackDoc, spotifyTrackId: 'track-3', album: 'not-a-map' }), 'Tracks: reject non-map album');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'tracks', 'track-4'), { ...trackDoc, spotifyTrackId: 'track-4', durationMs: -5 }), 'Tracks: reject negative duration');
    await expectDenied(setDoc(doc(clientB.db, 'users', uidA, 'tracks', 'track-1'), trackDoc), 'Tracks: user B cannot write user A');
    await expectAllowed(deleteDoc(trackRefA), 'Tracks: owner can delete');

    // ── Activity ───────────────────────────────────────────
    section('Activity rules (append-only)');
    const activityPayload = {
      action: 'track.added',
      category: 'track',
      title: 'Added One More Time',
      description: null,
      playlistId: 'pl-1',
      playlistName: 'Road Trip',
      trackId: 'track-1',
      entityId: null,
      entityType: null,
      timestamp: serverTimestamp(),
      metadata: { tracks: [{ id: 'track-1', name: 'One More Time', artist: 'Daft Punk' }] },
    };
    let activityRef;
    try {
      activityRef = await addDoc(collection(clientA.db, 'users', uidA, 'activity'), activityPayload);
      record(true, 'Activity: append valid entry');
    } catch (error) {
      record(false, 'Activity: append valid entry', `${error?.code} ${error?.message}`);
    }
    if (activityRef) {
      await expectDenied(updateDoc(activityRef, { title: 'Tampered' }), 'Activity: update denied');
      await expectDenied(deleteDoc(activityRef), 'Activity: delete denied');
    }
    await expectDenied(
      addDoc(collection(clientA.db, 'users', uidA, 'activity'), { ...activityPayload, category: 'bogus', timestamp: Timestamp.now() }),
      'Activity: reject invalid category',
    );
    await expectDenied(
      addDoc(collection(clientA.db, 'users', uidA, 'activity'), { ...activityPayload, action: '', timestamp: Timestamp.now() }),
      'Activity: reject empty action',
    );
    await expectDenied(getDoc(doc(clientB.db, 'users', uidA, 'activity', 'anything')), 'Activity: user B cannot read user A');
    await expectAllowed(getDoc(doc(clientA.db, 'users', uidA, 'activity', 'nonexistent')), 'Activity: owner read allowed (missing doc)');

    // ── Smart templates ────────────────────────────────────
    section('Smart templates rules');
    const templatePayload = {
      name: 'Recent picks',
      description: 'Last month',
      rules: { dedupeByUri: true, limit: 25 },
      createdAt: now,
      updatedAt: now,
    };
    const templateRef = doc(clientA.db, 'users', uidA, 'smartTemplates', 'tpl-1');
    await expectAllowed(setDoc(templateRef, templatePayload), 'Templates: create valid template');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'smartTemplates', 'tpl-2'), { ...templatePayload, rules: 'nope' }), 'Templates: reject non-map rules');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'smartTemplates', 'tpl-3'), { ...templatePayload, extra: 1 }), 'Templates: reject extra keys');
    await expectAllowed(updateDoc(templateRef, { name: 'Updated', updatedAt: Timestamp.now() }), 'Templates: update');
    await expectDenied(setDoc(doc(clientB.db, 'users', uidA, 'smartTemplates', 'tpl-1'), templatePayload), 'Templates: user B cannot write user A');
    await expectAllowed(deleteDoc(templateRef), 'Templates: delete');

    // ── Campaigns ──────────────────────────────────────────
    section('Campaigns rules');
    const startToday = makeDateKey(-1);
    const endToday = makeDateKey(1);
    const campaign = {
      title: 'Launch',
      description: 'New single out now',
      playlistId: 'pl-1',
      playlistName: 'Road Trip',
      playlistImage: null,
      playlistUrl: null,
      coverImageUrl: null,
      status: 'active',
      startDate: startToday,
      endDate: endToday,
      slug: 'launch-test-campaign',
      visitCount: 0,
      createdAt: now,
      updatedAt: now,
      ownerId: uidA,
      ownerName: 'Alice',
      channels: ['Instagram'],
      goal: '',
    };
    const campaignRef = doc(clientA.db, 'users', uidA, 'campaigns', 'camp-1');
    await expectAllowed(setDoc(campaignRef, campaign), 'Campaigns: create valid campaign');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'campaigns', 'camp-2'), { ...campaign, startDate: endToday, endDate: startToday }), 'Campaigns: reject end before start');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'campaigns', 'camp-3'), { ...campaign, ownerId: uidB }), 'Campaigns: reject mismatched ownerId');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'campaigns', 'camp-4'), { ...campaign, extra: true }), 'Campaigns: reject extra fields');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'campaigns', 'camp-5'), { ...campaign, status: 'live' }), 'Campaigns: reject invalid status');
    await expectAllowed(updateDoc(campaignRef, { status: 'paused', updatedAt: Timestamp.now() }), 'Campaigns: owner update status');
    await expectDenied(updateDoc(campaignRef, { status: 'live', updatedAt: Timestamp.now() }), 'Campaigns: reject invalid status update');
    await expectDenied(updateDoc(campaignRef, { title: '', updatedAt: Timestamp.now() }), 'Campaigns: reject empty title update');
    await expectDenied(setDoc(doc(clientB.db, 'users', uidB, 'campaigns', 'camp-1'), campaign), 'Campaigns: user B cannot write user A');
    await expectAllowed(deleteDoc(campaignRef), 'Campaigns: owner delete');

    // ── publicCampaigns ────────────────────────────────────
    section('publicCampaigns rules');
    const makePublicDoc = (slug, overrides = {}) => ({
      ownerId: uidA,
      ownerName: 'Alice',
      slug,
      title: 'Launch',
      description: 'New single out now',
      playlistId: 'pl-1',
      playlistName: 'Road Trip',
      playlistImage: null,
      playlistUrl: null,
      coverImageUrl: null,
      status: 'active',
      startDate: startToday,
      endDate: endToday,
      visitCount: 0,
      dailyVisits: {},
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
    const pubRef = doc(clientA.db, 'publicCampaigns', 'launch-test-campaign');
    await expectAllowed(setDoc(pubRef, makePublicDoc('launch-test-campaign')), 'publicCampaigns: owner create valid doc');
    await expectDenied(setDoc(doc(clientA.db, 'publicCampaigns', 'bad-visits-1'), makePublicDoc('bad-visits-1', { visitCount: 1 })), 'publicCampaigns: reject create with visitCount > 0');
    await expectDenied(setDoc(doc(clientA.db, 'publicCampaigns', 'bad-visits-2'), makePublicDoc('bad-visits-2', { dailyVisits: { '2026-01-01': 2 } })), 'publicCampaigns: reject create with dailyVisits');
    await expectDenied(setDoc(doc(clientB.db, 'publicCampaigns', 'bad-owner-1'), makePublicDoc('bad-owner-1', { ownerId: uidA })), 'publicCampaigns: reject create with another ownerId');
    await expectDenied(setDoc(doc(clientA.db, 'publicCampaigns', 'bad-slug-1'), makePublicDoc('different-slug')), 'publicCampaigns: reject slug mismatch');

    // Public read (unauthenticated client) must work.
    try {
      const snap = await getDoc(doc(guest.db, 'publicCampaigns', 'launch-test-campaign'));
      record(snap.exists() && snap.data().visitCount === 0, 'publicCampaigns: unauthenticated read allowed');
    } catch (error) {
      record(false, 'publicCampaigns: unauthenticated read allowed', `${error?.code} ${error?.message}`);
    }

    await expectAllowed(updateDoc(pubRef, { title: 'Launch (Updated)', updatedAt: Timestamp.now() }), 'publicCampaigns: owner updates content');
    await expectDenied(updateDoc(pubRef, { visitCount: 5, updatedAt: Timestamp.now() }), 'publicCampaigns: client cannot update visitCount');
    await expectDenied(updateDoc(pubRef, { dailyVisits: { '2026-01-01': 5 }, updatedAt: Timestamp.now() }), 'publicCampaigns: client cannot update dailyVisits');
    await expectDenied(updateDoc(pubRef, { lastVisitAt: 123, updatedAt: Timestamp.now() }), 'publicCampaigns: client cannot update lastVisitAt');
    await expectDenied(updateDoc(pubRef, { createdAt: Timestamp.now(), updatedAt: Timestamp.now() }), 'publicCampaigns: client cannot change createdAt');
    await expectDenied(updateDoc(pubRef, { ownerId: uidB, updatedAt: Timestamp.now() }), 'publicCampaigns: client cannot change ownerId');
    await expectDenied(setDoc(doc(clientB.db, 'publicCampaigns', 'launch-test-campaign'), makePublicDoc('launch-test-campaign', { ownerId: uidB, title: 'Hijack' })), 'publicCampaigns: non-owner cannot overwrite');
    await expectDenied(deleteDoc(doc(clientB.db, 'publicCampaigns', 'launch-test-campaign')), 'publicCampaigns: non-owner cannot delete');

    // ── Cloud Functions: unauthenticated + Spotify OAuth ────
    section('Cloud Functions: callable auth + Spotify exchange');
    const callApi = async (client, action, params) => {
      const response = await httpsCallable(client.functions, 'spotifyApi')({ action, params });
      // Callable returns { ok: true, data }; unwrap for assertions and mirror the
      // { data } envelope of the httpsCallable result expected by expectCallAllowed.
      return { data: response.data?.ok === true ? response.data.data : response.data };
    };
    const callExchange = (client, data) => httpsCallable(client.functions, 'spotifyExchangeCode')(data);
    const callDisconnect = (client) => httpsCallable(client.functions, 'spotifyDisconnect')();
    const callVisit = (client, slug) => httpsCallable(client.functions, 'trackCampaignVisit')({ slug });

    await expectCallError(callApi(guest, 'getMe', {}), 'Functions: spotifyApi requires auth', { httpsCode: 'unauthenticated' });
    await expectCallError(callExchange(guest, { code: 'x', codeVerifier: TEST_CODE_VERIFIER, redirectUri: REDIRECT_URI }), 'Functions: spotifyExchangeCode requires auth', { httpsCode: 'unauthenticated' });
    await expectCallError(callDisconnect(guest), 'Functions: spotifyDisconnect requires auth', { httpsCode: 'unauthenticated' });

    await expectCallError(callApi(clientA, 'getMe', {}), 'Functions: spotifyApi without connection reports reauth', { httpsCode: 'failed-precondition', appCode: 'reauth' });

    await expectCallError(
      callExchange(clientA, { code: 'bad-code', codeVerifier: TEST_CODE_VERIFIER, redirectUri: REDIRECT_URI }),
      'Functions: exchange rejects invalid code',
      { httpsCode: 'invalid-argument', appCode: 'invalid_request' },
    );
    await expectCallError(
      callExchange(clientA, { code: DEFAULT_AUTH_CODE, codeVerifier: 'too-short', redirectUri: REDIRECT_URI }),
      'Functions: exchange validates PKCE verifier',
      { httpsCode: 'invalid-argument' },
    );
    record((await adminGetFields(`spotifyAccounts/${uidA}`)) === null, 'Functions: failed exchange stores no tokens');

    const connection = await expectCallAllowed(
      callExchange(clientA, { code: DEFAULT_AUTH_CODE, codeVerifier: TEST_CODE_VERIFIER, redirectUri: REDIRECT_URI }),
      'Functions: exchange valid PKCE code',
    );
    record(connection?.connection?.connected === true, 'Functions: exchange returns connected summary');
    record(connection?.connection?.spotifyUserId === 'spotify-user-1', 'Functions: exchange stores Spotify profile id');
    record(connection?.connection?.displayName === 'Test Listener', 'Functions: exchange stores display name');
    record(connection?.connection?.product === 'premium', 'Functions: exchange stores product');
    const tokenKeys = new Set(['accessToken', 'refreshToken', 'access_token', 'refresh_token']);
    const collectKeys = (value, keys = []) => {
      if (value && typeof value === 'object') {
        for (const [key, nested] of Object.entries(value)) {
          keys.push(key);
          collectKeys(nested, keys);
        }
      }
      return keys;
    };
    record(!collectKeys(connection).some((key) => tokenKeys.has(key)), 'Functions: exchange response contains no tokens');

    const tokenRequest = [...mock.state.tokenRequests].reverse().find((entry) => entry.grantType === 'authorization_code');
    record(tokenRequest?.code === DEFAULT_AUTH_CODE, 'Functions: token request sent authorization code');
    record(tokenRequest?.codeVerifier === TEST_CODE_VERIFIER, 'Functions: token request sent PKCE verifier');
    record(String(tokenRequest?.authorization ?? '').startsWith('Basic '), 'Functions: token request uses Basic auth when secret configured');

    const storedAccountFields = await adminGetFields(`spotifyAccounts/${uidA}`);
    record(storedAccountFields?.accessToken === 'access-token-1', 'Functions: access token stored server-side (Admin SDK)');
    record(storedAccountFields?.refreshToken === 'refresh-token-1', 'Functions: refresh token stored server-side');
    record(storedAccountFields?.spotifyUserId === 'spotify-user-1', 'Functions: stored account has Spotify user id');

    // Tokens must not leak into the client-readable summary.
    const connectionDocFields = await adminGetFields(`users/${uidA}/spotifyConnection/current`);
    record(connectionDocFields?.connected === true, 'Functions: connection summary marked connected');
    record(
      !Object.keys(connectionDocFields ?? {}).some((key) => ['accessToken', 'refreshToken', 'access_token', 'refresh_token'].includes(key)),
      'Functions: connection summary has no token fields',
    );
    const userAfterConnect = await adminGetFields(`users/${uidA}`);
    record(userAfterConnect?.spotifyConnected === true, 'Functions: user profile spotifyConnected set true');
    const clientConnectionSnap = await getDoc(doc(clientA.db, 'users', uidA, 'spotifyConnection', 'current'));
    record(clientConnectionSnap.exists() && clientConnectionSnap.data().connected === true, 'Rules: owner can read connection summary');
    await expectDenied(getDoc(doc(clientB.db, 'users', uidA, 'spotifyConnection', 'current')), 'Rules: other user cannot read connection summary');
    await expectDenied(setDoc(doc(clientA.db, 'users', uidA, 'spotifyConnection', 'current'), { connected: true }), 'Rules: client cannot write connection summary');

    // ── spotifyApi proxy ───────────────────────────────────
    section('Cloud Functions: Spotify API proxy');
    const me = await expectCallAllowed(callApi(clientA, 'getMe', {}), 'spotifyApi: getMe');
    record(me?.id === 'spotify-user-1', 'spotifyApi: getMe returns Spotify profile');
    const lastApiCall = mock.state.apiRequests.at(-1);
    record(lastApiCall?.auth === 'Bearer access-token-1', 'spotifyApi: server attaches stored access token');

    const mine = await expectCallAllowed(callApi(clientA, 'getMyPlaylists', { limit: 50, offset: 0 }), 'spotifyApi: getMyPlaylists');
    const mineIds = (mine?.items ?? []).map((playlist) => playlist.id);
    record(
      mineIds.includes('pl-own-1') && mineIds.includes('pl-collab-1') && !mineIds.includes('pl-other-1') && !mineIds.includes('pl-followed'),
      'spotifyApi: getMyPlaylists returns owned + collaborative playlists',
    );
    await expectCallError(callApi(clientA, 'getMyPlaylists', { limit: 51 }), 'spotifyApi: rejects limit > 50', { httpsCode: 'invalid-argument' });

    const details = await expectCallAllowed(callApi(clientA, 'getPlaylist', { playlistId: 'pl-own-1' }), 'spotifyApi: getPlaylist');
    record(details?.id === 'pl-own-1' && details?.name === 'My Mix', 'spotifyApi: getPlaylist returns playlist');
    await expectCallError(callApi(clientA, 'getPlaylist', { playlistId: '../me' }), 'spotifyApi: rejects URL-unsafe playlist id', { httpsCode: 'invalid-argument' });

    const page1 = await expectCallAllowed(callApi(clientA, 'getPlaylistItems', { playlistId: 'pl-own-1', limit: 1, offset: 0 }), 'spotifyApi: getPlaylistItems page 1');
    record(page1?.items?.length === 1 && page1?.total === 2 && Boolean(page1?.next), 'spotifyApi: getPlaylistItems returns paging info');
    const page2 = await expectCallAllowed(callApi(clientA, 'getPlaylistItems', { playlistId: 'pl-own-1', limit: 1, offset: 1 }), 'spotifyApi: getPlaylistItems page 2');
    record(page2?.items?.length === 1 && page2?.next === null, 'spotifyApi: getPlaylistItems final page has no next');
    await expectCallError(callApi(clientA, 'getPlaylistItems', { playlistId: 'pl-own-1', limit: 101 }), 'spotifyApi: rejects playlist items limit > 100', { httpsCode: 'invalid-argument' });

    await expectCallError(callApi(clientA, 'deletePlaylist', { playlistId: 'pl-own-1' }), 'spotifyApi: rejects unknown action', { httpsCode: 'invalid-argument' });
    await expectCallError(callApi(clientA, 'getTopTracks', { artistId: 'artist-1' }), 'spotifyApi: no top-tracks action (removed API)', { httpsCode: 'invalid-argument' });
    await expectCallError(callApi(clientA, 'getRecommendations', { seed: 'x' }), 'spotifyApi: no recommendations action (removed API)', { httpsCode: 'invalid-argument' });

    const created = await expectCallAllowed(callApi(clientA, 'createPlaylist', { name: 'New Mix', description: 'Created in test', public: true }), 'spotifyApi: createPlaylist');
    record(created?.id === 'new-pl-1', 'spotifyApi: createPlaylist returns new playlist id');
    record(mock.state.playlists.get('new-pl-1')?.name === 'New Mix', 'spotifyApi: createPlaylist forwarded to Spotify');
    await expectCallError(
      callApi(clientA, 'createPlaylist', { name: 'Bad', public: true, collaborative: true }),
      'spotifyApi: createPlaylist rejects collaborative + public',
      { httpsCode: 'invalid-argument', appCode: 'invalid_request' },
    );
    await expectCallError(callApi(clientA, 'createPlaylist', { name: '' }), 'spotifyApi: createPlaylist rejects empty name', { httpsCode: 'invalid-argument' });

    await expectCallAllowed(callApi(clientA, 'updatePlaylist', { playlistId: 'pl-own-1', name: 'My Mix Renamed', description: 'Updated' }), 'spotifyApi: updatePlaylist owned');
    record(mock.state.playlists.get('pl-own-1')?.name === 'My Mix Renamed', 'spotifyApi: updatePlaylist forwarded to Spotify');
    await expectCallError(callApi(clientA, 'updatePlaylist', { playlistId: 'pl-other-1', name: 'Hijack' }), 'spotifyApi: updatePlaylist rejects non-owned playlist', { httpsCode: 'permission-denied', appCode: 'forbidden' });
    record(mock.state.playlists.get('pl-other-1')?.name === 'Someone Else', 'spotifyApi: rejected update left Spotify untouched');
    await expectCallError(callApi(clientA, 'updatePlaylist', { playlistId: 'pl-own-1', public: true, collaborative: true }), 'spotifyApi: updatePlaylist rejects collaborative + public', { httpsCode: 'invalid-argument' });
    await expectCallAllowed(callApi(clientA, 'updatePlaylist', { playlistId: 'pl-own-2', collaborative: true }), 'spotifyApi: updatePlaylist can make private playlist collaborative');
    record(mock.state.playlists.get('pl-own-2')?.collaborative === true && mock.state.playlists.get('pl-own-2')?.public === false, 'spotifyApi: collaboration forces private');

    // Add / remove / reorder / replace items.
    await expectCallAllowed(callApi(clientA, 'addPlaylistItems', { playlistId: 'pl-own-1', uris: ['spotify:track:track-3'] }), 'spotifyApi: addPlaylistItems owned');
    record(JSON.stringify(mock.state.playlists.get('pl-own-1')?.items) === JSON.stringify(['spotify:track:track-1', 'spotify:track:track-2', 'spotify:track:track-3']), 'spotifyApi: addPlaylistItems appended track');
    await expectCallError(callApi(clientA, 'addPlaylistItems', { playlistId: 'pl-other-1', uris: ['spotify:track:track-3'] }), 'spotifyApi: add to non-collaborative foreign playlist forbidden', { httpsCode: 'permission-denied', appCode: 'forbidden' });
    await expectCallAllowed(callApi(clientA, 'addPlaylistItems', { playlistId: 'pl-collab-1', uris: ['spotify:track:track-3'] }), 'spotifyApi: add to collaborative foreign playlist allowed');
    await expectCallError(callApi(clientA, 'addPlaylistItems', { playlistId: 'pl-own-1', uris: ['spotify:track:bad uri!'] }), 'spotifyApi: rejects invalid track URI', { httpsCode: 'invalid-argument' });
    await expectCallError(callApi(clientA, 'addPlaylistItems', { playlistId: 'pl-own-1', uris: ['spotify:local:a:b:c:1'] }), 'spotifyApi: rejects local file URIs', { httpsCode: 'invalid-argument' });
    await expectCallAllowed(callApi(clientA, 'addPlaylistItems', { playlistId: 'pl-own-1', uris: ['spotify:episode:episode-1'] }), 'spotifyApi: accepts episode URIs');

    await expectCallAllowed(callApi(clientA, 'reorderPlaylistItems', { playlistId: 'pl-own-1', rangeStart: 0, insertBefore: 3, rangeLength: 1 }), 'spotifyApi: reorderPlaylistItems');
    record(JSON.stringify(mock.state.playlists.get('pl-own-1')?.items) === JSON.stringify(['spotify:track:track-2', 'spotify:track:track-3', 'spotify:track:track-1', 'spotify:episode:episode-1']), 'spotifyApi: reorder moved item to correct position');
    await expectCallError(callApi(clientA, 'reorderPlaylistItems', { playlistId: 'pl-other-1', rangeStart: 0, insertBefore: 1 }), 'spotifyApi: reorder on foreign non-collab forbidden', { httpsCode: 'permission-denied' });

    await expectCallAllowed(callApi(clientA, 'removePlaylistItems', { playlistId: 'pl-own-1', uris: ['spotify:track:track-2'] }), 'spotifyApi: removePlaylistItems');
    record(JSON.stringify(mock.state.playlists.get('pl-own-1')?.items) === JSON.stringify(['spotify:track:track-3', 'spotify:track:track-1', 'spotify:episode:episode-1']), 'spotifyApi: removePlaylistItems removed track');

    await expectCallAllowed(callApi(clientA, 'replacePlaylistItems', { playlistId: 'pl-own-1', uris: ['spotify:track:track-5', 'spotify:track:track-6'] }), 'spotifyApi: replacePlaylistItems');
    record(JSON.stringify(mock.state.playlists.get('pl-own-1')?.items) === JSON.stringify(['spotify:track:track-5', 'spotify:track:track-6']), 'spotifyApi: replacePlaylistItems replaced contents');

    // Dedupe keeps first occurrence in place, leaves local files alone.
    const deduped = await expectCallAllowed(callApi(clientA, 'dedupePlaylist', { playlistId: 'pl-dupes' }), 'spotifyApi: dedupePlaylist');
    record(deduped?.removed === 3, 'spotifyApi: dedupePlaylist reports 3 duplicates removed');
    record(deduped?.scanned === 7, 'spotifyApi: dedupePlaylist reports scanned entries');
    record(
      JSON.stringify(mock.state.playlists.get('pl-dupes')?.items) ===
        JSON.stringify(['spotify:track:track-1', 'spotify:track:track-2', 'spotify:local:artist:album:song:100', 'spotify:track:track-3']),
      'spotifyApi: dedupePlaylist keeps first occurrence order and local files',
    );

    // Follow / unfollow.
    await expectCallAllowed(callApi(clientA, 'followPlaylist', { playlistId: 'pl-other-1' }), 'spotifyApi: followPlaylist');
    const saved = await expectCallAllowed(callApi(clientA, 'getSavedPlaylists', { playlistIds: ['pl-other-1', 'pl-own-1'] }), 'spotifyApi: getSavedPlaylists');
    record(JSON.stringify(saved?.saved) === JSON.stringify([true, false]), 'spotifyApi: getSavedPlaylists reflects follow state');
    await expectCallAllowed(callApi(clientA, 'unfollowPlaylist', { playlistId: 'pl-other-1' }), 'spotifyApi: unfollowPlaylist');
    const savedAfter = await expectCallAllowed(callApi(clientA, 'getSavedPlaylists', { playlistIds: ['pl-other-1'] }), 'spotifyApi: getSavedPlaylists after unfollow');
    record(JSON.stringify(savedAfter?.saved) === JSON.stringify([false]), 'spotifyApi: unfollow clears saved state');
    await expectCallError(callApi(clientA, 'getSavedPlaylists', { playlistIds: [] }), 'spotifyApi: getSavedPlaylists requires ids', { httpsCode: 'invalid-argument' });

    // Cover upload validation.
    const jpegBase64 = Buffer.alloc(256, 7).toString('base64');
    await expectCallAllowed(callApi(clientA, 'uploadPlaylistCover', { playlistId: 'pl-own-1', imageBase64: jpegBase64 }), 'spotifyApi: uploadPlaylistCover owned');
    record(mock.state.playlists.get('pl-own-1')?.lastCoverBytes === 256, 'spotifyApi: cover decoded bytes forwarded');
    await expectCallError(callApi(clientA, 'uploadPlaylistCover', { playlistId: 'pl-other-1', imageBase64: jpegBase64 }), 'spotifyApi: cover upload on foreign playlist forbidden', { httpsCode: 'permission-denied' });
    await expectCallError(callApi(clientA, 'uploadPlaylistCover', { playlistId: 'pl-own-1', imageBase64: 'too-small' }), 'spotifyApi: rejects tiny/invalid cover payload', { httpsCode: 'invalid-argument' });
    const hugeBase64 = Buffer.alloc(256 * 1024 + 10, 3).toString('base64');
    await expectCallError(callApi(clientA, 'uploadPlaylistCover', { playlistId: 'pl-own-1', imageBase64: hugeBase64 }), 'spotifyApi: rejects cover > 256 KB', { httpsCode: 'invalid-argument' });

    // Search & catalogue.
    const search = await expectCallAllowed(callApi(clientA, 'search', { q: 'daft', types: ['track', 'artist', 'album'], limit: 5 }), 'spotifyApi: search');
    record(search?.tracks?.items?.some((track) => track.id === 'track-1'), 'spotifyApi: search returns tracks');
    record(search?.artists?.items?.length === 4 && search?.albums?.items?.length === 2, 'spotifyApi: search returns artists and albums');
    await expectCallError(callApi(clientA, 'search', { q: '', types: ['track'] }), 'spotifyApi: search rejects empty query', { httpsCode: 'invalid-argument' });
    await expectCallError(callApi(clientA, 'search', { q: 'x', limit: 11 }), 'spotifyApi: search rejects limit > 10', { httpsCode: 'invalid-argument' });
    await expectCallError(callApi(clientA, 'search', { q: 'x', types: ['episode'] }), 'spotifyApi: search rejects unsupported type', { httpsCode: 'invalid-argument' });

    const artistResult = await expectCallAllowed(callApi(clientA, 'getArtist', { artistId: 'artist-1' }), 'spotifyApi: getArtist');
    record(artistResult?.name === 'Daft Punk', 'spotifyApi: getArtist returns artist');
    const artists = await expectCallAllowed(callApi(clientA, 'getArtists', { ids: ['artist-1', 'artist-4'] }), 'spotifyApi: getArtists');
    record(artists?.artists?.length === 2, 'spotifyApi: getArtists returns batch');
    const albums = await expectCallAllowed(callApi(clientA, 'getArtistAlbums', { artistId: 'artist-1', includeGroups: ['album'], limit: 5 }), 'spotifyApi: getArtistAlbums');
    record(albums?.items?.length === 2, 'spotifyApi: getArtistAlbums returns albums');
    const album = await expectCallAllowed(callApi(clientA, 'getAlbum', { albumId: 'album-1' }), 'spotifyApi: getAlbum');
    record(album?.name === 'Discovery', 'spotifyApi: getAlbum returns album');
    const albumTracks = await expectCallAllowed(callApi(clientA, 'getAlbumTracks', { albumId: 'album-1' }), 'spotifyApi: getAlbumTracks');
    record(albumTracks?.items?.length === 3, 'spotifyApi: getAlbumTracks returns tracks');
    const tracks = await expectCallAllowed(callApi(clientA, 'getTracks', { ids: ['track-1', 'track-2'] }), 'spotifyApi: getTracks');
    record(tracks?.tracks?.length === 2, 'spotifyApi: getTracks returns batch');
    await expectCallError(callApi(clientA, 'getArtist', { artistId: 'missing-artist' }), 'spotifyApi: maps Spotify 404 to not-found', { httpsCode: 'not-found', appCode: 'not_found' });
    await expectCallError(callApi(clientA, 'getArtists', { ids: Array.from({ length: 51 }, (_, i) => `a${i}`) }), 'spotifyApi: getArtists rejects > 50 ids', { httpsCode: 'invalid-argument' });
    await expectCallError(callApi(clientA, 'getTracks', { ids: Array.from({ length: 101 }, (_, i) => `t${i}`) }), 'spotifyApi: getTracks rejects > 100 ids', { httpsCode: 'invalid-argument' });

    // ── Resilience: rate limits, 5xx, 401 refresh, rotation ─
    section('Cloud Functions: rate limits, retries, refresh');
    mock.resetRequests();
    mock.failNext({ method: 'GET', path: '/me', status: 429, headers: { 'Retry-After': '0' }, times: 1, body: { error: { status: 429, message: 'Rate limited' } } });
    await expectCallAllowed(callApi(clientA, 'getMe', {}), 'spotifyApi: retries plain 429 within Retry-After limit');
    record(mock.state.apiRequests.filter((r) => r.method === 'GET' && r.pathname === '/me').length === 2, 'spotifyApi: plain 429 retried once');

    mock.state.failures.length = 0;
    mock.resetRequests();
    mock.failNext({ method: 'GET', path: '/me', status: 429, headers: { 'Retry-After': '0' }, times: 3, body: { error: { status: 429, message: 'Rate limited' } } });
    await expectCallError(callApi(clientA, 'getMe', {}), 'spotifyApi: gives up after two plain 429 retries', { httpsCode: 'resource-exhausted', appCode: 'rate_limited' });
    record(mock.state.apiRequests.filter((r) => r.pathname === '/me').length === 3, 'spotifyApi: plain 429 retried at most twice');
    mock.state.failures.length = 0;

    mock.resetRequests();
    mock.failNext({ method: 'GET', path: '/me', status: 429, headers: { 'Retry-After': '0' }, times: 1, body: { error: { status: 429, message: 'Quota exceeded', reason: 'QUOTA_EXCEEDED' } } });
    await expectCallError(callApi(clientA, 'getMe', {}), 'spotifyApi: maps QUOTA_EXCEEDED without retry', { httpsCode: 'resource-exhausted', appCode: 'quota' });
    record(mock.state.apiRequests.filter((r) => r.pathname === '/me').length === 1, 'spotifyApi: QUOTA_EXCEEDED is not retried');
    mock.state.failures.length = 0;

    mock.resetRequests();
    mock.failNext({ method: 'GET', path: '/me', status: 429, headers: { 'Retry-After': '10' }, times: 1, body: { error: { status: 429, message: 'Rate limited' } } });
    await expectCallError(callApi(clientA, 'getMe', {}), 'spotifyApi: does not retry 429 with long Retry-After', { httpsCode: 'resource-exhausted', appCode: 'rate_limited' });
    record(mock.state.apiRequests.filter((r) => r.pathname === '/me').length === 1, 'spotifyApi: long Retry-After not retried');
    mock.state.failures.length = 0;

    mock.resetRequests();
    mock.failNext({ method: 'GET', path: '/me', status: 503, times: 1, body: { error: { status: 503, message: 'Service unavailable' } } });
    await expectCallAllowed(callApi(clientA, 'getMe', {}), 'spotifyApi: retries 5xx once');
    record(mock.state.apiRequests.filter((r) => r.pathname === '/me').length === 2, 'spotifyApi: 5xx retried once');

    mock.state.failures.length = 0;
    mock.resetRequests();
    mock.failNext({ method: 'GET', path: '/me', status: 500, times: 2, body: { error: { status: 500, message: 'Server error' } } });
    await expectCallError(callApi(clientA, 'getMe', {}), 'spotifyApi: surfaces persistent 5xx as unavailable', { httpsCode: 'unavailable', appCode: 'unavailable' });
    record(mock.state.apiRequests.filter((r) => r.pathname === '/me').length === 2, 'spotifyApi: 5xx retried at most once');
    mock.state.failures.length = 0;

    // 401 -> refresh once -> retry succeeds.
    const refreshBefore = mock.state.refreshCount;
    mock.state.currentAccess = 'stale-access-token';
    await expectCallAllowed(callApi(clientA, 'getMe', {}), 'spotifyApi: 401 triggers refresh and retry');
    record(mock.state.refreshCount === refreshBefore + 1, 'spotifyApi: refresh token endpoint called once');
    record((await adminGetFields(`spotifyAccounts/${uidA}`))?.accessToken === `access-token-refreshed-${mock.state.refreshCount}`, 'spotifyApi: refreshed access token persisted');
    const refreshRequest = [...mock.state.tokenRequests].reverse().find((entry) => entry.grantType === 'refresh_token');
    record(refreshRequest?.refreshToken === 'refresh-token-1', 'spotifyApi: refresh used stored refresh token');

    // Rotating refresh tokens are persisted.
    mock.state.rotateRefreshTokens = true;
    mock.state.currentAccess = 'stale-access-token-2';
    const refreshBeforeRotate = mock.state.refreshCount;
    await expectCallAllowed(callApi(clientA, 'getMe', {}), 'spotifyApi: refresh succeeds with token rotation');
    record(mock.state.refreshCount === refreshBeforeRotate + 1, 'spotifyApi: rotated refresh performed');
    const rotatedAccount = await adminGetFields(`spotifyAccounts/${uidA}`);
    record(rotatedAccount?.refreshToken === `refresh-token-${mock.state.refreshCount + 1}`, 'spotifyApi: rotated refresh token persisted');
    mock.state.currentAccess = 'stale-access-token-3';
    await expectCallAllowed(callApi(clientA, 'getMe', {}), 'spotifyApi: subsequent refresh uses rotated token');
    mock.state.rotateRefreshTokens = false;

    // invalid_grant -> tokens deleted + needsReauth.
    mock.state.validRefreshToken = 'revoked-by-spotify';
    mock.state.currentAccess = 'stale-access-token-4';
    await expectCallError(callApi(clientA, 'getMe', {}), 'spotifyApi: refresh invalid_grant marks reauth', { httpsCode: 'failed-precondition', appCode: 'reauth' });
    record((await adminGetFields(`spotifyAccounts/${uidA}`)) === null, 'spotifyApi: invalid_grant deletes stored tokens');
    let connSummary = await adminGetFields(`users/${uidA}/spotifyConnection/current`);
    record(connSummary?.connected === false && connSummary?.needsReauth === true, 'spotifyApi: invalid_grant sets needsReauth summary');
    record((await adminGetFields(`users/${uidA}`))?.spotifyConnected === false, 'spotifyApi: invalid_grant clears user spotifyConnected');
    await expectCallError(callApi(clientA, 'getMe', {}), 'spotifyApi: calls after reauth fail until reconnect', { httpsCode: 'failed-precondition', appCode: 'reauth' });

    const reconnect = async (label) => {
      mock.state.expectedCode = DEFAULT_AUTH_CODE;
      mock.state.validRefreshToken = 'refresh-token-1';
      return expectCallAllowed(callExchange(clientA, { code: DEFAULT_AUTH_CODE, codeVerifier: TEST_CODE_VERIFIER, redirectUri: REDIRECT_URI }), label);
    };
    await reconnect('Functions: reconnect after reauth succeeds');
    connSummary = await adminGetFields(`users/${uidA}/spotifyConnection/current`);
    record(connSummary?.connected === true && connSummary?.needsReauth === false, 'Functions: reconnect clears needsReauth');

    // Two consecutive 401s -> refresh then still 401 -> reauth.
    mock.state.alwaysUnauthorized = true;
    await expectCallError(callApi(clientA, 'getMe', {}), 'spotifyApi: double 401 marks reauth', { httpsCode: 'failed-precondition', appCode: 'reauth' });
    record((await adminGetFields(`spotifyAccounts/${uidA}`)) === null, 'spotifyApi: double 401 deletes stored tokens');
    mock.state.alwaysUnauthorized = false;
    await reconnect('Functions: reconnect after double 401');

    // Disconnect.
    const disconnected = await expectCallAllowed(callDisconnect(clientA), 'Functions: spotifyDisconnect');
    record(disconnected?.connection?.connected === false && disconnected?.connection?.needsReauth === false, 'Functions: disconnect returns cleared summary');
    record((await adminGetFields(`spotifyAccounts/${uidA}`)) === null, 'Functions: disconnect deletes stored tokens');
    record((await adminGetFields(`users/${uidA}`))?.spotifyConnected === false, 'Functions: disconnect clears user flag');
    await expectCallError(callApi(clientA, 'getMe', {}), 'Functions: API call after disconnect reports reauth', { httpsCode: 'failed-precondition', appCode: 'reauth' });
    await expectCallAllowed(callDisconnect(clientA), 'Functions: disconnect is idempotent');
    await reconnect('Functions: reconnect after disconnect');

    // Ensure removed/deprecated endpoints were never requested.
    const paths = mock.state.apiRequests.map((entry) => entry.pathname);
    record(!paths.some((path) => /top-tracks|recommendations/.test(path)), 'Spotify API audit: no top-tracks or recommendations calls');
    record(!paths.some((path) => /^\/users\//.test(path)), 'Spotify API audit: no legacy /users/ endpoints');
    record(paths.every((path) => /^\/(me|playlists|search|artists|albums|tracks)(\/|$)/.test(path)), 'Spotify API audit: all calls use whitelisted paths');

    // ── Campaign visit tracking ────────────────────────────
    section('Cloud Functions: campaign visits');
    const todayUtc = makeDateKey(0);
    const yesterday = makeDateKey(-1);
    const tomorrow = makeDateKey(1);
    const liveSlug = 'visit-live-campaign1';
    const pausedSlug = 'visit-paused-campaign1';
    const endedSlug = 'visit-ended-campaign1';
    const draftSlug = 'visit-draft-campaign1';
    await expectAllowed(setDoc(doc(clientA.db, 'publicCampaigns', liveSlug), makePublicDoc(liveSlug, { status: 'active', startDate: yesterday, endDate: tomorrow })), 'Visits: seed active public campaign');
    await expectAllowed(setDoc(doc(clientA.db, 'publicCampaigns', pausedSlug), makePublicDoc(pausedSlug, { status: 'paused', startDate: yesterday, endDate: tomorrow })), 'Visits: seed paused public campaign');
    await expectAllowed(setDoc(doc(clientA.db, 'publicCampaigns', endedSlug), makePublicDoc(endedSlug, { status: 'active', startDate: makeDateKey(-5), endDate: yesterday })), 'Visits: seed ended public campaign');
    await expectAllowed(setDoc(doc(clientA.db, 'publicCampaigns', draftSlug), makePublicDoc(draftSlug, { status: 'draft', startDate: yesterday, endDate: tomorrow })), 'Visits: seed draft public campaign');

    const firstVisit = await expectCallAllowed(callVisit(guest, liveSlug), 'Visits: unauthenticated visitor counted');
    record(firstVisit?.counted === true && firstVisit?.visitCount === 1, 'Visits: first visit increments count to 1');
    const secondVisit = await expectCallAllowed(callVisit(guest, liveSlug), 'Visits: repeat visit call succeeds');
    record(secondVisit?.counted === false && secondVisit?.visitCount === 1, 'Visits: repeat visit throttled per IP/slug');
    const liveDoc = await adminGetFields(`publicCampaigns/${liveSlug}`);
    record(liveDoc?.visitCount === 1, 'Visits: stored visitCount is 1');
    record(liveDoc?.dailyVisits?.[todayUtc] === 1, 'Visits: dailyVisits[today] incremented');
    record(typeof liveDoc?.lastVisitAt === 'number', 'Visits: lastVisitAt timestamp recorded');

    const pausedVisit = await expectCallAllowed(callVisit(guest, pausedSlug), 'Visits: paused campaign call succeeds');
    record(pausedVisit?.counted === false && pausedVisit?.status === 'paused', 'Visits: paused campaign does not count');
    const endedVisit = await expectCallAllowed(callVisit(guest, endedSlug), 'Visits: ended campaign call succeeds');
    record(endedVisit?.counted === false, 'Visits: active campaign outside date window does not count');
    const draftVisit = await expectCallAllowed(callVisit(guest, draftSlug), 'Visits: draft campaign call succeeds');
    record(draftVisit?.counted === false && draftVisit?.status === 'draft', 'Visits: draft campaign does not count');
    record((await adminGetFields(`publicCampaigns/${pausedSlug}`))?.visitCount === 0, 'Visits: paused doc count unchanged');
    record((await adminGetFields(`publicCampaigns/${endedSlug}`))?.visitCount === 0, 'Visits: ended doc count unchanged');

    await expectCallError(callVisit(guest, '!!'), 'Visits: rejects invalid slug', { httpsCode: 'invalid-argument' });
    await expectCallError(callVisit(guest, 'does-not-exist-xyz'), 'Visits: rejects unknown slug with not-found', { httpsCode: 'not-found', appCode: 'not_found' });
    await expectCallError(callVisit(guest, ''), 'Visits: rejects empty slug', { httpsCode: 'invalid-argument' });

    // Client cannot inflate counters on the public doc.
    await expectDenied(updateDoc(doc(clientA.db, 'publicCampaigns', liveSlug), { visitCount: 500, updatedAt: Timestamp.now() }), 'Visits: owner cannot inflate visitCount from client');
    await expectDenied(updateDoc(doc(clientA.db, 'publicCampaigns', liveSlug), { dailyVisits: { [todayUtc]: 500 }, updatedAt: Timestamp.now() }), 'Visits: owner cannot inflate dailyVisits from client');

    // Owner content update must preserve visits.
    await expectAllowed(updateDoc(doc(clientA.db, 'publicCampaigns', liveSlug), { title: 'Renamed live', updatedAt: Timestamp.now() }), 'Visits: owner content update allowed after visits');
    const liveAfter = await adminGetFields(`publicCampaigns/${liveSlug}`);
    record(liveAfter?.title === 'Renamed live' && liveAfter?.visitCount === 1, 'Visits: content update preserves visit counters');
    await expectAllowed(deleteDoc(doc(clientA.db, 'publicCampaigns', pausedSlug)), 'publicCampaigns: owner delete allowed');

    // ── Storage rules ──────────────────────────────────────
    section('Storage rules (campaign covers)');
    const bytes = new Uint8Array(64).fill(9);
    const ownerPath = `users/${uidA}/campaigns/camp-1/cover-1.jpg`;
    let uploadedUrl = null;
    try {
      const result = await uploadBytes(storageRef(clientA.storage, ownerPath), bytes, { contentType: 'image/jpeg' });
      uploadedUrl = result.ref.fullPath;
      record(true, 'Storage: owner uploads JPEG cover under 2 MB');
    } catch (error) {
      record(false, 'Storage: owner uploads JPEG cover under 2 MB', `${error?.code} ${error?.message}`);
    }
    const expectStorageDenied = async (promise, label) => {
      try {
        await promise;
        record(false, label, 'expected storage/permission-denied but succeeded');
      } catch (error) {
        const code = String(error?.code ?? '');
        const ok = code.includes('storage/unauthorized') || code.includes('permission-denied');
        record(ok, label, ok ? '' : `unexpected error ${code} ${error?.message}`);
      }
    };
    await expectStorageDenied(uploadBytes(storageRef(clientB.storage, `users/${uidA}/campaigns/camp-1/evil.jpg`), bytes, { contentType: 'image/jpeg' }), 'Storage: other user cannot upload to owner folder');
    await expectStorageDenied(uploadBytes(storageRef(clientA.storage, ownerPath), bytes, { contentType: 'text/plain' }), 'Storage: reject non-image content type');
    await expectStorageDenied(uploadBytes(storageRef(clientA.storage, ownerPath), new Uint8Array(2 * 1024 * 1024 + 1), { contentType: 'image/jpeg' }), 'Storage: reject files over 2 MB');
    await expectStorageDenied(uploadBytes(storageRef(clientA.storage, 'users/other/photo.jpg'), bytes, { contentType: 'image/jpeg' }), 'Storage: reject paths outside campaign folder');
    if (uploadedUrl) {
      // Public read via unauthenticated client download.
      try {
        const url = await getDownloadURL(storageRef(clientA.storage, ownerPath));
        const response = await fetch(url);
        const body = await response.arrayBuffer();
        record(response.ok && body.byteLength === 64, 'Storage: unauthenticated public read allowed');
      } catch (error) {
        record(false, 'Storage: unauthenticated public read allowed', `${error?.code} ${error?.message}`);
      }
      await expectStorageDenied(deleteObject(storageRef(clientB.storage, ownerPath)), 'Storage: other user cannot delete cover');
      try {
        await deleteObject(storageRef(clientA.storage, ownerPath));
        record(true, 'Storage: owner deletes cover');
      } catch (error) {
        record(false, 'Storage: owner deletes cover', `${error?.code} ${error?.message}`);
      }
    }
  } finally {
    await mock.close();
    await Promise.all([deleteApp(clientA.app), deleteApp(clientB.app), deleteApp(anon.app), deleteApp(guest.app)]).catch(() => {});
  }

  console.log(results.join('\n'));
  console.log(`\n[integration] ${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    console.error('\nFailures:');
    for (const failure of failures) console.error(`  - ${failure}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('[integration] fatal error:', error);
  process.exitCode = 1;
});
