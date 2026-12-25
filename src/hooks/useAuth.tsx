import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type Unsubscribe,
} from 'firebase/auth';
import { useQueryClient } from '@tanstack/react-query';
import { FirebaseError } from 'firebase/app';
import { auth, ensureAuthPersistence, isFirebaseConfigured } from '@/firebase/config';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';
import {
  ensureUserProfile,
  subscribeConnection,
  subscribePreferences,
  subscribeUserProfile,
  updateUserProfile,
} from '@/services/users';
import type { UserProfile } from '@/types/models';

export function authErrorMessage(error: unknown): string {
  if (error instanceof FirebaseError) {
    switch (error.code) {
      case 'auth/invalid-credential':
      case 'auth/wrong-password':
      case 'auth/user-not-found':
        return 'Incorrect email or password.';
      case 'auth/invalid-email':
        return 'Enter a valid email address.';
      case 'auth/email-already-in-use':
        return 'An account with this email already exists. Try signing in instead.';
      case 'auth/weak-password':
        return 'Choose a stronger password with at least 6 characters.';
      case 'auth/too-many-requests':
        return 'Too many attempts. Please wait a few minutes and try again.';
      case 'auth/popup-closed-by-user':
      case 'auth/cancelled-popup-request':
        return 'Google sign-in was cancelled.';
      case 'auth/popup-blocked':
        return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
      case 'auth/account-exists-with-different-credential':
        return 'This email is already registered with a different sign-in method. Use email and password instead.';
      case 'auth/operation-not-allowed':
        return 'This sign-in method is not enabled. Enable it in the Firebase Console → Authentication → Sign-in method.';
      case 'auth/network-request-failed':
        return 'Network error. Check your connection and try again.';
      case 'auth/unauthorized-domain':
        return 'This domain is not authorized for Firebase Authentication. Add it in Firebase Console → Authentication → Settings → Authorized domains.';
      default:
        return error.message.replace(/^Firebase:\s*/, '');
    }
  }
  if (error instanceof Error) return error.message;
  return 'Something went wrong. Please try again.';
}

export interface AuthContextValue {
  configured: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  sendReset: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  updateName: (name: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    let active = true;
    let unsubs: Unsubscribe[] = [];
    const cleanup = () => {
      unsubs.forEach((unsubscribe) => unsubscribe());
      unsubs = [];
    };

    // Apply the locally stored theme immediately and follow OS changes.
    const ui = useUiStore.getState();
    ui.applyTheme();
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemThemeChange = () => {
      if (useUiStore.getState().theme === 'system') useUiStore.getState().applyTheme();
    };
    media.addEventListener('change', onSystemThemeChange);

    void ensureAuthPersistence();

    const unsubscribeAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      cleanup();
      if (!active) return;
      const store = useAuthStore.getState();
      if (!firebaseUser) {
        store.reset();
        store.setInitializing(false);
        return;
      }
      store.setUser(firebaseUser);
      try {
        await ensureUserProfile(firebaseUser);
      } catch (error) {
        console.warn('[mixsongs] Could not ensure user profile:', error);
      }
      if (!active) return;

      unsubs.push(
        subscribeUserProfile(
          firebaseUser.uid,
          (profile) => {
            if (active) useAuthStore.getState().setProfile(profile);
          },
          (error) => console.warn('[mixsongs] Profile subscription failed:', error),
        ),
      );
      unsubs.push(
        subscribeConnection(
          firebaseUser.uid,
          (connection) => {
            if (active) useAuthStore.getState().setConnection(connection);
          },
          (error) => console.warn('[mixsongs] Connection subscription failed:', error),
        ),
      );
      unsubs.push(
        subscribePreferences(
          firebaseUser.uid,
          (preferences, exists) => {
            if (!active) return;
            useAuthStore.getState().setPreferences(preferences);
            // Only override the local theme once the user has saved preferences.
            if (exists) useUiStore.getState().setTheme(preferences.theme);
          },
          (error) => console.warn('[mixsongs] Preferences subscription failed:', error),
        ),
      );
      useAuthStore.getState().setInitializing(false);
    });

    return () => {
      active = false;
      cleanup();
      unsubscribeAuth();
      media.removeEventListener('change', onSystemThemeChange);
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured: isFirebaseConfigured,
      signIn: async (email, password) => {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      },
      signUp: async (name, email, password) => {
        const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const displayName = name.trim();
        if (displayName) {
          await updateProfile(credential.user, { displayName });
          await ensureUserProfile(credential.user, { name: displayName });
        }
      },
      signInWithGoogle: async () => {
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        const result = await signInWithPopup(auth, provider);
        await ensureUserProfile(result.user);
      },
      sendReset: async (email) => {
        await sendPasswordResetEmail(auth, email.trim());
      },
      signOut: async () => {
        await firebaseSignOut(auth);
        queryClient.clear();
      },
      updateName: async (name) => {
        const user = auth.currentUser;
        if (!user) throw new Error('You are not signed in.');
        const trimmed = name.trim();
        await updateProfile(user, { displayName: trimmed });
        await updateUserProfile(user.uid, { name: trimmed });
        const current = useAuthStore.getState().profile;
        if (current) useAuthStore.getState().setProfile({ ...current, name: trimmed } as UserProfile);
      },
    }),
    [queryClient],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>.');
  return context;
}
