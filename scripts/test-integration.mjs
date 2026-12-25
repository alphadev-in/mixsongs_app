#!/usr/bin/env node
/**
 * Runs the emulator-backed integration suite:
 *   1. Builds Cloud Functions (tsc)
 *   2. Starts a local mock Spotify server port reservation check
 *   3. Runs `firebase emulators:exec` (auth, firestore, functions, storage)
 *      against the isolated demo project `demo-mixsongs`
 *
 * Requires `firebase-tools` on PATH and Java (for the Firestore emulator).
 * Never touches a real Firebase project: the project id is `demo-mixsongs`.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectId = 'demo-mixsongs';
const mockPort = process.env.MOCK_SPOTIFY_PORT || '8791';

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) {
    console.error(`Failed to run ${command}: ${result.error.message}`);
    process.exit(1);
  }
  return result.status ?? 1;
}

const firebaseCheck = spawnSync('firebase', ['--version'], { cwd: root, encoding: 'utf8' });
if (firebaseCheck.status !== 0) {
  console.error('firebase-tools is required: npm install -g firebase-tools');
  process.exit(1);
}

console.log('[test:integration] building Cloud Functions…');
if (run('npm', ['--prefix', 'functions', 'run', 'build']) !== 0) process.exit(1);

const env = {
  ...process.env,
  GCLOUD_PROJECT: projectId,
  MOCK_SPOTIFY_PORT: mockPort,
  SPOTIFY_CLIENT_ID: 'test-client-id',
  SPOTIFY_CLIENT_SECRET: 'test-client-secret',
  SPOTIFY_REDIRECT_URI: 'http://127.0.0.1:5173/auth/spotify/callback',
  SPOTIFY_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
  SPOTIFY_ACCOUNTS_BASE_URL: `http://127.0.0.1:${mockPort}`,
  ALLOWED_ORIGINS: '',
};

console.log('[test:integration] starting Firebase emulators + mock Spotify…');
const status = run(
  'firebase',
  [
    'emulators:exec',
    '--project',
    projectId,
    '--only',
    'auth,firestore,functions,storage',
    'node tests/integration/run.mjs',
  ],
  { env },
);

if (status !== 0) {
  console.error(`[test:integration] failed (exit ${status})`);
  process.exit(status);
}
console.log('[test:integration] all checks passed');
