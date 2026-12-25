import { initializeApp, getApps, getApp } from 'firebase/app';
import { browserLocalPersistence, connectAuthEmulator, getAuth, setPersistence } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

const env = import.meta.env;

/**
 * Firebase Web App configuration (public identifiers — not secrets).
 * Placeholder fallbacks let the app boot and show a setup screen instead of
 * crashing when env vars are missing; the emulator flag makes local demos work.
 */
export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || 'demo-mixsongs.firebaseapp.com',
  projectId: env.VITE_FIREBASE_PROJECT_ID || 'demo-mixsongs',
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || 'demo-mixsongs.appspot.com',
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '0',
  appId: env.VITE_FIREBASE_APP_ID || '1:0:web:0',
};

export const isFirebaseConfigured = Boolean(
  env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID && env.VITE_FIREBASE_APP_ID,
);

export const useFirebaseEmulators = env.VITE_USE_FIREBASE_EMULATORS === 'true';
export const emulatorHost = env.VITE_EMULATOR_HOST || '127.0.0.1';
export const functionsRegion = env.VITE_FUNCTIONS_REGION || 'us-central1';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const functions = getFunctions(app, functionsRegion);
export const storage = getStorage(app);

let emulatorsConnected = false;

/** Connect SDKs to the local Firebase Emulator Suite (idempotent). */
export function connectToEmulators() {
  if (emulatorsConnected || !useFirebaseEmulators) return;
  emulatorsConnected = true;
  connectAuthEmulator(auth, `http://${emulatorHost}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, emulatorHost, 8080);
  connectFunctionsEmulator(functions, emulatorHost, 5001);
  connectStorageEmulator(storage, emulatorHost, 9199);
}

if (useFirebaseEmulators) {
  connectToEmulators();
}

/** Keep sessions across reloads/tabs (the default, set explicitly for clarity). */
export async function ensureAuthPersistence() {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Persistence is best-effort; Firebase falls back to in-memory sessions.
  }
}

export { app };
