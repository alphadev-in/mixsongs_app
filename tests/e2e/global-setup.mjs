import { startMockSpotify } from '../mocks/spotify-server.mjs';

/**
 * Starts the mock Spotify server for the browser test run. The Cloud Functions
 * emulator is pointed at it through SPOTIFY_API_BASE_URL / SPOTIFY_ACCOUNTS_BASE_URL,
 * and the built frontend redirects the authorize step to it via
 * VITE_SPOTIFY_ACCOUNTS_BASE_URL.
 */
export default async function globalSetup() {
  const port = Number(process.env.MOCK_SPOTIFY_PORT || 8791);
  const mock = await startMockSpotify({
    port,
    clientId: process.env.SPOTIFY_CLIENT_ID || 'test-client-id',
    clientSecret: process.env.SPOTIFY_CLIENT_SECRET || 'test-client-secret',
  });
  globalThis.__mixsongsMockSpotify = mock;
  console.log(`[e2e] mock Spotify listening on ${mock.url}`);
}
