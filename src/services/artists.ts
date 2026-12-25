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
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import type { WorkspaceArtist } from '@/types/models';
import type { Artist } from '@/types/spotify';

export function artistRef(uid: string, artistId: string) {
  return doc(db, 'users', uid, 'artists', artistId);
}

export function artistsQuery(uid: string) {
  return query(collection(db, 'users', uid, 'artists'), orderBy('name'), fsLimit(500));
}

export function subscribeArtists(uid: string, onData: (artists: WorkspaceArtist[]) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    artistsQuery(uid),
    (snap) => {
      onData(
        snap.docs.map((entry) => {
          const data = entry.data();
          return {
            id: entry.id,
            spotifyArtistId: data.spotifyArtistId ?? entry.id,
            name: data.name ?? 'Unknown artist',
            image: data.image ?? null,
            genres: Array.isArray(data.genres) ? data.genres : [],
            followers: typeof data.followers === 'number' ? data.followers : null,
            popularity: typeof data.popularity === 'number' ? data.popularity : null,
            externalUrl: data.externalUrl ?? null,
            addedAt: data.addedAt?.toDate?.() ?? null,
            updatedAt: data.updatedAt?.toDate?.() ?? null,
          };
        }),
      );
    },
    (error) => onError?.(error),
  );
}

/** Add a Spotify artist to the workspace (or refresh its cached metadata). */
export async function addWorkspaceArtist(uid: string, artist: Artist, notes?: string): Promise<void> {
  const ref = artistRef(uid, artist.id);
  const now = Timestamp.now();
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const payload: Record<string, unknown> = {
      spotifyArtistId: artist.id,
      name: artist.name,
      image: artist.image,
      genres: artist.genres,
      followers: artist.followers,
      popularity: artist.popularity,
      externalUrl: artist.externalUrl,
      updatedAt: now,
    };
    if (snap.exists()) {
      if (notes !== undefined) payload.notes = notes;
      tx.update(ref, payload);
    } else {
      payload.addedAt = now;
      if (notes !== undefined) payload.notes = notes;
      tx.set(ref, payload);
    }
  });
}

export async function updateWorkspaceArtist(uid: string, artistId: string, updates: { notes?: string | null }): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: Timestamp.now() };
  if (updates.notes !== undefined) payload.notes = updates.notes || '';
  await updateDoc(artistRef(uid, artistId), payload);
}

export async function removeWorkspaceArtist(uid: string, artistId: string): Promise<void> {
  await deleteDoc(artistRef(uid, artistId));
}
