import type { User } from 'firebase/auth';
import { create } from 'zustand';
import { DEFAULT_PREFERENCES, type Preferences, type UserProfile } from '@/types/models';
import type { ConnectionSummary } from '@/types/spotify';
import { EMPTY_CONNECTION } from '@/types/spotify';

interface AuthState {
  /** True until the first Firebase auth state callback resolves. */
  initializing: boolean;
  user: User | null;
  profile: UserProfile | null;
  connection: ConnectionSummary;
  connectionLoaded: boolean;
  preferences: Preferences;
  setInitializing: (value: boolean) => void;
  setUser: (user: User | null) => void;
  setProfile: (profile: UserProfile | null) => void;
  setConnection: (connection: ConnectionSummary) => void;
  setPreferences: (preferences: Preferences) => void;
  reset: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  initializing: true,
  user: null,
  profile: null,
  connection: EMPTY_CONNECTION,
  connectionLoaded: false,
  preferences: DEFAULT_PREFERENCES,
  setInitializing: (initializing) => set({ initializing }),
  setUser: (user) => set({ user }),
  setProfile: (profile) => set({ profile }),
  setConnection: (connection) => set({ connection, connectionLoaded: true }),
  setPreferences: (preferences) => set({ preferences }),
  reset: () =>
    set({
      user: null,
      profile: null,
      connection: EMPTY_CONNECTION,
      connectionLoaded: false,
      preferences: DEFAULT_PREFERENCES,
    }),
}));

export function useCurrentUid(): string | null {
  return useAuthStore((state) => state.user?.uid ?? null);
}

export function useSpotifyConnected(): boolean {
  return useAuthStore((state) => state.connection.connected);
}
