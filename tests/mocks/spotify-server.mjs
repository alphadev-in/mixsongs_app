/**
 * Local mock of the Spotify Accounts + Web API used by the Cloud Functions
 * integration tests. It implements the subset of endpoints MixSongs calls
 * (tokens, playlists/items, library, search, artists/albums/tracks, cover
 * upload) with in-memory state, plus failure injection for rate limits,
 * quota errors, 401 refresh handling and 5xx retries.
 *
 * Usage:
 *   import { startMockSpotify } from '../mocks/spotify-server.mjs';
 *   const mock = await startMockSpotify({ port: 8791, clientId, clientSecret });
 */
import http from 'node:http';
import crypto from 'node:crypto';

export const DEFAULT_AUTH_CODE = 'test-authorization-code';
// RFC 7636 Appendix B verifier/challenge pair.
export const TEST_CODE_VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
export const TEST_CODE_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

function computeChallenge(verifier) {
  return crypto.createHash('sha256').update(verifier).digest('base64url');
}

function json(res, status, body, headers = {}) {
  const payload = body === undefined || body === null ? '' : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json',
    ...(payload ? { 'Content-Length': Buffer.byteLength(payload) } : {}),
    ...headers,
  });
  res.end(payload);
}

async function readRaw(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function makeTracks() {
  const base = [
    ['track-1', 'One More Time', ['Daft Punk'], 'Discovery', '2001-03-12', 320000, false, 85],
    ['track-2', 'Latch', ['Disclosure', 'Sam Smith'], 'Settle', '2013-05-27', 256000, false, 78],
    ['track-3', 'September', ['Earth, Wind & Fire'], 'The Best of Earth, Wind & Fire, Vol. 1', '1978-11-23', 215000, false, 80],
    ['track-4', 'Delilah (pull me out of this)', ['Fred again..'], 'Actual Life 3', '2022-10-28', 250000, true, 82],
    ['track-5', 'Strobe', ['deadmau5'], 'For Lack of a Better Name', '2009-09-22', 637000, false, 75],
    ['track-6', 'Midnight City', ['M83'], 'Hurry Up, We\'re Dreaming', '2011-08-16', 241000, false, 79],
  ];
  return base.map(([id, name, artists, album, releaseDate, durationMs, explicit, popularity]) => ({
    id,
    uri: `spotify:track:${id}`,
    type: 'track',
    name,
    artists: artists.map((artistName, index) => ({ id: `artist-${(id.charCodeAt(6) + index) % 4 + 1}`, name: artistName })),
    album: {
      id: `album-${id.slice(-1)}`,
      name: album,
      release_date: releaseDate,
      images: [{ url: `https://img.example/${id}.jpg` }],
    },
    duration_ms: durationMs,
    explicit,
    popularity,
    external_urls: { spotify: `https://open.spotify.com/track/${id}` },
  }));
}

const ARTISTS = [
  { id: 'artist-1', name: 'Daft Punk', genres: ['electronic', 'french house'], images: [{ url: 'https://img.example/artist-1.jpg' }], followers: { total: 1000 }, popularity: 80, external_urls: { spotify: 'https://open.spotify.com/artist/artist-1' } },
  { id: 'artist-2', name: 'Disclosure', genres: ['house', 'uk garage'], images: [], followers: { total: 500 }, popularity: 70, external_urls: { spotify: 'https://open.spotify.com/artist/artist-2' } },
  { id: 'artist-3', name: 'Fred again..', genres: ['electronic'], images: [{ url: 'https://img.example/artist-3.jpg' }] },
  // Personal-tier style payload: no followers/popularity/genres.
  { id: 'artist-4', name: 'Minimal Artist', images: [] },
];

const ALBUMS = [
  { id: 'album-1', name: 'Discovery', album_type: 'album', release_date: '2001-03-12', total_tracks: 14, artists: [{ id: 'artist-1', name: 'Daft Punk' }], images: [{ url: 'https://img.example/album-1.jpg' }], external_urls: { spotify: 'https://open.spotify.com/album/album-1' } },
  { id: 'album-2', name: 'Homework', album_type: 'album', release_date: '1997-01-20', total_tracks: 16, artists: [{ id: 'artist-1', name: 'Daft Punk' }], images: [], external_urls: { spotify: 'https://open.spotify.com/album/album-2' } },
];

export function createMockSpotify(options = {}) {
  const state = {
    clientId: options.clientId ?? 'test-client-id',
    clientSecret: options.clientSecret ?? 'test-client-secret',
    expectedCode: DEFAULT_AUTH_CODE,
    expectedChallenge: TEST_CODE_CHALLENGE,
    pendingChallenge: null,
    currentAccess: null,
    validRefreshToken: 'refresh-token-1',
    rotateRefreshTokens: false,
    tokenSerial: 0,
    refreshCount: 0,
    playlistSerial: 0,
    tokenRequests: [],
    apiRequests: [],
    failures: [],
    tokenFailures: [],
    alwaysUnauthorized: false,
    profileMissingFields: false,
    tracks: makeTracks(),
    playlists: new Map(),
    savedPlaylists: new Set(['pl-followed']),
  };

  const nowIso = () => new Date().toISOString();
  const bumpSnapshot = (playlist) => {
    playlist.snapshot_id = `snap-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    return playlist.snapshot_id;
  };
  const addPlaylist = (id, data) => {
    const playlist = {
      id,
      name: data.name ?? 'Playlist',
      description: data.description ?? '',
      public: data.public ?? false,
      collaborative: data.collaborative ?? false,
      owner: data.owner ?? { id: 'spotify-user-1', display_name: 'Test Listener' },
      images: data.images ?? [{ url: `https://img.example/${id}.jpg` }],
      items: data.items ?? [],
      followers: data.followers ?? 12,
      snapshot_id: `snap-init-${id}`,
    };
    state.playlists.set(id, playlist);
    return playlist;
  };

  const seedFixtures = () => {
    addPlaylist('pl-own-1', { name: 'My Mix', description: 'Owned by the test user', public: true, items: ['spotify:track:track-1', 'spotify:track:track-2'] });
    addPlaylist('pl-own-2', { name: 'Private Drafts', description: '', public: false, items: [] });
    addPlaylist('pl-other-1', { name: 'Someone Else', owner: { id: 'other-user', display_name: 'Other' }, items: ['spotify:track:track-3'] });
    addPlaylist('pl-collab-1', { name: 'Shared Collab', collaborative: true, owner: { id: 'other-user', display_name: 'Other' }, items: ['spotify:track:track-4'] });
    addPlaylist('pl-followed', { name: 'Followed Playlist', owner: { id: 'spotify', display_name: 'Spotify' }, items: ['spotify:track:track-5', 'spotify:track:track-6'] });
    addPlaylist('pl-dupes', {
      name: 'Duplicates',
      public: true,
      items: [
        'spotify:track:track-1',
        'spotify:track:track-2',
        'spotify:track:track-1',
        'spotify:local:artist:album:song:100',
        'spotify:track:track-2',
        'spotify:track:track-1',
        'spotify:track:track-3',
      ],
    });
    addPlaylist('pl-big', {
      name: 'Big Playlist',
      public: true,
      items: Array.from({ length: 120 }, (_, index) => `spotify:track:track-${(index % 6) + 1}-${index}`),
    });
  };
  seedFixtures();

  /** Restore every piece of mutable mock state (used between E2E tests). */
  const resetState = () => {
    state.expectedCode = DEFAULT_AUTH_CODE;
    state.expectedChallenge = TEST_CODE_CHALLENGE;
    state.pendingChallenge = null;
    state.currentAccess = null;
    state.validRefreshToken = 'refresh-token-1';
    state.rotateRefreshTokens = false;
    state.tokenSerial = 0;
    state.refreshCount = 0;
    state.playlistSerial = 0;
    state.tokenRequests = [];
    state.apiRequests = [];
    state.failures = [];
    state.tokenFailures = [];
    state.alwaysUnauthorized = false;
    state.profileMissingFields = false;
    state.tracks = makeTracks();
    state.playlists = new Map();
    state.savedPlaylists = new Set(['pl-followed']);
    seedFixtures();
  };

  const trackForUri = (uri) => {
    const known = state.tracks.find((track) => track.uri === uri);
    if (known) return known;
    if (uri.startsWith('spotify:local:')) {
      return {
        id: null,
        uri,
        type: 'track',
        name: 'Local File',
        is_local: true,
        artists: [{ id: null, name: 'Local Artist' }],
        album: { id: null, name: 'Local Album', images: [] },
        duration_ms: 123000,
        explicit: false,
        external_urls: {},
      };
    }
    if (uri.startsWith('spotify:episode:')) {
      return {
        id: uri.split(':')[2],
        uri,
        type: 'episode',
        name: 'Podcast Episode',
        artists: [{ id: 'podcast-1', name: 'Podcast' }],
        album: { id: 'pod-1', name: 'Show', images: [] },
        duration_ms: 600000,
        explicit: false,
        external_urls: {},
      };
    }
    const id = uri.split(':')[2] ?? 'unknown';
    return {
      id,
      uri,
      type: 'track',
      name: `Generated ${id}`,
      artists: [{ id: 'artist-gen', name: 'Generated Artist' }],
      album: { id: 'album-gen', name: 'Generated Album', release_date: '2024-01-01', images: [] },
      duration_ms: 180000,
      explicit: false,
      popularity: 40,
      external_urls: { spotify: `https://open.spotify.com/track/${id}` },
    };
  };

  const matchFailure = (list, method, pathname) => {
    for (let index = 0; index < list.length; index += 1) {
      const failure = list[index];
      if (failure.method && failure.method !== method) continue;
      if (failure.path && failure.path !== pathname) continue;
      if (failure.pathIncludes && !pathname.includes(failure.pathIncludes)) continue;
      if (failure.times !== undefined && failure.times <= 0) {
        list.splice(index, 1);
        return null;
      }
      if (failure.times !== undefined) failure.times -= 1;
      if (failure.times === 0) list.splice(index, 1);
      return failure;
    }
    return null;
  };

  const playlistSummary = (playlist) => ({
    id: playlist.id,
    name: playlist.name,
    description: playlist.description,
    public: playlist.public,
    collaborative: playlist.collaborative,
    owner: playlist.owner,
    images: playlist.images,
    snapshot_id: playlist.snapshot_id,
    followers: { total: playlist.followers },
    external_urls: { spotify: `https://open.spotify.com/playlist/${playlist.id}` },
    uri: `spotify:playlist:${playlist.id}`,
    items: { total: playlist.items.length },
    tracks: { total: playlist.items.length },
  });

  const sendFailure = (res, failure) => {
    json(res, failure.status, failure.body ?? { error: { status: failure.status, message: 'Injected failure' } }, failure.headers ?? {});
    return true;
  };

  async function handleToken(req, res) {
    const raw = await readRaw(req);
    const params = new URLSearchParams(raw);
    const grantType = params.get('grant_type');
    const record = {
      grantType,
      code: params.get('code'),
      codeVerifier: params.get('code_verifier'),
      refreshToken: params.get('refresh_token'),
      clientId: params.get('client_id'),
      authorization: req.headers.authorization ?? null,
      contentType: req.headers['content-type'] ?? null,
    };
    state.tokenRequests.push(record);

    const injected = matchFailure(state.tokenFailures, 'POST', '/api/token');
    if (injected) return sendFailure(res, injected);

    // Validate client authentication (Basic header when a secret is configured).
    const expectedBasic = 'Basic ' + Buffer.from(`${state.clientId}:${state.clientSecret}`).toString('base64');
    if (req.headers.authorization) {
      if (req.headers.authorization !== expectedBasic) {
        return json(res, 401, { error: 'invalid_client', error_description: 'Invalid client' });
      }
    } else if (params.get('client_id') !== state.clientId) {
      return json(res, 401, { error: 'invalid_client', error_description: 'Invalid client' });
    }

    if (grantType === 'authorization_code') {
      const challenge = computeChallenge(params.get('code_verifier') ?? '');
      const expectedChallenge = state.pendingChallenge ?? state.expectedChallenge;
      if (params.get('code') !== state.expectedCode || challenge !== expectedChallenge) {
        return json(res, 400, { error: 'invalid_grant', error_description: 'Invalid authorization code' });
      }
      state.expectedCode = 'consumed-' + crypto.randomUUID();
      state.pendingChallenge = null;
      state.tokenSerial += 1;
      state.currentAccess = `access-token-${state.tokenSerial}`;
      return json(res, 200, {
        access_token: state.currentAccess,
        token_type: 'Bearer',
        expires_in: 3600,
        refresh_token: state.validRefreshToken,
        scope: 'user-read-private playlist-read-private playlist-modify-public playlist-modify-private ugc-image-upload',
      });
    }

    if (grantType === 'refresh_token') {
      if (params.get('refresh_token') !== state.validRefreshToken) {
        return json(res, 400, { error: 'invalid_grant', error_description: 'Refresh token revoked' });
      }
      state.refreshCount += 1;
      state.currentAccess = `access-token-refreshed-${state.refreshCount}`;
      if (state.rotateRefreshTokens) {
        state.validRefreshToken = `refresh-token-${state.refreshCount + 1}`;
      }
      return json(res, 200, {
        access_token: state.currentAccess,
        token_type: 'Bearer',
        expires_in: 3600,
        ...(state.rotateRefreshTokens ? { refresh_token: state.validRefreshToken } : {}),
        scope: 'user-read-private playlist-read-private playlist-modify-public playlist-modify-private ugc-image-upload',
      });
    }

    return json(res, 400, { error: 'unsupported_grant_type', error_description: 'Unsupported grant type' });
  }

  async function handleApi(req, res, url) {
    const { pathname, searchParams } = url;
    const method = req.method ?? 'GET';
    const raw = await readRaw(req);
    let body = null;
    if (raw && (req.headers['content-type'] ?? '').includes('application/json')) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = null;
      }
    }
    state.apiRequests.push({ method, pathname, query: Object.fromEntries(searchParams.entries()), body: body ?? (raw ? raw.slice(0, 60) : null), contentType: req.headers['content-type'] ?? null, auth: req.headers.authorization ?? null, rawLength: raw.length });

    if (state.alwaysUnauthorized || req.headers.authorization !== `Bearer ${state.currentAccess}`) {
      return json(res, 401, { error: { status: 401, message: 'The access token expired' } });
    }

    const failure = matchFailure(state.failures, method, pathname);
    if (failure) return sendFailure(res, failure);

    // ── Profile ───────────────────────────────────────────────
    if (method === 'GET' && pathname === '/me') {
      const profile = {
        id: 'spotify-user-1',
        display_name: 'Test Listener',
        images: [{ url: 'https://img.example/me.jpg' }],
        product: 'premium',
        country: 'DE',
        email: 'listener@example.com',
      };
      if (state.profileMissingFields) {
        delete profile.product;
        delete profile.country;
        delete profile.email;
      }
      return json(res, 200, profile);
    }

    // ── Library (playlists) ──────────────────────────────────
    if (method === 'GET' && pathname === '/me/playlists') {
      const limit = Number(searchParams.get('limit') ?? 50);
      const offset = Number(searchParams.get('offset') ?? 0);
      const all = [...state.playlists.values()].filter((playlist) => playlist.owner.id === 'spotify-user-1' || playlist.collaborative).map(playlistSummary);
      const items = all.slice(offset, offset + limit);
      return json(res, 200, {
        items,
        total: all.length,
        limit,
        offset,
        next: offset + limit < all.length ? `http://127.0.0.1/api/me/playlists?offset=${offset + limit}&limit=${limit}` : null,
      });
    }

    if (pathname === '/me/library' && (method === 'PUT' || method === 'DELETE')) {
      const uris = (searchParams.get('uris') ?? '').split(',').filter(Boolean);
      const ids = uris.map((uri) => uri.replace('spotify:playlist:', ''));
      for (const id of ids) {
        if (method === 'PUT') state.savedPlaylists.add(id);
        else state.savedPlaylists.delete(id);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end();
    }

    if (method === 'GET' && pathname === '/me/library/contains') {
      const uris = (searchParams.get('uris') ?? '').split(',').filter(Boolean);
      return json(res, 200, uris.map((uri) => state.savedPlaylists.has(uri.replace('spotify:playlist:', ''))));
    }

    // ── Search ───────────────────────────────────────────────
    if (method === 'GET' && pathname === '/search') {
      const type = searchParams.get('type') ?? 'track';
      const limit = Number(searchParams.get('limit') ?? 10);
      const offset = Number(searchParams.get('offset') ?? 0);
      const q = (searchParams.get('q') ?? '').toLowerCase();
      const result = {};
      if (type.includes('track')) {
        const matched = state.tracks.filter((track) => `${track.name} ${track.artists.map((artist) => artist.name).join(' ')}`.toLowerCase().includes(q) || q.length === 0);
        const items = (matched.length ? matched : state.tracks).slice(offset, offset + limit);
        result.tracks = { items, total: items.length, limit, offset, next: null };
      }
      if (type.includes('artist')) {
        const items = ARTISTS.slice(offset, offset + limit);
        result.artists = { items, total: ARTISTS.length, limit, offset, next: null };
      }
      if (type.includes('album')) {
        const items = ALBUMS.slice(offset, offset + limit);
        result.albums = { items, total: ALBUMS.length, limit, offset, next: null };
      }
      if (type.includes('playlist')) {
        result.playlists = { items: [], total: 0, limit, offset, next: null };
      }
      return json(res, 200, result);
    }

    // ── Artists / albums / tracks ────────────────────────────
    let match = /^\/artists\/([^/]+)\/albums$/.exec(pathname);
    if (method === 'GET' && match) {
      const limit = Number(searchParams.get('limit') ?? 10);
      const offset = Number(searchParams.get('offset') ?? 0);
      return json(res, 200, { items: ALBUMS.slice(offset, offset + limit), total: ALBUMS.length, limit, offset, next: offset + limit < ALBUMS.length ? 'next' : null });
    }
    match = /^\/artists\/([^/]+)$/.exec(pathname);
    if (method === 'GET' && match) {
      const artist = ARTISTS.find((item) => item.id === match[1]);
      if (!artist) return json(res, 404, { error: { status: 404, message: 'Non existing id' } });
      return json(res, 200, artist);
    }
    if (method === 'GET' && pathname === '/artists') {
      const ids = (searchParams.get('ids') ?? '').split(',').filter(Boolean);
      return json(res, 200, { artists: ids.map((id) => ARTISTS.find((artist) => artist.id === id) ?? null) });
    }
    match = /^\/albums\/([^/]+)\/tracks$/.exec(pathname);
    if (method === 'GET' && match) {
      return json(res, 200, { items: state.tracks.slice(0, 3), total: 3, limit: 50, offset: 0, next: null });
    }
    match = /^\/albums\/([^/]+)$/.exec(pathname);
    if (method === 'GET' && match) {
      const album = ALBUMS.find((item) => item.id === match[1]);
      if (!album) return json(res, 404, { error: { status: 404, message: 'Non existing id' } });
      return json(res, 200, { ...album, tracks: { items: state.tracks.slice(0, 2), total: 2, limit: 2, offset: 0, next: null } });
    }
    if (method === 'GET' && pathname === '/tracks') {
      const ids = (searchParams.get('ids') ?? '').split(',').filter(Boolean);
      return json(res, 200, { tracks: ids.map((id) => state.tracks.find((track) => track.id === id) ?? null) });
    }

    // ── Playlists ────────────────────────────────────────────
    if (method === 'POST' && pathname === '/me/playlists') {
      state.playlistSerial += 1;
      const id = `new-pl-${state.playlistSerial}`;
      const playlist = addPlaylist(id, {
        name: body?.name ?? 'New Playlist',
        description: body?.description ?? '',
        public: body?.public ?? false,
        collaborative: body?.collaborative ?? false,
        images: [],
        items: [],
      });
      return json(res, 201, playlistSummary(playlist));
    }

    match = /^\/playlists\/([^/]+)$/.exec(pathname);
    if (match) {
      const playlist = state.playlists.get(match[1]);
      if (!playlist) return json(res, 404, { error: { status: 404, message: 'Invalid playlist Id' } });
      if (method === 'GET') return json(res, 200, playlistSummary(playlist));
      if (method === 'PUT') {
        if (body?.name !== undefined) playlist.name = body.name;
        if (body?.description !== undefined) playlist.description = body.description;
        if (body?.public !== undefined) playlist.public = body.public;
        if (body?.collaborative !== undefined) playlist.collaborative = body.collaborative;
        bumpSnapshot(playlist);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end();
      }
    }

    match = /^\/playlists\/([^/]+)\/images$/.exec(pathname);
    if (match && method === 'PUT') {
      const playlist = state.playlists.get(match[1]);
      if (!playlist) return json(res, 404, { error: { status: 404, message: 'Invalid playlist Id' } });
      if (req.headers['content-type'] !== 'image/jpeg') {
        return json(res, 400, { error: { status: 400, message: 'Image must be JPEG' } });
      }
      const bytes = Buffer.byteLength(raw, 'base64');
      if (bytes > 256 * 1024 || bytes < 100 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw)) {
        return json(res, 400, { error: { status: 400, message: 'Image must be valid base64 JPEG under 256 KB' } });
      }
      playlist.images = [{ url: `https://img.example/uploaded-${playlist.id}.jpg` }];
      playlist.lastCoverBytes = bytes;
      res.writeHead(202);
      return res.end();
    }

    match = /^\/playlists\/([^/]+)\/items$/.exec(pathname);
    if (match) {
      const playlist = state.playlists.get(match[1]);
      if (!playlist) return json(res, 404, { error: { status: 404, message: 'Invalid playlist Id' } });
      if (method === 'GET') {
        const limit = Number(searchParams.get('limit') ?? 100);
        const offset = Number(searchParams.get('offset') ?? 0);
        if (limit < 1 || limit > 100) return json(res, 400, { error: { status: 400, message: 'Invalid limit' } });
        const slice = playlist.items.slice(offset, offset + limit);
        return json(res, 200, {
          items: slice.map((uri, index) => ({
            added_at: '2026-06-01T10:00:00Z',
            added_by: { id: playlist.owner.id },
            is_local: uri.startsWith('spotify:local:'),
            position: offset + index,
            item: trackForUri(uri),
          })),
          total: playlist.items.length,
          limit,
          offset,
          next: offset + limit < playlist.items.length ? `http://127.0.0.1/api/playlists/${playlist.id}/items?offset=${offset + limit}&limit=${limit}` : null,
        });
      }
      if (method === 'POST') {
        const uris = Array.isArray(body?.uris) ? body.uris : [];
        if (uris.length === 0 || uris.length > 100) return json(res, 400, { error: { status: 400, message: 'Invalid uris' } });
        const position = typeof body?.position === 'number' ? Math.max(0, Math.min(playlist.items.length, body.position)) : playlist.items.length;
        playlist.items.splice(position, 0, ...uris);
        return json(res, 201, { snapshot_id: bumpSnapshot(playlist) });
      }
      if (method === 'DELETE') {
        const items = Array.isArray(body?.items) ? body.items : Array.isArray(body?.uris) ? body.uris.map((uri) => ({ uri })) : [];
        const remove = new Set(items.map((entry) => entry?.uri).filter(Boolean));
        if (remove.size === 0) return json(res, 400, { error: { status: 400, message: 'Invalid items' } });
        playlist.items = playlist.items.filter((uri) => !remove.has(uri));
        return json(res, 200, { snapshot_id: bumpSnapshot(playlist) });
      }
      if (method === 'PUT') {
        if (Array.isArray(body?.uris)) {
          if (body.uris.length > 100) return json(res, 400, { error: { status: 400, message: 'Too many uris' } });
          playlist.items = [...body.uris];
        } else {
          const rangeStart = Number(body?.range_start);
          const insertBefore = Number(body?.insert_before);
          const rangeLength = Number(body?.range_length ?? 1);
          if (!Number.isInteger(rangeStart) || !Number.isInteger(insertBefore) || !Number.isInteger(rangeLength)) {
            return json(res, 400, { error: { status: 400, message: 'Invalid reorder payload' } });
          }
          if (rangeStart < 0 || rangeStart + rangeLength > playlist.items.length || rangeLength < 1) {
            return json(res, 400, { error: { status: 400, message: 'Invalid reorder range' } });
          }
          const moved = playlist.items.splice(rangeStart, rangeLength);
          let target = insertBefore;
          if (target > rangeStart) target -= rangeLength;
          target = Math.max(0, Math.min(playlist.items.length, target));
          playlist.items.splice(target, 0, ...moved);
        }
        return json(res, 200, { snapshot_id: bumpSnapshot(playlist) });
      }
    }

    return json(res, 404, { error: { status: 404, message: `No mock route for ${method} ${pathname}` } });
  }

  // Simulates the Spotify Accounts authorization page: validates the PKCE
  // request and immediately redirects back with an authorization code. Used by
  // the browser E2E suite; the verifier is checked at token exchange time.
  function handleAuthorize(res, url) {
    const params = url.searchParams;
    const redirectUri = params.get('redirect_uri') ?? '';
    if (params.get('client_id') !== state.clientId || params.get('response_type') !== 'code' || !redirectUri) {
      json(res, 400, { error: 'invalid_request', error_description: 'Invalid authorize request' });
      return;
    }
    if (params.get('code_challenge_method') !== 'S256' || !params.get('code_challenge') || !params.get('state')) {
      json(res, 400, { error: 'invalid_request', error_description: 'PKCE S256 challenge and state are required' });
      return;
    }
    state.pendingChallenge = params.get('code_challenge');
    state.expectedCode = DEFAULT_AUTH_CODE;
    const target = new URL(redirectUri);
    target.searchParams.set('code', DEFAULT_AUTH_CODE);
    target.searchParams.set('state', params.get('state'));
    res.writeHead(302, { Location: target.toString() });
    res.end();
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (req.method === 'POST' && url.pathname === '/__reset') {
        resetState();
        json(res, 200, { ok: true });
      } else if (req.method === 'POST' && url.pathname === '/api/token') {
        await handleToken(req, res);
      } else if (req.method === 'GET' && url.pathname === '/authorize') {
        handleAuthorize(res, url);
      } else {
        await handleApi(req, res, url);
      }
    } catch (error) {
      console.error('[mock-spotify] handler error:', error);
      if (!res.headersSent) json(res, 500, { error: { status: 500, message: 'Mock server error' } });
      else res.end();
    }
  });

  return {
    state,
    server,
    addPlaylist,
    getPlaylist: (id) => state.playlists.get(id),
    reset: resetState,
    failNext: (failure) => state.failures.push(failure),
    failToken: (failure) => state.tokenFailures.push(failure),
    resetRequests: () => {
      state.apiRequests.length = 0;
      state.tokenRequests.length = 0;
    },
  };
}

export async function startMockSpotify(options = {}) {
  const mock = createMockSpotify(options);
  const port = options.port ?? 0;
  await new Promise((resolve, reject) => {
    mock.server.once('error', reject);
    mock.server.listen(port, '127.0.0.1', resolve);
  });
  const address = mock.server.address();
  mock.url = `http://127.0.0.1:${address.port}`;
  mock.port = address.port;
  mock.close = () => new Promise((resolve) => mock.server.close(() => resolve()));
  return mock;
}

// Allow running standalone for manual poking: `node tests/mocks/spotify-server.mjs`
if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.MOCK_SPOTIFY_PORT || 8791);
  const mock = await startMockSpotify({
    port,
    clientId: process.env.SPOTIFY_CLIENT_ID || 'test-client-id',
    clientSecret: process.env.SPOTIFY_CLIENT_SECRET || '',
  });
  console.log(`[mock-spotify] listening on ${mock.url}`);
}
