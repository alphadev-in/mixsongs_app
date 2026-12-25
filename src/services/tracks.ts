import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  Timestamp,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type { WorkspaceTrack } from '@/types/models';
import type { Track } from '@/types/spotify';

export function workspaceTrackRef(uid: string, trackId: string) {
  return doc(db, 'users', uid, 'tracks', trackId);
}

function mapTrackDoc(id: string, data: Record<string, unknown>): WorkspaceTrack {
  const album = (data.album as Record<string, unknown> | undefined) ?? {};
  return {
    id,
    spotifyTrackId: (data.spotifyTrackId as string) ?? id,
    uri: (data.uri as string | null) ?? null,
    name: (data.name as string) ?? 'Unknown track',
    artistNames: (data.artistNames as string) ?? 'Unknown artist',
    artists: Array.isArray(data.artists) ? (data.artists as WorkspaceTrack['artists']) : [],
    album: {
      id: (album.id as string | null) ?? null,
      name: (album.name as string) ?? 'Unknown album',
      image: (album.image as string | null) ?? null,
      releaseDate: (album.releaseDate as string | null) ?? null,
      releaseYear: typeof album.releaseYear === 'number' ? album.releaseYear : null,
    },
    durationMs: typeof data.durationMs === 'number' ? data.durationMs : 0,
    explicit: Boolean(data.explicit),
    popularity: typeof data.popularity === 'number' ? data.popularity : null,
    externalUrl: (data.externalUrl as string | null) ?? null,
    addedAt: (data.addedAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
    source: (data.source as string | null) ?? null,
  };
}

export function subscribeWorkspaceTracks(uid: string, onData: (tracks: WorkspaceTrack[]) => void, onError?: (error: Error) => void): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'tracks'), orderBy('addedAt', 'desc'), fsLimit(500));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((entry) => mapTrackDoc(entry.id, entry.data()))),
    (error) => onError?.(error),
  );
}

function trackPayload(track: Track, source: string, playlistIds: string[], addedAt: Timestamp) {
  const artists = (track.artists.length ? track.artists : [{ id: null, name: 'Unknown artist' }]).slice(0, 25).map((artist) => ({
    id: artist.id ?? null,
    name: (artist.name || 'Unknown artist').slice(0, 200),
  }));
  return {
    spotifyTrackId: track.id as string,
    uri: track.uri,
    name: track.name.slice(0, 300),
    artistNames: track.artistNames.slice(0, 500),
    artists,
    album: {
      id: track.album.id ?? null,
      name: track.album.name.slice(0, 300),
      image: track.album.image ?? null,
      releaseDate: track.album.releaseDate ?? null,
      releaseYear: track.album.releaseYear ?? null,
    },
    durationMs: Math.max(0, Math.floor(track.durationMs || 0)),
    explicit: Boolean(track.explicit),
    popularity: track.popularity,
    externalUrl: track.externalUrl,
    addedAt,
    source,
    playlistIds: playlistIds.slice(0, 200),
  };
}

/** Save (or refresh) a Spotify track in the workspace track library. */
export async function saveWorkspaceTrack(
  uid: string,
  track: Track,
  options: { source?: string; playlistId?: string | null } = {},
): Promise<'added' | 'updated'> {
  if (!track.id) throw new Error('Only Spotify tracks can be saved to the library.');
  const trackId = track.id;
  const ref = workspaceTrackRef(uid, trackId);
  const now = Timestamp.now();
  let outcome: 'added' | 'updated' = 'added';
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) {
      outcome = 'updated';
      const data = snap.data();
      const playlistIds = Array.isArray(data.playlistIds) ? [...(data.playlistIds as string[])] : [];
      if (options.playlistId && !playlistIds.includes(options.playlistId) && playlistIds.length < 200) playlistIds.push(options.playlistId);
      const addedAt = (data.addedAt as Timestamp | undefined) ?? now;
      tx.set(ref, trackPayload(track, options.source ?? (data.source as string) ?? 'manual', playlistIds, addedAt));
    } else {
      const playlistIds = options.playlistId ? [options.playlistId] : [];
      tx.set(ref, trackPayload(track, options.source ?? 'manual', playlistIds, now));
    }
  });
  return outcome;
}

/** Save multiple tracks (max 50 per call to stay well within batch limits). */
export async function saveWorkspaceTracks(uid: string, tracks: Track[], options: { source?: string; playlistId?: string | null } = {}): Promise<number> {
  const unique = new Map<string, Track>();
  for (const track of tracks) if (track.id) unique.set(track.id, track);
  let saved = 0;
  for (const track of [...unique.values()].slice(0, 50)) {
    await saveWorkspaceTrack(uid, track, options);
    saved += 1;
  }
  return saved;
}

export async function removeWorkspaceTrack(uid: string, trackId: string): Promise<void> {
  await deleteDoc(workspaceTrackRef(uid, trackId));
}

export async function clearWorkspaceTracks(uid: string, trackIds: string[]): Promise<void> {
  for (let i = 0; i < trackIds.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of trackIds.slice(i, i + 400)) batch.delete(workspaceTrackRef(uid, id));
    await batch.commit();
  }
}

/** One-off fetch (used by exports and the smart builder candidate pool). */
export async function fetchWorkspaceTracks(uid: string): Promise<WorkspaceTrack[]> {
  const snap = await getDocs(query(collection(db, 'users', uid, 'tracks'), orderBy('addedAt', 'desc'), fsLimit(500)));
  return snap.docs.map((entry) => mapTrackDoc(entry.id, entry.data()));
}

export { setDoc };
