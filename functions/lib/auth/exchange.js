"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleExchangeCode = handleExchangeCode;
exports.handleDisconnect = handleDisconnect;
const zod_1 = require("zod");
const config_1 = require("../config");
const client_1 = require("../spotify/client");
const errors_1 = require("../utils/errors");
const validation_1 = require("../utils/validation");
const exchangeSchema = zod_1.z.object({
    code: zod_1.z.string().trim().min(1, 'Authorization code is required.').max(4096),
    codeVerifier: zod_1.z
        .string()
        .trim()
        .min(43, 'Invalid PKCE code verifier.')
        .max(128, 'Invalid PKCE code verifier.')
        .regex(/^[A-Za-z0-9\-._~]+$/, 'Invalid PKCE code verifier.'),
    redirectUri: zod_1.z.string().url('Invalid redirect URI.').max(1024),
});
/**
 * Complete the Spotify Authorization Code + PKCE flow.
 * The browser sends the authorization code and its PKCE verifier with the
 * user's Firebase ID token; the function exchanges them for tokens, reads the
 * Spotify profile and stores everything server-side.
 */
async function handleExchangeCode(uid, data) {
    const input = (0, validation_1.parseInput)(exchangeSchema, data);
    const cfg = (0, config_1.getConfig)();
    if (!cfg.spotifyClientId) {
        throw new errors_1.AppError('not_configured', 'Spotify is not configured on the server. Set SPOTIFY_CLIENT_ID (and SPOTIFY_CLIENT_SECRET) in the Cloud Functions environment.');
    }
    const redirectUri = cfg.spotifyRedirectUri || input.redirectUri;
    const tokens = await (0, client_1.exchangeAuthorizationCode)({
        code: input.code,
        codeVerifier: input.codeVerifier,
        redirectUri,
    });
    if (!tokens.refresh_token) {
        throw new errors_1.AppError('unavailable', 'Spotify did not return a refresh token. Remove MixSongs from your Spotify account apps and connect again.');
    }
    const profile = await (0, client_1.fetchSpotifyProfile)(tokens.access_token);
    const connection = await (0, client_1.storeConnectedAccount)(uid, tokens, profile);
    return { connection };
}
/** Forget the stored Spotify tokens and mark the account as disconnected. */
async function handleDisconnect(uid) {
    const connection = await (0, client_1.disconnectSpotify)(uid);
    return { connection };
}
//# sourceMappingURL=exchange.js.map