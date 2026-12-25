"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trackCampaignVisit = exports.spotifyApi = exports.spotifyDisconnect = exports.spotifyExchangeCode = void 0;
const app_1 = require("firebase-admin/app");
const https_1 = require("firebase-functions/v2/https");
const exchange_1 = require("./auth/exchange");
const visits_1 = require("./campaigns/visits");
const config_1 = require("./config");
const operations_1 = require("./spotify/operations");
const errors_1 = require("./utils/errors");
const zod_1 = require("zod");
(0, app_1.initializeApp)();
function allowedOrigins() {
    const raw = (process.env.ALLOWED_ORIGINS || '').trim();
    if (!raw)
        return true;
    const list = raw
        .split(',')
        .map((origin) => origin.trim())
        .filter(Boolean);
    return list.length ? list : true;
}
function callableOptions(extra = {}) {
    return {
        region: (0, config_1.getConfig)().region,
        cors: allowedOrigins(),
        maxInstances: 20,
        timeoutSeconds: 120,
        memory: '256MiB',
        ...extra,
    };
}
function requireAuth(request) {
    const uid = request.auth?.uid;
    if (!uid) {
        throw new https_1.HttpsError('unauthenticated', 'You must be signed in to use MixSongs.');
    }
    return uid;
}
/**
 * Exchange a Spotify PKCE authorization code for tokens (server-side) and
 * store the refresh token in the private `spotifyAccounts` collection.
 */
exports.spotifyExchangeCode = (0, https_1.onCall)(callableOptions(), async (request) => {
    const uid = requireAuth(request);
    try {
        return await (0, exchange_1.handleExchangeCode)(uid, request.data);
    }
    catch (error) {
        throw (0, errors_1.toHttpsError)(error);
    }
});
/** Disconnect Spotify: delete stored tokens and clear the connection summary. */
exports.spotifyDisconnect = (0, https_1.onCall)(callableOptions(), async (request) => {
    const uid = requireAuth(request);
    try {
        return await (0, exchange_1.handleDisconnect)(uid);
    }
    catch (error) {
        throw (0, errors_1.toHttpsError)(error);
    }
});
const spotifyApiSchema = zod_1.z.object({
    action: zod_1.z.string().min(1).max(64),
    params: zod_1.z.record(zod_1.z.unknown()).optional(),
});
/**
 * Single authenticated proxy for every Spotify Web API call MixSongs makes.
 * The browser never sees access or refresh tokens.
 */
exports.spotifyApi = (0, https_1.onCall)(callableOptions(), async (request) => {
    const uid = requireAuth(request);
    try {
        const input = spotifyApiSchema.parse(request.data ?? {});
        const data = await (0, operations_1.runSpotifyOperation)(uid, input.action, input.params ?? {});
        return { ok: true, data };
    }
    catch (error) {
        throw (0, errors_1.toHttpsError)(error);
    }
});
/**
 * Public endpoint used by campaign landing pages (`/c/:slug`) to count a visit.
 * Not authenticated: anyone with an active campaign link may view it.
 */
exports.trackCampaignVisit = (0, https_1.onCall)(callableOptions(), async (request) => {
    try {
        const forwarded = request.rawRequest.headers['x-forwarded-for'];
        const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded;
        const ip = request.rawRequest.ip || (forwardedIp ? forwardedIp.split(',')[0].trim() : null);
        return await (0, visits_1.handleTrackVisit)(request.data, { ip });
    }
    catch (error) {
        if (error instanceof errors_1.AppError)
            throw (0, errors_1.toHttpsError)(error);
        throw (0, errors_1.toHttpsError)(error);
    }
});
//# sourceMappingURL=index.js.map