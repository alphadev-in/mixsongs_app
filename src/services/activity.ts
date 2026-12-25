import {
  addDoc,
  collection,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import { useAuthStore } from '@/store/authStore';
import type { ActivityCategory, ActivityItem, ActivityTrackRef } from '@/types/models';

export function activityCollection(uid: string) {
  return collection(db, 'users', uid, 'activity');
}

export interface LogActivityInput {
  action: string;
  category: ActivityCategory;
  title: string;
  description?: string | null;
  playlistId?: string | null;
  playlistName?: string | null;
  trackId?: string | null;
  entityId?: string | null;
  entityType?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Append an activity entry. Skips writing when the user disabled activity
 * logging in Settings. Never throws into UI flows: a failed log must not fail
 * the action the user performed.
 */
export async function logActivity(uid: string, input: LogActivityInput): Promise<void> {
  if (!useAuthStore.getState().preferences.activityLogging) return;
  try {
    const metadata: Record<string, unknown> = {};
    // Firestore rejects undefined; keep metadata JSON-safe and reasonably small.
    for (const [key, value] of Object.entries(input.metadata ?? {})) {
      if (value !== undefined) metadata[key] = value;
    }
    await addDoc(activityCollection(uid), {
      action: input.action.slice(0, 60),
      category: input.category,
      title: input.title.slice(0, 300),
      description: input.description ? input.description.slice(0, 600) : null,
      playlistId: input.playlistId ?? null,
      playlistName: input.playlistName ? input.playlistName.slice(0, 200) : null,
      trackId: input.trackId ?? null,
      entityId: input.entityId ?? null,
      entityType: input.entityType ?? null,
      timestamp: serverTimestamp(),
      metadata,
    });
  } catch (error) {
    console.warn('[mixsongs] Could not write activity entry:', error);
  }
}

/** Map tracks to the compact refs stored in activity metadata. */
export function toActivityTrackRefs(tracks: Array<{ id: string | null; name: string; artistNames: string }>): ActivityTrackRef[] {
  return tracks.slice(0, 40).map((track) => ({
    id: track.id ?? track.name,
    name: track.name,
    artist: track.artistNames,
  }));
}

export function subscribeActivity(uid: string, onData: (items: ActivityItem[]) => void, onError?: (error: Error) => void, max = 500): Unsubscribe {
  const q = query(activityCollection(uid), orderBy('timestamp', 'desc'), fsLimit(max));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((entry) => {
          const data = entry.data();
          return {
            id: entry.id,
            action: data.action ?? 'unknown',
            category: (data.category ?? 'playlist') as ActivityCategory,
            title: data.title ?? 'Activity',
            description: data.description ?? null,
            playlistId: data.playlistId ?? null,
            playlistName: data.playlistName ?? null,
            trackId: data.trackId ?? null,
            entityId: data.entityId ?? null,
            entityType: data.entityType ?? null,
            timestamp: data.timestamp?.toDate?.() ?? null,
            metadata: (data.metadata as Record<string, unknown>) ?? {},
          };
        }),
      );
    },
    (error) => onError?.(error),
  );
}
