import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import { DEFAULT_SMART_RULES, type SmartRules, type SmartTemplate } from '@/types/models';

function templateRef(uid: string, id: string) {
  return doc(db, 'users', uid, 'smartTemplates', id);
}

/** Keep only fields the Firestore rules accept inside `rules` (a map). */
export function sanitizeSmartRules(rules: Partial<SmartRules> | null | undefined): SmartRules {
  const merged = { ...DEFAULT_SMART_RULES, ...(rules ?? {}) };
  return {
    sourcePlaylistIds: Array.isArray(merged.sourcePlaylistIds) ? merged.sourcePlaylistIds.filter((id): id is string => typeof id === 'string').slice(0, 50) : [],
    sourceArtistIds: Array.isArray(merged.sourceArtistIds) ? merged.sourceArtistIds.filter((id): id is string => typeof id === 'string').slice(0, 50) : [],
    includeWorkspaceTracks: Boolean(merged.includeWorkspaceTracks),
    manualTracks: Array.isArray(merged.manualTracks) ? merged.manualTracks.slice(0, 100) : [],
    genres: Array.isArray(merged.genres) ? merged.genres.filter((genre): genre is string => typeof genre === 'string').slice(0, 20) : [],
    yearFrom: typeof merged.yearFrom === 'number' ? merged.yearFrom : null,
    yearTo: typeof merged.yearTo === 'number' ? merged.yearTo : null,
    minPopularity: typeof merged.minPopularity === 'number' ? merged.minPopularity : null,
    maxPopularity: typeof merged.maxPopularity === 'number' ? merged.maxPopularity : null,
    excludeExplicit: Boolean(merged.excludeExplicit),
    addedMonth: typeof merged.addedMonth === 'string' && merged.addedMonth ? merged.addedMonth : null,
    dedupeByUri: merged.dedupeByUri !== false,
    dedupeSimilar: Boolean(merged.dedupeSimilar),
    sortBy: merged.sortBy ?? 'source',
    sortDir: merged.sortDir === 'desc' ? 'desc' : 'asc',
    limit: typeof merged.limit === 'number' && merged.limit > 0 ? Math.floor(merged.limit) : null,
    maxTracks: typeof merged.maxTracks === 'number' && merged.maxTracks > 0 ? Math.min(2000, Math.floor(merged.maxTracks)) : 500,
  };
}

function mapTemplate(id: string, data: Record<string, unknown>): SmartTemplate {
  return {
    id,
    name: (data.name as string) ?? 'Untitled template',
    description: (data.description as string) ?? '',
    rules: sanitizeSmartRules(data.rules as Partial<SmartRules> | undefined),
    createdAt: (data.createdAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
    updatedAt: (data.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
  };
}

export function subscribeSmartTemplates(uid: string, onData: (templates: SmartTemplate[]) => void, onError?: (error: Error) => void): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'smartTemplates'), orderBy('updatedAt', 'desc'), fsLimit(100));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((entry) => mapTemplate(entry.id, entry.data()))),
    (error) => onError?.(error),
  );
}

export async function createSmartTemplate(uid: string, name: string, description: string, rules: SmartRules): Promise<string> {
  const now = Timestamp.now();
  const ref = await addDoc(collection(db, 'users', uid, 'smartTemplates'), {
    name: name.trim().slice(0, 100) || 'Untitled template',
    description: (description ?? '').slice(0, 500),
    rules: sanitizeSmartRules(rules),
    createdAt: now,
    updatedAt: now,
  });
  return ref.id;
}

export async function updateSmartTemplate(uid: string, id: string, name: string, description: string, rules: SmartRules): Promise<void> {
  await updateDoc(templateRef(uid, id), {
    name: name.trim().slice(0, 100) || 'Untitled template',
    description: (description ?? '').slice(0, 500),
    rules: sanitizeSmartRules(rules),
    updatedAt: Timestamp.now(),
  });
}

export async function deleteSmartTemplate(uid: string, id: string): Promise<void> {
  await deleteDoc(templateRef(uid, id));
}
