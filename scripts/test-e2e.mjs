#!/usr/bin/env node
/**
 * Browser E2E runner (Playwright + Chromium).
 *
 *   1. Builds Cloud Functions
 *   2. Builds the frontend with emulator + mock Spotify env baked in
 *   3. Runs `firebase emulators:exec` for the isolated demo project
 *      `demo-mixsongs`, which starts the mock Spotify server (Playwright
 *      globalSetup), the Vite preview server (Playwright webServer) and runs
 *      `playwright test`.
 *
 * Requires `firebase-tools`, Java and `npx playwright install chromium`.
 * Never touches a real Firebase project.
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const projectId = 'demo-mixsongs';
const mockPort = process.env.MOCK_SPOTIFY_PORT || '8791';
const appPort = process.env.E2E_APP_PORT || '5173';
const appUrl = `http://127.0.0.1:${appPort}`;

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', ...options });
  if (result.error) {
    console.error(`Failed to run ${command}: ${result.error.message}`);
    process.exit(1);
  }
  return result.status ?? 1;
}

if (spawnSync('firebase', ['--version'], { cwd: root, encoding: 'utf8' }).status !== 0) {
  console.error('firebase-tools is required: npm install -g firebase-tools');
  process.exit(1);
}

console.log('[test:e2e] building Cloud Functions…');
if (run('npm', ['--prefix', 'functions', 'run', 'build']) !== 0) process.exit(1);

const buildEnv = {
  ...process.env,
  VITE_FIREBASE_API_KEY: 'demo-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: `${projectId}.firebaseapp.com`,
  VITE_FIREBASE_PROJECT_ID: projectId,
  VITE_FIREBASE_STORAGE_BUCKET: `${projectId}.appspot.com`,
  VITE_FIREBASE_MESSAGING_SENDER_ID: '0',
  VITE_FIREBASE_APP_ID: '1:0:web:0',
  VITE_USE_FIREBASE_EMULATORS: 'true',
  VITE_EMULATOR_HOST: '127.0.0.1',
  VITE_FUNCTIONS_REGION: 'us-central1',
  VITE_SPOTIFY_CLIENT_ID: 'test-client-id',
  VITE_SPOTIFY_REDIRECT_URI: `${appUrl}/auth/spotify/callback`,
  VITE_SPOTIFY_ACCOUNTS_BASE_URL: `http://127.0.0.1:${mockPort}`,
  VITE_APP_URL: appUrl,
};

console.log('[test:e2e] building frontend with emulator + mock Spotify config…');
if (run('npx', ['vite', 'build'], { env: buildEnv }) !== 0) process.exit(1);

const cliArgs = process.argv.slice(2);
const playwrightCmd = ['npx', 'playwright', 'test', ...cliArgs].join(' ');

const env = {
  ...process.env,
  GCLOUD_PROJECT: projectId,
  MOCK_SPOTIFY_PORT: mockPort,
  PLAYWRIGHT_BASE_URL: appUrl,
  E2E_APP_PORT: appPort,
  SPOTIFY_CLIENT_ID: 'test-client-id',
  SPOTIFY_CLIENT_SECRET: 'test-client-secret',
  SPOTIFY_REDIRECT_URI: `${appUrl}/auth/spotify/callback`,
  SPOTIFY_API_BASE_URL: `http://127.0.0.1:${mockPort}`,
  SPOTIFY_ACCOUNTS_BASE_URL: `http://127.0.0.1:${mockPort}`,
  ALLOWED_ORIGINS: '',
};

console.log('[test:e2e] starting Firebase emulators, mock Spotify and Playwright…');
const status = run(
  'firebase',
  [
    'emulators:exec',
    '--project',
    projectId,
    '--only',
    'auth,firestore,functions,storage',
    playwrightCmd,
  ],
  { env },
);

if (status !== 0) {
  console.error(`[test:e2e] failed (exit ${status})`);
  process.exit(status);
}
console.log('[test:e2e] all browser checks passed');
