"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getConfig = getConfig;
exports.isSpotifyConfigured = isSpotifyConfigured;
function getConfig() {
    const stripSlash = (value) => value.replace(/\/+$/, '');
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
function isSpotifyConfigured() {
    return Boolean(getConfig().spotifyClientId);
}
//# sourceMappingURL=config.js.map