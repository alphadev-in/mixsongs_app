import {
  collection,
  deleteDoc,
  doc,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type { WorkspacePlaylist } from '@/types/models';
import type { PlaylistDetails } from '@/types/spotify';

export function workspacePlaylistRef(uid: string, playlistId: string) {
  return doc(db, 'users', uid, 'playlists', playlistId);
}

export function subscribeWorkspacePlaylists(uid: string, onData: (playlists: WorkspacePlaylist[]) => void, onError?: (error: Error) => void): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'playlists'), orderBy('updatedAt', 'desc'), fsLimit(300));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((entry) => {
          const data = entry.data();
          return {
            id: entry.id,
            spotifyPlaylistId: data.spotifyPlaylistId ?? entry.id,
            name: data.name ?? 'Untitled playlist',
            description: data.description ?? '',
            coverImage: data.coverImage ?? null,
            ownerId: data.ownerId ?? null,
            ownerName: data.ownerName ?? null,
            artistId: data.artistId ?? null,
            public: typeof data.public === 'boolean' ? data.public : null,
            collaborative: Boolean(data.collaborative),
            trackCount: typeof data.trackCount === 'number' ? data.trackCount : 0,
            isOwned: Boolean(data.isOwned),
            snapshotId: data.snapshotId ?? null,
            source: data.source ?? null,
            createdAt: data.createdAt?.toDate?.() ?? null,
            updatedAt: data.updatedAt?.toDate?.() ?? null,
            lastSyncedAt: data.lastSyncedAt?.toDate?.() ?? null,
          };
        }),
      );
    },
    (error) => onError?.(error),
  );
}

export interface PlaylistCacheInput {
  spotifyPlaylistId: string;
  name: string;
  description: string;
  coverImage: string | null;
  ownerId: string | null;
  ownerName: string | null;
  artistId?: string | null;
  public: boolean | null;
  collaborative: boolean;
  trackCount: number;
  isOwned: boolean;
  snapshotId: string | null;
  source?: string | null;
}

function cleanCache(input: PlaylistCacheInput): Record<string, unknown> {
  return {
    spotifyPlaylistId: input.spotifyPlaylistId,
    name: input.name.slice(0, 200) || 'Untitled playlist',
    description: (input.description ?? '').slice(0, 1000),
    coverImage: input.coverImage,
    ownerId: input.ownerId,
    ownerName: input.ownerName,
    artistId: input.artistId ?? null,
    public: input.public,
    collaborative: input.collaborative,
    trackCount: Math.max(0, Math.floor(input.trackCount)),
    isOwned: input.isOwned,
    snapshotId: input.snapshotId,
    source: input.source ?? null,
  };
}

/**
 * Create or refresh the workspace cache entry for a Spotify playlist.
 * Uses a transaction so the original `createdAt` and `artistId` link survive
 * re-syncs. Fields are kept within the limits enforced by firestore.rules.
 */
export async function upsertWorkspacePlaylist(uid: string, input: PlaylistCacheInput, options: { artistId?: string | null } = {}): Promise<void> {
  const ref = workspacePlaylistRef(uid, input.spotifyPlaylistId);
  const now = Timestamp.now();
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const cache = cleanCache(input);
    if (snap.exists()) {
      const existing = snap.data();
      const payload: Record<string, unknown> = { ...cache, updatedAt: now, lastSyncedAt: now };
      // Preserve the artist link unless explicitly changed.
      payload.artistId = options.artistId !== undefined ? options.artistId : (existing.artistId ?? input.artistId ?? null);
      // createdAt must remain a timestamp; keep existing value.
      delete payload.createdAt;
      tx.update(ref, payload);
    } else {
      tx.set(ref, { ...cache, createdAt: now, updatedAt: now, lastSyncedAt: now });
    }
  });
}

/** Link or unlink a managed artist to a playlist. */
export async function setPlaylistArtist(uid: string, playlistId: string, artistId: string | null): Promise<void> {
  const ref = workspacePlaylistRef(uid, playlistId);
  await setDoc(ref, { artistId, updatedAt: Timestamp.now() }, { merge: true });
}

/** Remove the playlist from the MixSongs workspace (does not touch Spotify). */
export async function removeWorkspacePlaylist(uid: string, playlistId: string): Promise<void> {
  await deleteDoc(workspacePlaylistRef(uid, playlistId));
}

/** Build cache input from live Spotify playlist details. */
export function cacheInputFromDetails(details: PlaylistDetails, source = 'spotify'): PlaylistCacheInput {
  return {
    spotifyPlaylistId: details.id,
    name: details.name,
    description: details.description,
    coverImage: details.coverImage,
    ownerId: details.ownerId,
    ownerName: details.ownerName,
    public: details.public,
    collaborative: details.collaborative,
    trackCount: details.trackCount,
    isOwned: details.isOwned,
    snapshotId: details.snapshotId,
    source,
  };
}
