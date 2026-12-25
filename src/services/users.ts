import type { User } from 'firebase/auth';
import { doc, getDoc, onSnapshot, setDoc, Timestamp, updateDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from '@/firebase/config';
import { DEFAULT_PREFERENCES, type Preferences, type ThemePreference, type UserProfile } from '@/types/models';
import { EMPTY_CONNECTION, type ConnectionSummary } from '@/types/spotify';

function userRef(uid: string) {
  return doc(db, 'users', uid);
}

function preferencesRef(uid: string) {
  return doc(db, 'users', uid, 'settings', 'preferences');
}

function connectionRef(uid: string) {
  return doc(db, 'users', uid, 'spotifyConnection', 'current');
}

function defaultName(user: User): string {
  if (user.displayName && user.displayName.trim()) return user.displayName.trim();
  if (user.email) return user.email.split('@')[0];
  return 'MixSongs user';
}

/** Create the user's profile document if it does not exist yet (idempotent). */
export async function ensureUserProfile(user: User, overrides: Partial<Pick<UserProfile, 'name' | 'photoURL'>> = {}): Promise<void> {
  const ref = userRef(user.uid);
  const snap = await getDoc(ref);
  const now = Timestamp.now();
  const name = overrides.name?.trim() || defaultName(user);
  const photoURL = overrides.photoURL ?? user.photoURL ?? null;
  if (!snap.exists()) {
    await setDoc(ref, {
      uid: user.uid,
      name,
      email: user.email ?? '',
      photoURL,
      createdAt: now,
      updatedAt: now,
      spotifyConnected: false,
      onboarded: false,
    });
    return;
  }
  const data = snap.data() as Partial<UserProfile>;
  const updates: Record<string, unknown> = { updatedAt: now };
  if (overrides.name && overrides.name.trim() && overrides.name.trim() !== data.name) updates.name = overrides.name.trim();
  if (overrides.photoURL !== undefined && overrides.photoURL !== data.photoURL) updates.photoURL = overrides.photoURL;
  if (!data.name) updates.name = name;
  await updateDoc(ref, updates);
}

export function subscribeUserProfile(uid: string, onData: (profile: UserProfile | null) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    userRef(uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const data = snap.data();
      onData({
        uid: data.uid ?? uid,
        name: data.name ?? 'MixSongs user',
        email: data.email ?? '',
        photoURL: data.photoURL ?? null,
        createdAt: data.createdAt?.toDate?.() ?? null,
        updatedAt: data.updatedAt?.toDate?.() ?? null,
        spotifyConnected: Boolean(data.spotifyConnected),
        onboarded: Boolean(data.onboarded),
      });
    },
    (error) => onError?.(error),
  );
}

/** Update editable profile fields (name, photoURL, onboarded). */
export async function updateUserProfile(uid: string, updates: { name?: string; photoURL?: string | null; onboarded?: boolean }): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: Timestamp.now() };
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.photoURL !== undefined) payload.photoURL = updates.photoURL || null;
  if (updates.onboarded !== undefined) payload.onboarded = updates.onboarded;
  await updateDoc(userRef(uid), payload);
}

export function subscribeConnection(uid: string, onData: (connection: ConnectionSummary) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    connectionRef(uid),
    (snap) => {
      if (!snap.exists()) {
        onData(EMPTY_CONNECTION);
        return;
      }
      const data = snap.data();
      onData({
        connected: Boolean(data.connected),
        needsReauth: Boolean(data.needsReauth),
        spotifyUserId: data.spotifyUserId ?? null,
        displayName: data.displayName ?? null,
        image: data.image ?? null,
        product: data.product ?? null,
        country: data.country ?? null,
        scope: data.scope ?? '',
        connectedAt: data.connectedAt ?? null,
        tokenExpiresAt: data.tokenExpiresAt ?? null,
        refreshTokenExpiresAt: data.refreshTokenExpiresAt ?? null,
        lastRefreshedAt: data.lastRefreshedAt ?? null,
        updatedAt: data.updatedAt ?? null,
      });
    },
    (error) => onError?.(error),
  );
}

const VALID_THEMES: ThemePreference[] = ['dark', 'light', 'system'];

export function normalizePreferences(raw: Record<string, unknown> | undefined): Preferences {
  return {
    theme: VALID_THEMES.includes(raw?.theme as ThemePreference) ? (raw?.theme as ThemePreference) : DEFAULT_PREFERENCES.theme,
    defaultPublic: typeof raw?.defaultPublic === 'boolean' ? raw.defaultPublic : DEFAULT_PREFERENCES.defaultPublic,
    defaultCollaborative: typeof raw?.defaultCollaborative === 'boolean' ? raw.defaultCollaborative : DEFAULT_PREFERENCES.defaultCollaborative,
    confirmDestructive: typeof raw?.confirmDestructive === 'boolean' ? raw.confirmDestructive : DEFAULT_PREFERENCES.confirmDestructive,
    compactRows: typeof raw?.compactRows === 'boolean' ? raw.compactRows : DEFAULT_PREFERENCES.compactRows,
    activityLogging: typeof raw?.activityLogging === 'boolean' ? raw.activityLogging : DEFAULT_PREFERENCES.activityLogging,
    updatedAt: raw?.updatedAt && typeof (raw.updatedAt as { toDate?: () => Date }).toDate === 'function' ? (raw.updatedAt as { toDate: () => Date }).toDate() : null,
  };
}

export function subscribePreferences(
  uid: string,
  onData: (preferences: Preferences, exists: boolean) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  return onSnapshot(
    preferencesRef(uid),
    (snap) => onData(normalizePreferences(snap.exists() ? snap.data() : undefined), snap.exists()),
    (error) => onError?.(error),
  );
}

/** Write the complete preferences document (rules validate every field). */
export async function savePreferences(uid: string, preferences: Preferences): Promise<void> {
  await setDoc(preferencesRef(uid), {
    theme: preferences.theme,
    defaultPublic: preferences.defaultPublic,
    defaultCollaborative: preferences.defaultCollaborative,
    confirmDestructive: preferences.confirmDestructive,
    compactRows: preferences.compactRows,
    activityLogging: preferences.activityLogging,
    updatedAt: Timestamp.now(),
  });
}
