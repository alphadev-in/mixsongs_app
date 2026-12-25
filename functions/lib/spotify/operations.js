"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SPOTIFY_OPERATIONS = void 0;
exports.runSpotifyOperation = runSpotifyOperation;
const zod_1 = require("zod");
const errors_1 = require("../utils/errors");
const validation_1 = require("../utils/validation");
const client_1 = require("./client");
const MAX_ADD_BATCH = 1000;
const MAX_REMOVE_BATCH = 1000;
const MAX_DEDUPE_SCAN = 2000;
const MAX_COVER_BYTES = 256 * 1024;
const booleanish = zod_1.z.boolean();
function intRange(min, max, fallback) {
    return zod_1.z.number().int().min(min).max(max).default(fallback);
}
const playlistIdParams = zod_1.z.object({ playlistId: validation_1.spotifyId });
const playlistFields = zod_1.z.object({
    playlistId: validation_1.spotifyId,
    name: zod_1.z.string().trim().min(1, 'Playlist name is required.').max(100, 'Spotify allows up to 100 characters.').optional(),
    description: zod_1.z.string().max(300, 'Spotify allows up to 300 characters.').optional(),
    public: booleanish.optional(),
    collaborative: booleanish.optional(),
});
function itemUri(entry) {
    const track = entry?.item ?? entry?.track ?? null;
    const uri = track?.uri ?? entry?.uri ?? null;
    if (!uri || typeof uri !== 'string')
        return null;
    return uri;
}
function isLocalEntry(entry) {
    const track = entry?.item ?? entry?.track ?? null;
    return Boolean(entry?.is_local || track?.is_local || (track?.uri || '').startsWith('spotify:local:'));
}
/** Fetch every entry of a playlist up to `maxItems` (100 per request). */
async function fetchAllPlaylistEntries(uid, playlistId, maxItems) {
    const entries = [];
    let total = 0;
    let offset = 0;
    let truncated = false;
    const pageSize = 100;
    for (;;) {
        const page = await (0, client_1.spotifyRequest)(uid, {
            path: `/playlists/${playlistId}/items`,
            query: { limit: pageSize, offset },
        });
        total = typeof page.total === 'number' ? page.total : total;
        const items = page.items ?? [];
        entries.push(...items);
        offset += items.length;
        if (items.length < pageSize || !page.next)
            break;
        if (entries.length >= maxItems) {
            truncated = total > entries.length;
            break;
        }
    }
    return { entries: entries.slice(0, maxItems), total, truncated };
}
async function loadPlaylist(uid, playlistId) {
    return (0, client_1.spotifyRequest)(uid, { path: `/playlists/${playlistId}` });
}
/** Owner or collaborator may change playlist items. */
async function assertCanEditItems(uid, playlistId) {
    const [me, playlist] = await Promise.all([(0, client_1.getSpotifyUserId)(uid), loadPlaylist(uid, playlistId)]);
    const isOwner = playlist.owner?.id === me;
    if (!isOwner && playlist.collaborative !== true) {
        throw new errors_1.AppError('forbidden', "You don't have permission to modify this playlist. Only its owner or a collaborator can change its tracks.");
    }
    return { me, playlist };
}
/** Only the owner may rename, re-describe, change visibility or replace the cover. */
async function assertOwner(uid, playlistId) {
    const [me, playlist] = await Promise.all([(0, client_1.getSpotifyUserId)(uid), loadPlaylist(uid, playlistId)]);
    if (playlist.owner?.id !== me) {
        throw new errors_1.AppError('forbidden', "Only the playlist's owner can change its details or cover image. You can still add, remove or reorder tracks if it is collaborative.");
    }
    return { me, playlist };
}
async function addUris(uid, playlistId, uris, position) {
    let snapshotId;
    for (let index = 0; index < uris.length; index += 100) {
        const chunk = uris.slice(index, index + 100);
        const body = { uris: chunk };
        if (index === 0 && typeof position === 'number')
            body.position = position;
        const result = await (0, client_1.spotifyRequest)(uid, {
            method: 'POST',
            path: `/playlists/${playlistId}/items`,
            body,
        });
        snapshotId = result?.snapshot_id ?? snapshotId;
    }
    return snapshotId ?? null;
}
async function removeUris(uid, playlistId, uris) {
    let snapshotId;
    for (let index = 0; index < uris.length; index += 100) {
        const chunk = uris.slice(index, index + 100);
        const result = await (0, client_1.spotifyRequest)(uid, {
            method: 'DELETE',
            path: `/playlists/${playlistId}/items`,
            body: { items: chunk.map((uri) => ({ uri })) },
        });
        snapshotId = result?.snapshot_id ?? snapshotId;
    }
    return snapshotId ?? null;
}
const OPERATIONS = {
    // ── Profile ────────────────────────────────────────────────
    async getMe({ uid }) {
        return (0, client_1.spotifyRequest)(uid, { path: '/me' });
    },
    // ── Playlists ──────────────────────────────────────────────
    async getMyPlaylists({ uid }, params) {
        const { limit, offset } = (0, validation_1.parseInput)(zod_1.z.object({ limit: intRange(1, 50, 50), offset: intRange(0, 100000, 0) }), params);
        return (0, client_1.spotifyRequest)(uid, { path: '/me/playlists', query: { limit, offset } });
    },
    async getPlaylist({ uid }, params) {
        const { playlistId } = (0, validation_1.parseInput)(playlistIdParams, params);
        return (0, client_1.spotifyRequest)(uid, { path: `/playlists/${playlistId}` });
    },
    async getPlaylistItems({ uid }, params) {
        const { playlistId, limit, offset } = (0, validation_1.parseInput)(zod_1.z.object({
            playlistId: validation_1.spotifyId,
            limit: intRange(1, 100, 100),
            offset: intRange(0, 100000, 0),
        }), params);
        return (0, client_1.spotifyRequest)(uid, { path: `/playlists/${playlistId}/items`, query: { limit, offset } });
    },
    async createPlaylist({ uid }, params) {
        const input = (0, validation_1.parseInput)(zod_1.z.object({
            name: zod_1.z.string().trim().min(1, 'Playlist name is required.').max(100, 'Spotify allows up to 100 characters.'),
            description: zod_1.z.string().max(300, 'Spotify allows up to 300 characters.').default(''),
            public: booleanish.default(false),
            collaborative: booleanish.default(false),
        }), params);
        if (input.collaborative && input.public) {
            throw new errors_1.AppError('invalid_request', 'Collaborative playlists must be private. Turn off "Public" to enable collaboration.');
        }
        return (0, client_1.spotifyRequest)(uid, {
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
        const input = (0, validation_1.parseInput)(playlistFields, params);
        const { playlist } = await assertOwner(uid, input.playlistId);
        const body = {};
        if (input.name !== undefined)
            body.name = input.name;
        if (input.description !== undefined)
            body.description = input.description;
        if (input.public !== undefined)
            body.public = input.public;
        if (input.collaborative !== undefined)
            body.collaborative = input.collaborative;
        if (Object.keys(body).length === 0) {
            throw new errors_1.AppError('invalid_request', 'Nothing to update.');
        }
        if (body.collaborative === true) {
            // Spotify rejects collaborative + public playlists (403), so collaboration forces private.
            if (body.public === true) {
                throw new errors_1.AppError('invalid_request', 'A collaborative playlist must be private. Turn off "Public" first.');
            }
            body.public = false;
        }
        else if (body.public === true && playlist.collaborative === true && body.collaborative !== false) {
            throw new errors_1.AppError('invalid_request', 'Turn off collaboration before making this playlist public.');
        }
        await (0, client_1.spotifyRequest)(uid, { method: 'PUT', path: `/playlists/${input.playlistId}`, body });
        return { ok: true };
    },
    async addPlaylistItems({ uid }, params) {
        const input = (0, validation_1.parseInput)(zod_1.z.object({
            playlistId: validation_1.spotifyId,
            uris: zod_1.z.array(validation_1.spotifyItemUri).min(1, 'Select at least one track.').max(MAX_ADD_BATCH),
            position: zod_1.z.number().int().min(0).optional(),
        }), params);
        await assertCanEditItems(uid, input.playlistId);
        const snapshotId = await addUris(uid, input.playlistId, input.uris, input.position);
        return { snapshotId, added: input.uris.length };
    },
    async removePlaylistItems({ uid }, params) {
        const input = (0, validation_1.parseInput)(zod_1.z.object({
            playlistId: validation_1.spotifyId,
            uris: zod_1.z.array(validation_1.spotifyItemUri).min(1, 'Select at least one track.').max(MAX_REMOVE_BATCH),
        }), params);
        await assertCanEditItems(uid, input.playlistId);
        const snapshotId = await removeUris(uid, input.playlistId, input.uris);
        return { snapshotId, removed: input.uris.length };
    },
    async reorderPlaylistItems({ uid }, params) {
        const input = (0, validation_1.parseInput)(zod_1.z.object({
            playlistId: validation_1.spotifyId,
            rangeStart: zod_1.z.number().int().min(0),
            insertBefore: zod_1.z.number().int().min(0),
            rangeLength: zod_1.z.number().int().min(1).max(100).default(1),
            snapshotId: zod_1.z.string().min(1).max(200).optional(),
        }), params);
        await assertCanEditItems(uid, input.playlistId);
        const body = {
            range_start: input.rangeStart,
            insert_before: input.insertBefore,
            range_length: input.rangeLength,
        };
        if (input.snapshotId)
            body.snapshot_id = input.snapshotId;
        const result = await (0, client_1.spotifyRequest)(uid, {
            method: 'PUT',
            path: `/playlists/${input.playlistId}/items`,
            body,
        });
        return { snapshotId: result?.snapshot_id ?? null };
    },
    async replacePlaylistItems({ uid }, params) {
        const input = (0, validation_1.parseInput)(zod_1.z.object({
            playlistId: validation_1.spotifyId,
            uris: zod_1.z.array(validation_1.spotifyItemUri).max(100, 'Spotify can replace at most 100 items per request.'),
        }), params);
        await assertCanEditItems(uid, input.playlistId);
        const result = await (0, client_1.spotifyRequest)(uid, {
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
        const { playlistId, maxItems } = (0, validation_1.parseInput)(zod_1.z.object({ playlistId: validation_1.spotifyId, maxItems: intRange(1, MAX_DEDUPE_SCAN, 1000) }), params);
        await assertCanEditItems(uid, playlistId);
        const scan = await fetchAllPlaylistEntries(uid, playlistId, maxItems);
        const current = scan.entries.map((entry) => ({
            uri: itemUri(entry),
            local: isLocalEntry(entry),
        }));
        const counts = new Map();
        for (const entry of current) {
            if (!entry.uri || entry.local)
                continue;
            counts.set(entry.uri, (counts.get(entry.uri) ?? 0) + 1);
        }
        const duplicateUris = [...counts.entries()].filter(([, count]) => count > 1).map(([uri]) => uri);
        const removedByUri = [];
        let snapshotId = null;
        let removedTotal = 0;
        for (const uri of duplicateUris) {
            const firstIndex = current.findIndex((entry) => entry.uri === uri);
            if (firstIndex < 0)
                continue;
            const duplicateCount = current.filter((entry) => entry.uri === uri).length;
            if (duplicateCount <= 1)
                continue;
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
        const { playlistId } = (0, validation_1.parseInput)(playlistIdParams, params);
        await (0, client_1.spotifyRequest)(uid, {
            method: 'PUT',
            path: '/me/library',
            query: { uris: `spotify:playlist:${playlistId}` },
        });
        return { ok: true, following: true };
    },
    async unfollowPlaylist({ uid }, params) {
        const { playlistId } = (0, validation_1.parseInput)(playlistIdParams, params);
        await (0, client_1.spotifyRequest)(uid, {
            method: 'DELETE',
            path: '/me/library',
            query: { uris: `spotify:playlist:${playlistId}` },
        });
        return { ok: true, following: false };
    },
    async getSavedPlaylists({ uid }, params) {
        const { playlistIds } = (0, validation_1.parseInput)(zod_1.z.object({ playlistIds: zod_1.z.array(validation_1.spotifyId).min(1).max(40) }), params);
        const result = await (0, client_1.spotifyRequest)(uid, {
            method: 'GET',
            path: '/me/library/contains',
            query: { uris: playlistIds.map((id) => `spotify:playlist:${id}`) },
        });
        return { saved: Array.isArray(result) ? result : [] };
    },
    async uploadPlaylistCover({ uid }, params) {
        const { playlistId, imageBase64 } = (0, validation_1.parseInput)(zod_1.z.object({
            playlistId: validation_1.spotifyId,
            imageBase64: zod_1.z
                .string()
                .min(100)
                .max(Math.ceil((MAX_COVER_BYTES * 4) / 3) + 16, 'Cover image is too large (max 256 KB).')
                .regex(/^[A-Za-z0-9+/]+={0,2}$/, 'Cover image must be base64-encoded JPEG data.'),
        }), params);
        if (Buffer.byteLength(imageBase64, 'base64') > MAX_COVER_BYTES) {
            throw new errors_1.AppError('invalid_request', 'Cover image is too large. Spotify accepts JPEG images up to 256 KB.');
        }
        await assertOwner(uid, playlistId);
        await (0, client_1.spotifyRequest)(uid, {
            method: 'PUT',
            path: `/playlists/${playlistId}/images`,
            rawBody: imageBase64,
            contentType: 'image/jpeg',
        });
        return { ok: true };
    },
    // ── Search & catalogue ─────────────────────────────────────
    async search({ uid }, params) {
        const { q, types, limit, offset } = (0, validation_1.parseInput)(zod_1.z.object({
            q: zod_1.z.string().trim().min(1, 'Enter a search term.').max(250, 'Search terms are limited to 250 characters.'),
            types: zod_1.z.array(zod_1.z.enum(['track', 'artist', 'album', 'playlist'])).min(1).max(4).default(['track']),
            limit: intRange(1, 10, 10),
            offset: intRange(0, 1000, 0),
        }), params);
        return (0, client_1.spotifyRequest)(uid, {
            path: '/search',
            query: { q, type: types.join(','), limit, offset },
        });
    },
    async getArtist({ uid }, params) {
        const { artistId } = (0, validation_1.parseInput)(zod_1.z.object({ artistId: validation_1.spotifyId }), params);
        return (0, client_1.spotifyRequest)(uid, { path: `/artists/${artistId}` });
    },
    async getArtists({ uid }, params) {
        const { ids } = (0, validation_1.parseInput)(zod_1.z.object({ ids: zod_1.z.array(validation_1.spotifyId).min(1).max(50) }), params);
        return (0, client_1.spotifyRequest)(uid, { path: '/artists', query: { ids: ids.join(',') } });
    },
    async getArtistAlbums({ uid }, params) {
        const { artistId, includeGroups, limit, offset } = (0, validation_1.parseInput)(zod_1.z.object({
            artistId: validation_1.spotifyId,
            includeGroups: zod_1.z.array(zod_1.z.enum(['album', 'single', 'appears_on', 'compilation'])).max(4).optional(),
            limit: intRange(1, 10, 10),
            offset: intRange(0, 1000, 0),
        }), params);
        return (0, client_1.spotifyRequest)(uid, {
            path: `/artists/${artistId}/albums`,
            query: {
                include_groups: includeGroups?.length ? includeGroups.join(',') : undefined,
                limit,
                offset,
            },
        });
    },
    async getAlbum({ uid }, params) {
        const { albumId } = (0, validation_1.parseInput)(zod_1.z.object({ albumId: validation_1.spotifyId }), params);
        return (0, client_1.spotifyRequest)(uid, { path: `/albums/${albumId}` });
    },
    async getAlbumTracks({ uid }, params) {
        const { albumId, limit, offset } = (0, validation_1.parseInput)(zod_1.z.object({ albumId: validation_1.spotifyId, limit: intRange(1, 50, 50), offset: intRange(0, 10000, 0) }), params);
        return (0, client_1.spotifyRequest)(uid, { path: `/albums/${albumId}/tracks`, query: { limit, offset } });
    },
    async getTracks({ uid }, params) {
        const { ids } = (0, validation_1.parseInput)(zod_1.z.object({ ids: zod_1.z.array(validation_1.spotifyId).min(1).max(100) }), params);
        return (0, client_1.spotifyRequest)(uid, { path: '/tracks', query: { ids: ids.join(',') } });
    },
};
async function runSpotifyOperation(uid, action, params) {
    if (!Object.prototype.hasOwnProperty.call(OPERATIONS, action)) {
        throw new errors_1.AppError('invalid_request', `Unsupported Spotify operation: ${String(action).slice(0, 60)}`);
    }
    return OPERATIONS[action]({ uid }, (params ?? {}));
}
exports.SPOTIFY_OPERATIONS = Object.freeze(Object.keys(OPERATIONS));
//# sourceMappingURL=operations.js.map