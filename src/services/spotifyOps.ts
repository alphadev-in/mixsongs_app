import { callSpotify } from '@/spotify/api';
import {
  normalizeArtist,
  normalizeArtistAlbumsPage,
  normalizeArtistPage,
  normalizePlaylistDetails,
  normalizePlaylistItemsPage,
  normalizePlaylistPage,
  normalizeTrack,
  normalizeTrackPage,
  type Raw,
} from '@/spotify/normalize';
import { logActivity, toActivityTrackRefs } from '@/services/activity';
import { cacheInputFromDetails, upsertWorkspacePlaylist } from '@/services/playlists';
import { useAuthStore } from '@/store/authStore';
import type {
  AlbumSummary,
  Artist,
  ArtistAlbumsPage,
  PlaylistDetails,
  PlaylistItem,
  PlaylistItemsPage,
  PlaylistPage,
  Track,
  TrackPage,
} from '@/types/spotify';
import type { WorkspacePlaylist } from '@/types/models';

function currentSpotifyUserId(): string | null {
  return useAuthStore.getState().connection.spotifyUserId ?? null;
}

// ── Queries ────────────────────────────────────────────────────────────────

export async function fetchMyPlaylists(limit = 50, offset = 0): Promise<PlaylistPage> {
  const raw = await callSpotify<Raw>('getMyPlaylists', { limit, offset });
  return normalizePlaylistPage(raw, currentSpotifyUserId());
}

export async function fetchPlaylistDetails(playlistId: string): Promise<PlaylistDetails> {
  const raw = await callSpotify<Raw>('getPlaylist', { playlistId });
  return normalizePlaylistDetails(raw, currentSpotifyUserId());
}

export async function fetchPlaylistItemsPage(playlistId: string, limit = 100, offset = 0): Promise<PlaylistItemsPage> {
  const raw = await callSpotify<Raw>('getPlaylistItems', { playlistId, limit, offset });
  return normalizePlaylistItemsPage(raw, offset);
}

/**
 * Fetch every item of a playlist, 100 at a time, up to `maxItems`.
 * `truncated` is true when the playlist has more items than were loaded.
 */
export async function fetchAllPlaylistItems(
  playlistId: string,
  maxItems = 1000,
  onProgress?: (loaded: number, total: number) => void,
): Promise<{ items: PlaylistItem[]; total: number; truncated: boolean }> {
  const items: PlaylistItem[] = [];
  let total = 0;
  let offset = 0;
  for (;;) {
    const page = await fetchPlaylistItemsPage(playlistId, 100, offset);
    total = Math.max(total, page.total);
    items.push(...page.items);
    offset += page.items.length;
    onProgress?.(items.length, Math.max(total, items.length));
    if (page.items.length === 0) break;
    if (offset >= maxItems) break;
    if (page.next === null && page.items.length < 100) break;
    if (total > 0 && offset >= total) break;
  }
  const truncated = total > items.length;
  return { items: items.slice(0, maxItems), total: Math.max(total, items.length), truncated };
}

export async function searchTracks(query: string, limit = 10): Promise<Track[]> {
  const raw = await callSpotify<Raw>('search', { q: query, types: ['track'], limit });
  const tracks = Array.isArray(raw?.tracks?.items) ? raw.tracks.items : [];
  return tracks.map((item: Raw) => normalizeTrack(item));
}

export async function searchArtists(query: string, limit = 10): Promise<Artist[]> {
  const raw = await callSpotify<Raw>('search', { q: query, types: ['artist'], limit });
  return normalizeArtistPage({ artists: raw?.artists }).items;
}

export async function fetchTrackById(trackId: string): Promise<Track | null> {
  const raw = await callSpotify<Raw>('getTracks', { ids: [trackId] });
  const list = Array.isArray(raw?.tracks) ? raw.tracks : Array.isArray(raw) ? raw : [];
  return list[0] ? normalizeTrack(list[0]) : null;
}

export async function fetchTracksByIds(trackIds: string[]): Promise<Track[]> {
  const unique = [...new Set(trackIds)].slice(0, 100);
  if (unique.length === 0) return [];
  const raw = await callSpotify<Raw>('getTracks', { ids: unique });
  const list = Array.isArray(raw?.tracks) ? raw.tracks : Array.isArray(raw) ? raw : [];
  return list.filter(Boolean).map((item: Raw) => normalizeTrack(item));
}

export async function fetchArtist(artistId: string): Promise<Artist> {
  const raw = await callSpotify<Raw>('getArtist', { artistId });
  return normalizeArtist(raw);
}

export async function fetchArtistAlbums(artistId: string, limit = 10, offset = 0, includeGroups: string[] = ['album', 'single']): Promise<ArtistAlbumsPage> {
  const raw = await callSpotify<Raw>('getArtistAlbums', { artistId, limit, offset, includeGroups });
  return normalizeArtistAlbumsPage(raw);
}

export async function fetchAlbumTracks(albumId: string, limit = 50, offset = 0): Promise<TrackPage> {
  const raw = await callSpotify<Raw>('getAlbumTracks', { albumId, limit, offset });
  return normalizeTrackPage(raw, limit, offset);
}

export async function searchAlbums(query: string, limit = 10): Promise<AlbumSummary[]> {
  const raw = await callSpotify<Raw>('search', { q: query, types: ['album'], limit });
  const items = Array.isArray(raw?.albums?.items) ? raw.albums.items : [];
  // Normalise via the artist-albums page shape.
  return normalizeArtistAlbumsPage({ items }).items;
}

// ── Workspace sync helpers ─────────────────────────────────────────────────

/** Fetch live playlist details and refresh the workspace cache entry. */
export async function syncPlaylistToWorkspace(uid: string, playlistId: string, options: { source?: string; silent?: boolean } = {}): Promise<PlaylistDetails> {
  const details = await fetchPlaylistDetails(playlistId);
  await upsertWorkspacePlaylist(uid, cacheInputFromDetails(details, options.source ?? 'spotify'));
  if (!options.silent) {
    await logActivity(uid, {
      action: 'playlist.synced',
      category: 'playlist',
      title: `Synced "${details.name}" to workspace`,
      description: `${details.trackCount} tracks · ${details.isOwned ? 'owned by you' : `owned by ${details.ownerName}`}`,
      playlistId: details.id,
      playlistName: details.name,
      entityId: details.id,
      entityType: 'playlist',
      metadata: { trackCount: details.trackCount },
    });
  }
  return details;
}

/** Quietly refresh cached metadata after a mutation (never throws). */
export async function refreshWorkspaceCache(uid: string, playlistId: string): Promise<void> {
  try {
    const details = await fetchPlaylistDetails(playlistId);
    await upsertWorkspacePlaylist(uid, cacheInputFromDetails(details));
  } catch (error) {
    console.warn('[mixsongs] Could not refresh workspace playlist cache:', error);
  }
}

export interface CreatePlaylistInput {
  name: string;
  description: string;
  public: boolean;
  collaborative: boolean;
}

/** Create a playlist in Spotify, optionally seed it with tracks, cache it and log it. */
export async function createSpotifyPlaylist(
  uid: string,
  input: CreatePlaylistInput,
  options: { tracks?: Track[]; source?: string } = {},
): Promise<PlaylistDetails> {
  const raw = await callSpotify<Raw>('createPlaylist', {
    name: input.name.trim(),
    description: input.description.trim(),
    public: input.public,
    collaborative: input.collaborative,
  });
  const playlistId = typeof raw?.id === 'string' ? raw.id : '';
  if (!playlistId) throw new Error('Spotify did not return the new playlist. Please check your library.');

  const tracks = (options.tracks ?? []).filter((track) => Boolean(track.uri) && !track.isLocal);
  let added = 0;
  for (let index = 0; index < tracks.length; index += 100) {
    const chunk = tracks.slice(index, index + 100);
    await callSpotify('addPlaylistItems', { playlistId, uris: chunk.map((track) => track.uri) });
    added += chunk.length;
  }

  let details: PlaylistDetails;
  try {
    details = await fetchPlaylistDetails(playlistId);
  } catch {
    details = {
      id: playlistId,
      name: input.name.trim(),
      description: input.description.trim(),
      coverImage: null,
      ownerId: currentSpotifyUserId() ?? '',
      ownerName: useAuthStore.getState().connection.displayName ?? 'You',
      public: input.public,
      collaborative: input.collaborative,
      trackCount: added,
      snapshotId: typeof raw?.snapshot_id === 'string' ? raw.snapshot_id : null,
      externalUrl: `https://open.spotify.com/playlist/${playlistId}`,
      uri: `spotify:playlist:${playlistId}`,
      isOwned: true,
      followers: null,
    };
  }
  await upsertWorkspacePlaylist(uid, cacheInputFromDetails(details, options.source ?? 'mixsongs'));
  await logActivity(uid, {
    action: 'playlist.created',
    category: 'playlist',
    title: `Created playlist "${details.name}"`,
    description: added > 0 ? `Started with ${added} ${added === 1 ? 'track' : 'tracks'}.` : 'Empty playlist created.',
    playlistId: details.id,
    playlistName: details.name,
    entityId: details.id,
    entityType: 'playlist',
    metadata: { trackCount: details.trackCount, addedCount: added, tracks: toActivityTrackRefs(tracks) },
  });
  return details;
}

/** Append tracks to an existing Spotify playlist, refresh cache and log it. */
export async function addTracksToSpotifyPlaylist(
  uid: string,
  playlist: { id: string; name: string },
  tracks: Track[],
): Promise<number> {
  const uris: string[] = [];
  const used: Track[] = [];
  for (const track of tracks) {
    if (!track.uri || track.isLocal) continue;
    uris.push(track.uri);
    used.push(track);
  }
  if (uris.length === 0) throw new Error('None of the selected tracks can be added to a Spotify playlist.');
  for (let index = 0; index < uris.length; index += 100) {
    await callSpotify('addPlaylistItems', { playlistId: playlist.id, uris: uris.slice(index, index + 100) });
  }
  await refreshWorkspaceCache(uid, playlist.id);
  await logActivity(uid, {
    action: 'track.added',
    category: 'track',
    title: `Added ${used.length} ${used.length === 1 ? 'track' : 'tracks'} to "${playlist.name}"`,
    description: used.length <= 3 ? used.map((track) => `${track.name} — ${track.artistNames}`).join('; ') : undefined,
    playlistId: playlist.id,
    playlistName: playlist.name,
    entityId: playlist.id,
    entityType: 'playlist',
    metadata: { count: used.length, tracks: toActivityTrackRefs(used) },
  });
  return used.length;
}

/** Remove every occurrence of the selected tracks (Spotify removes by URI). */
export async function removeTracksFromSpotifyPlaylist(
  uid: string,
  playlist: { id: string; name: string },
  tracks: Track[],
): Promise<{ removedUris: number; skippedLocal: number }> {
  const uris = [...new Set(tracks.map((track) => track.uri).filter((uri): uri is string => typeof uri === 'string' && uri.length > 0 && !uri.startsWith('spotify:local:')))];
  const skippedLocal = tracks.filter((track) => track.isLocal || !track.uri).length;
  if (uris.length === 0) throw new Error('Local files cannot be removed through the Spotify API.');
  for (let index = 0; index < uris.length; index += 100) {
    await callSpotify('removePlaylistItems', { playlistId: playlist.id, uris: uris.slice(index, index + 100) });
  }
  await refreshWorkspaceCache(uid, playlist.id);
  const removedTracks = tracks.filter((track) => track.uri && uris.includes(track.uri));
  await logActivity(uid, {
    action: 'track.removed',
    category: 'track',
    title: `Removed ${removedTracks.length} ${removedTracks.length === 1 ? 'track' : 'tracks'} from "${playlist.name}"`,
    description: removedTracks.length <= 3 ? removedTracks.map((track) => `${track.name} — ${track.artistNames}`).join('; ') : undefined,
    playlistId: playlist.id,
    playlistName: playlist.name,
    entityId: playlist.id,
    entityType: 'playlist',
    metadata: { count: removedTracks.length, tracks: toActivityTrackRefs(removedTracks) },
  });
  return { removedUris: uris.length, skippedLocal };
}

/** Follow (save) a playlist to the user's Spotify library. */
export async function followSpotifyPlaylist(uid: string, playlist: { id: string; name: string }): Promise<void> {
  await callSpotify('followPlaylist', { playlistId: playlist.id });
  await refreshWorkspaceCache(uid, playlist.id);
  await logActivity(uid, {
    action: 'playlist.followed',
    category: 'playlist',
    title: `Saved "${playlist.name}" to your Spotify library`,
    playlistId: playlist.id,
    playlistName: playlist.name,
    entityId: playlist.id,
    entityType: 'playlist',
    metadata: {},
  });
}

/** Unfollow (remove from library) a playlist. Spotify has no playlist delete endpoint. */
export async function unfollowSpotifyPlaylist(uid: string, playlist: { id: string; name: string }): Promise<void> {
  await callSpotify('unfollowPlaylist', { playlistId: playlist.id });
  await logActivity(uid, {
    action: 'playlist.unfollowed',
    category: 'playlist',
    title: `Removed "${playlist.name}" from your Spotify library`,
    description: 'The playlist still exists on Spotify — the API does not allow deleting playlists.',
    playlistId: playlist.id,
    playlistName: playlist.name,
    entityId: playlist.id,
    entityType: 'playlist',
    metadata: {},
  });
}

/** Remove duplicates in a playlist while keeping the first occurrence in place. */
export async function dedupeSpotifyPlaylist(
  uid: string,
  playlist: { id: string; name: string },
  maxItems = 1000,
): Promise<{ removed: number; scanned: number; truncated: boolean; duplicates: Array<{ uri: string; removed: number }> }> {
  const result = await callSpotify<{ removed: number; scanned: number; truncated: boolean; duplicates: Array<{ uri: string; removed: number }> }>(
    'dedupePlaylist',
    { playlistId: playlist.id, maxItems },
  );
  await refreshWorkspaceCache(uid, playlist.id);
  await logActivity(uid, {
    action: 'playlist.deduped',
    category: 'playlist',
    title: `Removed ${result.removed} duplicate ${result.removed === 1 ? 'track' : 'tracks'} from "${playlist.name}"`,
    description: result.truncated ? `Scanned the first ${result.scanned} tracks only.` : `Scanned ${result.scanned} tracks.`,
    playlistId: playlist.id,
    playlistName: playlist.name,
    entityId: playlist.id,
    entityType: 'playlist',
    metadata: { removed: result.removed, scanned: result.scanned, truncated: result.truncated },
  });
  return result;
}

/** Convert a workspace playlist to a lightweight {id, name} reference. */
export function playlistRef(playlist: Pick<WorkspacePlaylist, 'spotifyPlaylistId' | 'name'>): { id: string; name: string } {
  return { id: playlist.spotifyPlaylistId, name: playlist.name };
}

export type { Raw };
