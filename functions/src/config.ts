/**
 * Runtime configuration for Cloud Functions.
 *
 * Values are read from the environment on every call so that the Firebase
 * Emulator Suite (functions/.env) and automated tests (mock Spotify server)
 * can override them without a rebuild.
 *
 * NEVER log or return SPOTIFY_CLIENT_SECRET to clients.
 */
export interface AppConfig {
  region: string;
  spotifyClientId: string;
  spotifyClientSecret: string;
  spotifyRedirectUri: string;
  apiBaseUrl: string;
  accountsBaseUrl: string;
}

export function getConfig(): AppConfig {
  const stripSlash = (value: string) => value.replace(/\/+$/, '');
  return {
    region: process.env.FUNCTIONS_REGION || 'us-central1',
    spotifyClientId: (process.env.SPOTIFY_CLIENT_ID || '').trim(),
    spotifyClientSecret: (process.env.SPOTIFY_CLIENT_SECRET || '').trim(),
    spotifyRedirectUri: (process.env.SPOTIFY_REDIRECT_URI || '').trim(),
    apiBaseUrl: stripSlash((process.env.SPOTIFY_API_BASE_URL || 'https://api.spotify.com/v1').trim()),
    accountsBaseUrl: stripSlash((process.env.SPOTIFY_ACCOUNTS_BASE_URL || 'https://accounts.spotify.com').trim()),
  };
}

/** True when the Spotify integration has the minimum server configuration. */
export function isSpotifyConfigured(): boolean {
  return Boolean(getConfig().spotifyClientId);
}
