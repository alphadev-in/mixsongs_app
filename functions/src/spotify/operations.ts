import { z } from 'zod';
import { AppError } from '../utils/errors';
import { parseInput, spotifyId, spotifyItemUri } from '../utils/validation';
import { getSpotifyUserId, spotifyRequest } from './client';

/**
 * Whitelisted Spotify Web API operations exposed through the `spotifyApi`
 * callable function. Endpoint paths and limits follow Spotify's current
 * (2026) Web API reference:
 *
 *   POST   /me/playlists                       (create playlist)
 *   GET    /me/playlists                       (limit 1-50)
 *   GET    /playlists/{id}                     (details)
 *   PUT    /playlists/{id}                     (change details)
 *   GET    /playlists/{id}/items               (limit 1-100)
 *   POST   /playlists/{id}/items               (add, max 100 per request)
 *   PUT    /playlists/{id}/items               (reorder / replace, max 100)
 *   DELETE /playlists/{id}/items               (remove, max 100 per request)
 *   GET    /playlists/{id}/images, PUT /playlists/{id}/images (ugc-image-upload)
 *   PUT    /me/library, DELETE /me/library     (follow / unfollow, max 40 URIs)
 *   GET    /me/library/contains                (max 40 URIs)
 *   GET    /search                             (limit 1-10 per type)
 *   GET    /artists/{id}, /artists?ids=        (limit 50)
 *   GET    /artists/{id}/albums                (limit 1-10)
 *   GET    /albums/{id}, /albums/{id}/tracks
 *   GET    /tracks?ids=                        (max 100 ids)
 *
 * Not available on Spotify's Personal tier (new apps): /artists/{id}/top-tracks
 * and /recommendations. MixSongs does not call them.
 */

type Params = Record<string, unknown>;
interface OperationContext {
  uid: string;
}
type Handler = (ctx: OperationContext, params: Params) => Promise<unknown>;

const MAX_ADD_BATCH = 1000;
const MAX_REMOVE_BATCH = 1000;
const MAX_DEDUPE_SCAN = 2000;
const MAX_COVER_BYTES = 256 * 1024;

const booleanish = z.boolean();

function intRange(min: number, max: number, fallback: number) {
  return z.number().int().min(min).max(max).default(fallback);
}

const playlistIdParams = z.object({ playlistId: spotifyId });

const playlistFields = z.object({
  playlistId: spotifyId,
  name: z.string().trim().min(1, 'Playlist name is required.').max(100, 'Spotify allows up to 100 characters.').optional(),
  description: z.string().max(300, 'Spotify allows up to 300 characters.').optional(),
  public: booleanish.optional(),
  collaborative: booleanish.optional(),
});

interface PlaylistPermissionInfo {
  id: string;
  name?: string;
  owner?: { id?: string; display_name?: string | null };
  collaborative?: boolean;
  public?: boolean | null;
  snapshot_id?: string;
}

interface PagedItems {
  items?: Array<{
    uri?: string | null;
    is_local?: boolean;
    item?: { uri?: string; name?: string; type?: string; is_local?: boolean } | null;
    track?: { uri?: string; name?: string; type?: string; is_local?: boolean } | null;
  }>;
  total?: number;
  next?: string | null;
}

interface SnapshotResponse {
  snapshot_id?: string;
}

function itemUri(entry: PagedItems['items'] extends Array<infer T> | undefined ? T : never): string | null {
  const track = entry?.item ?? entry?.track ?? null;
  const uri = track?.uri ?? entry?.uri ?? null;
  if (!uri || typeof uri !== 'string') return null;
  return uri;
}

function isLocalEntry(entry: { is_local?: boolean; item?: { is_local?: boolean; uri?: string } | null; track?: { is_local?: boolean; uri?: string } | null }): boolean {
  const track = entry?.item ?? entry?.track ?? null;
  return Boolean(entry?.is_local || track?.is_local || (track?.uri || '').startsWith('spotify:local:'));
}

/** Fetch every entry of a playlist up to `maxItems` (100 per request). */
async function fetchAllPlaylistEntries(uid: string, playlistId: string, maxItems: number) {
  const entries: NonNullable<PagedItems['items']> = [];
  let total = 0;
  let offset = 0;
  let truncated = false;
  const pageSize = 100;
  for (;;) {
    const page = await spotifyRequest<PagedItems>(uid, {
      path: `/playlists/${playlistId}/items`,
      query: { limit: pageSize, offset },
    });
    total = typeof page.total === 'number' ? page.total : total;
    const items = page.items ?? [];
    entries.push(...items);
    offset += items.length;
    if (items.length < pageSize || !page.next) break;
    if (entries.length >= maxItems) {
      truncated = total > entries.length;
      break;
    }
  }
  return { entries: entries.slice(0, maxItems), total, truncated };
}

async function loadPlaylist(uid: string, playlistId: string): Promise<PlaylistPermissionInfo> {
  return spotifyRequest<PlaylistPermissionInfo>(uid, { path: `/playlists/${playlistId}` });
}

/** Owner or collaborator may change playlist items. */
async function assertCanEditItems(uid: string, playlistId: string) {
  const [me, playlist] = await Promise.all([getSpotifyUserId(uid), loadPlaylist(uid, playlistId)]);
  const isOwner = playlist.owner?.id === me;
  if (!isOwner && playlist.collaborative !== true) {
    throw new AppError(
      'forbidden',
      "You don't have permission to modify this playlist. Only its owner or a collaborator can change its tracks.",
    );
  }
  return { me, playlist };
}

/** Only the owner may rename, re-describe, change visibility or replace the cover. */
async function assertOwner(uid: string, playlistId: string) {
  const [me, playlist] = await Promise.all([getSpotifyUserId(uid), loadPlaylist(uid, playlistId)]);
  if (playlist.owner?.id !== me) {
    throw new AppError(
      'forbidden',
      "Only the playlist's owner can change its details or cover image. You can still add, remove or reorder tracks if it is collaborative.",
    );
  }
  return { me, playlist };
}

async function addUris(uid: string, playlistId: string, uris: string[], position?: number) {
  let snapshotId: string | undefined;
  for (let index = 0; index < uris.length; index += 100) {
    const chunk = uris.slice(index, index + 100);
    const body: { uris: string[]; position?: number } = { uris: chunk };
    if (index === 0 && typeof position === 'number') body.position = position;
    const result = await spotifyRequest<SnapshotResponse>(uid, {
      method: 'POST',
      path: `/playlists/${playlistId}/items`,
      body,
    });
    snapshotId = result?.snapshot_id ?? snapshotId;
  }
  return snapshotId ?? null;
}

async function removeUris(uid: string, playlistId: string, uris: string[]) {
  let snapshotId: string | undefined;
  for (let index = 0; index < uris.length; index += 100) {
    const chunk = uris.slice(index, index + 100);
    const result = await spotifyRequest<SnapshotResponse>(uid, {
      method: 'DELETE',
      path: `/playlists/${playlistId}/items`,
      body: { items: chunk.map((uri) => ({ uri })) },
    });
    snapshotId = result?.snapshot_id ?? snapshotId;
  }
  return snapshotId ?? null;
}

const OPERATIONS: Record<string, Handler> = {
  // ── Profile ────────────────────────────────────────────────
  async getMe({ uid }) {
    return spotifyRequest(uid, { path: '/me' });
  },

  // ── Playlists ──────────────────────────────────────────────
  async getMyPlaylists({ uid }, params) {
    const { limit, offset } = parseInput(
      z.object({ limit: intRange(1, 50, 50), offset: intRange(0, 100000, 0) }),
      params,
    );
    return spotifyRequest(uid, { path: '/me/playlists', query: { limit, offset } });
  },

  async getPlaylist({ uid }, params) {
    const { playlistId } = parseInput(playlistIdParams, params);
    return spotifyRequest(uid, { path: `/playlists/${playlistId}` });
  },

  async getPlaylistItems({ uid }, params) {
    const { playlistId, limit, offset } = parseInput(
      z.object({
        playlistId: spotifyId,
        limit: intRange(1, 100, 100),
        offset: intRange(0, 100000, 0),
      }),
      params,
    );
    return spotifyRequest(uid, { path: `/playlists/${playlistId}/items`, query: { limit, offset } });
  },

  async createPlaylist({ uid }, params) {
    const input = parseInput(
      z.object({
        name: z.string().trim().min(1, 'Playlist name is required.').max(100, 'Spotify allows up to 100 characters.'),
        description: z.string().max(300, 'Spotify allows up to 300 characters.').default(''),
        public: booleanish.default(false),
        collaborative: booleanish.default(false),
      }),
      params,
    );
    if (input.collaborative && input.public) {
      throw new AppError('invalid_request', 'Collaborative playlists must be private. Turn off "Public" to enable collaboration.');
    }
    return spotifyRequest(uid, {
      method: 'POST',
      path: '/me/playlists',
      body: {
        name: input.name,
        description: input.description,
        public: input.public,
        collaborative: input.collaborative,
      },
    });
  },

  async updatePlaylist({ uid }, params) {
    const input = parseInput(playlistFields, params);
    const { playlist } = await assertOwner(uid, input.playlistId);

    const body: Record<string, unknown> = {};
    if (input.name !== undefined) body.name = input.name;
    if (input.description !== undefined) body.description = input.description;
    if (input.public !== undefined) body.public = input.public;
    if (input.collaborative !== undefined) body.collaborative = input.collaborative;

    if (Object.keys(body).length === 0) {
      throw new AppError('invalid_request', 'Nothing to update.');
    }
    if (body.collaborative === true) {
      // Spotify rejects collaborative + public playlists (403), so collaboration forces private.
      if (body.public === true) {
        throw new AppError('invalid_request', 'A collaborative playlist must be private. Turn off "Public" first.');
      }
      body.public = false;
    } else if (body.public === true && playlist.collaborative === true && body.collaborative !== false) {
      throw new AppError('invalid_request', 'Turn off collaboration before making this playlist public.');
    }

    await spotifyRequest(uid, { method: 'PUT', path: `/playlists/${input.playlistId}`, body });
    return { ok: true };
  },

  async addPlaylistItems({ uid }, params) {
    const input = parseInput(
      z.object({
        playlistId: spotifyId,
        uris: z.array(spotifyItemUri).min(1, 'Select at least one track.').max(MAX_ADD_BATCH),
        position: z.number().int().min(0).optional(),
      }),
      params,
    );
    await assertCanEditItems(uid, input.playlistId);
    const snapshotId = await addUris(uid, input.playlistId, input.uris, input.position);
    return { snapshotId, added: input.uris.length };
  },

  async removePlaylistItems({ uid }, params) {
    const input = parseInput(
      z.object({
        playlistId: spotifyId,
        uris: z.array(spotifyItemUri).min(1, 'Select at least one track.').max(MAX_REMOVE_BATCH),
      }),
      params,
    );
    await assertCanEditItems(uid, input.playlistId);
    const snapshotId = await removeUris(uid, input.playlistId, input.uris);
    return { snapshotId, removed: input.uris.length };
  },

  async reorderPlaylistItems({ uid }, params) {
    const input = parseInput(
      z.object({
        playlistId: spotifyId,
        rangeStart: z.number().int().min(0),
        insertBefore: z.number().int().min(0),
        rangeLength: z.number().int().min(1).max(100).default(1),
        snapshotId: z.string().min(1).max(200).optional(),
      }),
      params,
    );
    await assertCanEditItems(uid, input.playlistId);
    const body: Record<string, unknown> = {
      range_start: input.rangeStart,
      insert_before: input.insertBefore,
      range_length: input.rangeLength,
    };
    if (input.snapshotId) body.snapshot_id = input.snapshotId;
    const result = await spotifyRequest<SnapshotResponse>(uid, {
      method: 'PUT',
      path: `/playlists/${input.playlistId}/items`,
      body,
    });
    return { snapshotId: result?.snapshot_id ?? null };
  },

  async replacePlaylistItems({ uid }, params) {
    const input = parseInput(
      z.object({
        playlistId: spotifyId,
        uris: z.array(spotifyItemUri).max(100, 'Spotify can replace at most 100 items per request.'),
      }),
      params,
    );
    await assertCanEditItems(uid, input.playlistId);
    const result = await spotifyRequest<SnapshotResponse>(uid, {
      method: 'PUT',
      path: `/playlists/${input.playlistId}/items`,
      body: { uris: input.uris },
    });
    return { snapshotId: result?.snapshot_id ?? null, replaced: input.uris.length };
  },

  /**
   * Remove duplicate tracks while keeping the first occurrence in place.
   *
   * Spotify's Remove Playlist Items endpoint removes every occurrence of a URI,
   * so for each duplicated URI we remove all copies and re-insert one at the
   * index of its first occurrence (positions are tracked on a simulated list).
   * Local files cannot be removed by URI and are left untouched.
   */
  async dedupePlaylist({ uid }, params) {
    const { playlistId, maxItems } = parseInput(
      z.object({ playlistId: spotifyId, maxItems: intRange(1, MAX_DEDUPE_SCAN, 1000) }),
      params,
    );
    await assertCanEditItems(uid, playlistId);

    const scan = await fetchAllPlaylistEntries(uid, playlistId, maxItems);
    const current = scan.entries.map((entry) => ({
      uri: itemUri(entry),
      local: isLocalEntry(entry),
    }));

    const counts = new Map<string, number>();
    for (const entry of current) {
      if (!entry.uri || entry.local) continue;
      counts.set(entry.uri, (counts.get(entry.uri) ?? 0) + 1);
    }
    const duplicateUris = [...counts.entries()].filter(([, count]) => count > 1).map(([uri]) => uri);

    const removedByUri: Array<{ uri: string; removed: number }> = [];
    let snapshotId: string | null = null;
    let removedTotal = 0;

    for (const uri of duplicateUris) {
      const firstIndex = current.findIndex((entry) => entry.uri === uri);
      if (firstIndex < 0) continue;
      const duplicateCount = current.filter((entry) => entry.uri === uri).length;
      if (duplicateCount <= 1) continue;

      // Remove every occurrence, then re-insert a single copy at the first index.
      snapshotId = (await removeUris(uid, playlistId, [uri])) ?? snapshotId;
      snapshotId = (await addUris(uid, playlistId, [uri], firstIndex)) ?? snapshotId;

      const next = current.filter((entry) => entry.uri !== uri);
      next.splice(firstIndex, 0, { uri, local: false });
      current.length = 0;
      current.push(...next);

      const removed = duplicateCount - 1;
      removedTotal += removed;
      removedByUri.push({ uri, removed });
    }

    return {
      removed: removedTotal,
      duplicates: removedByUri,
      scanned: scan.entries.length,
      total: scan.total,
      truncated: scan.truncated,
      snapshotId,
    };
  },

  async followPlaylist({ uid }, params) {
    const { playlistId } = parseInput(playlistIdParams, params);
    await spotifyRequest(uid, {
      method: 'PUT',
      path: '/me/library',
      query: { uris: `spotify:playlist:${playlistId}` },
    });
    return { ok: true, following: true };
  },

  async unfollowPlaylist({ uid }, params) {
    const { playlistId } = parseInput(playlistIdParams, params);
    await spotifyRequest(uid, {
      method: 'DELETE',
      path: '/me/library',
      query: { uris: `spotify:playlist:${playlistId}` },
    });
    return { ok: true, following: false };
  },

  async getSavedPlaylists({ uid }, params) {
    const { playlistIds } = parseInput(z.object({ playlistIds: z.array(spotifyId).min(1).max(40) }), params);
    const result = await spotifyRequest<boolean[]>(uid, {
      method: 'GET',
      path: '/me/library/contains',
      query: { uris: playlistIds.map((id) => `spotify:playlist:${id}`) },
    });
    return { saved: Array.isArray(result) ? result : [] };
  },

  async uploadPlaylistCover({ uid }, params) {
    const { playlistId, imageBase64 } = parseInput(
      z.object({
        playlistId: spotifyId,
        imageBase64: z
          .string()
          .min(100)
          .max(Math.ceil((MAX_COVER_BYTES * 4) / 3) + 16, 'Cover image is too large (max 256 KB).')
          .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Cover image must be base64-encoded JPEG data.'),
      }),
      params,
    );
    if (Buffer.byteLength(imageBase64, 'base64') > MAX_COVER_BYTES) {
      throw new AppError('invalid_request', 'Cover image is too large. Spotify accepts JPEG images up to 256 KB.');
    }
    await assertOwner(uid, playlistId);
    await spotifyRequest(uid, {
      method: 'PUT',
      path: `/playlists/${playlistId}/images`,
      rawBody: imageBase64,
      contentType: 'image/jpeg',
    });
    return { ok: true };
  },

  // ── Search & catalogue ─────────────────────────────────────
  async search({ uid }, params) {
    const { q, types, limit, offset } = parseInput(
      z.object({
        q: z.string().trim().min(1, 'Enter a search term.').max(250, 'Search terms are limited to 250 characters.'),
        types: z.array(z.enum(['track', 'artist', 'album', 'playlist'])).min(1).max(4).default(['track']),
        limit: intRange(1, 10, 10),
        offset: intRange(0, 1000, 0),
      }),
      params,
    );
    return spotifyRequest(uid, {
      path: '/search',
      query: { q, type: types.join(','), limit, offset },
    });
  },

  async getArtist({ uid }, params) {
    const { artistId } = parseInput(z.object({ artistId: spotifyId }), params);
    return spotifyRequest(uid, { path: `/artists/${artistId}` });
  },

  async getArtists({ uid }, params) {
    const { ids } = parseInput(z.object({ ids: z.array(spotifyId).min(1).max(50) }), params);
    return spotifyRequest(uid, { path: '/artists', query: { ids: ids.join(',') } });
  },

  async getArtistAlbums({ uid }, params) {
    const { artistId, includeGroups, limit, offset } = parseInput(
      z.object({
        artistId: spotifyId,
        includeGroups: z.array(z.enum(['album', 'single', 'appears_on', 'compilation'])).max(4).optional(),
        limit: intRange(1, 10, 10),
        offset: intRange(0, 1000, 0),
      }),
      params,
    );
    return spotifyRequest(uid, {
      path: `/artists/${artistId}/albums`,
      query: {
        include_groups: includeGroups?.length ? includeGroups.join(',') : undefined,
        limit,
        offset,
      },
    });
  },

  async getAlbum({ uid }, params) {
    const { albumId } = parseInput(z.object({ albumId: spotifyId }), params);
    return spotifyRequest(uid, { path: `/albums/${albumId}` });
  },

  async getAlbumTracks({ uid }, params) {
    const { albumId, limit, offset } = parseInput(
      z.object({ albumId: spotifyId, limit: intRange(1, 50, 50), offset: intRange(0, 10000, 0) }),
      params,
    );
    return spotifyRequest(uid, { path: `/albums/${albumId}/tracks`, query: { limit, offset } });
  },

  async getTracks({ uid }, params) {
    const { ids } = parseInput(z.object({ ids: z.array(spotifyId).min(1).max(100) }), params);
    return spotifyRequest(uid, { path: '/tracks', query: { ids: ids.join(',') } });
  },
};

export async function runSpotifyOperation(uid: string, action: string, params: unknown): Promise<unknown> {
  if (!Object.prototype.hasOwnProperty.call(OPERATIONS, action)) {
    throw new AppError('invalid_request', `Unsupported Spotify operation: ${String(action).slice(0, 60)}`);
  }
  return OPERATIONS[action]({ uid }, (params ?? {}) as Params);
}

export const SPOTIFY_OPERATIONS = Object.freeze(Object.keys(OPERATIONS));
