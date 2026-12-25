"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.exchangeAuthorizationCode = exchangeAuthorizationCode;
exports.fetchSpotifyProfile = fetchSpotifyProfile;
exports.storeConnectedAccount = storeConnectedAccount;
exports.markReauthRequired = markReauthRequired;
exports.disconnectSpotify = disconnectSpotify;
exports.spotifyRequest = spotifyRequest;
exports.getSpotifyUserId = getSpotifyUserId;
const firestore_1 = require("firebase-admin/firestore");
const config_1 = require("../config");
const errors_1 = require("../utils/errors");
/**
 * Spotify token custody + API transport.
 *
 * - Refresh tokens and access tokens live in `spotifyAccounts/{uid}`, a
 *   collection that Firestore rules deny to every client (Admin SDK only).
 * - The browser only ever receives the non-sensitive connection summary in
 *   `users/{uid}/spotifyConnection/current` and API responses.
 * - Access tokens are refreshed 60s before expiry and once more on a 401.
 * - Rate limits (429 without `reason`) are retried a couple of times honouring
 *   `Retry-After`; quota errors (429 with `reason: QUOTA_EXCEEDED`) are never
 *   retried automatically, matching Spotify's current guidance.
 */
const ACCOUNT_COLLECTION = 'spotifyAccounts';
/** Spotify dashboard refresh tokens expire 180 days after authorization. */
const REFRESH_TOKEN_LIFETIME_MS = 180 * 24 * 60 * 60 * 1000;
const ACCESS_TOKEN_EARLY_REFRESH_MS = 60_000;
const MAX_RATE_LIMIT_RETRIES = 2;
const MAX_RATE_LIMIT_WAIT_SECONDS = 4;
const ALLOWLIST_MESSAGE = /not be registered|check settings on https:\/\/developer\.spotify\.com\/dashboard|allowlist/i;
const inFlightRefreshes = new Map();
function db() {
    return (0, firestore_1.getFirestore)();
}
function accountRef(uid) {
    return db().doc(`${ACCOUNT_COLLECTION}/${uid}`);
}
function connectionRef(uid) {
    return db().doc(`users/${uid}/spotifyConnection/current`);
}
function userRef(uid) {
    return db().doc(`users/${uid}`);
}
function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}
function parseRetryAfter(response) {
    const raw = response.headers.get('Retry-After') ?? response.headers.get('retry-after');
    if (!raw)
        return null;
    const seconds = Number(raw);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : null;
}
async function readJson(response) {
    try {
        const text = await response.text();
        if (!text)
            return null;
        return JSON.parse(text);
    }
    catch {
        return null;
    }
}
/** POST to Spotify's token endpoint. Uses Basic auth when a client secret is configured. */
async function tokenRequest(body) {
    const cfg = (0, config_1.getConfig)();
    const headers = {
        'Content-Type': 'application/x-www-form-urlencoded',
    };
    const payload = new URLSearchParams(body);
    if (cfg.spotifyClientSecret) {
        headers.Authorization =
            'Basic ' + Buffer.from(`${cfg.spotifyClientId}:${cfg.spotifyClientSecret}`).toString('base64');
    }
    else {
        payload.set('client_id', cfg.spotifyClientId);
    }
    let response;
    try {
        response = await fetch(`${cfg.accountsBaseUrl}/api/token`, {
            method: 'POST',
            headers,
            body: payload.toString(),
        });
    }
    catch (error) {
        console.error('[mixsongs] Token endpoint unreachable:', error);
        throw new errors_1.AppError('unavailable', 'Could not reach Spotify. Please try again in a moment.');
    }
    const data = await readJson(response);
    return { status: response.status, ok: response.ok, data };
}
function tokenErrorToAppError(result) {
    const code = result.data?.error;
    const description = result.data?.error_description;
    if (code === 'invalid_grant') {
        return new errors_1.AppError('reauth', 'Spotify authorization has expired or was revoked. Please reconnect your Spotify account.');
    }
    if (code === 'invalid_client') {
        return new errors_1.AppError('not_configured', 'Spotify rejected the server credentials. Check SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET in the Cloud Functions environment.');
    }
    if (result.status === 429 || result.status >= 500) {
        return new errors_1.AppError('unavailable', 'Spotify is temporarily unavailable. Please try again shortly.');
    }
    return new errors_1.AppError('invalid_request', description || 'Spotify rejected the token request.');
}
function requireClientId() {
    const cfg = (0, config_1.getConfig)();
    if (!cfg.spotifyClientId) {
        throw new errors_1.AppError('not_configured', 'Spotify is not configured on the server. Set SPOTIFY_CLIENT_ID (and SPOTIFY_CLIENT_SECRET) in the Cloud Functions environment.');
    }
    return cfg.spotifyClientId;
}
/** Exchange a PKCE authorization code (server-side, with code_verifier). */
async function exchangeAuthorizationCode(params) {
    requireClientId();
    const result = await tokenRequest({
        grant_type: 'authorization_code',
        code: params.code,
        redirect_uri: params.redirectUri,
        code_verifier: params.codeVerifier,
    });
    if (!result.ok || !result.data?.access_token) {
        const appError = tokenErrorToAppError(result);
        if (appError.code === 'reauth') {
            throw new errors_1.AppError('invalid_request', 'This Spotify authorization code is invalid or has already been used. Please connect again.');
        }
        throw appError;
    }
    return result.data;
}
/** Fetch the connected user's Spotify profile with a fresh access token. */
async function fetchSpotifyProfile(accessToken) {
    const cfg = (0, config_1.getConfig)();
    let response;
    try {
        response = await fetch(`${cfg.apiBaseUrl}/me`, {
            headers: { Authorization: `Bearer ${accessToken}` },
        });
    }
    catch (error) {
        console.error('[mixsongs] Spotify /me unreachable:', error);
        throw new errors_1.AppError('unavailable', 'Could not reach Spotify to read your profile. Please try again.');
    }
    const body = await readJson(response);
    if (!response.ok || !body || !body.id) {
        const message = body && 'error' in body ? body.error?.message : undefined;
        if (response.status === 403 && ALLOWLIST_MESSAGE.test(message || '')) {
            throw new errors_1.AppError('not_allowlisted', 'This Spotify account is not on the allowlist of the Spotify app. Add the account in the Spotify Developer Dashboard → User Management, then connect again.');
        }
        throw new errors_1.AppError('unavailable', message || 'Could not read your Spotify profile. Please try again.');
    }
    return body;
}
function toSummary(account, profile) {
    return {
        connected: true,
        needsReauth: false,
        spotifyUserId: profile.spotifyUserId,
        displayName: profile.displayName,
        image: profile.image,
        product: profile.product,
        country: profile.country,
        scope: account.scope,
        connectedAt: account.connectedAt,
        tokenExpiresAt: account.tokenExpiresAt,
        refreshTokenExpiresAt: account.refreshTokenExpiresAt,
        lastRefreshedAt: account.updatedAt,
        updatedAt: account.updatedAt,
    };
}
/** Persist tokens (private) and the public connection summary (owner-readable). */
async function storeConnectedAccount(uid, tokens, profile) {
    const now = Date.now();
    const account = {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token || '',
        tokenExpiresAt: now + tokens.expires_in * 1000,
        scope: tokens.scope || '',
        spotifyUserId: profile.id,
        connectedAt: now,
        refreshTokenExpiresAt: now + REFRESH_TOKEN_LIFETIME_MS,
        updatedAt: now,
    };
    const summary = toSummary(account, {
        spotifyUserId: profile.id,
        displayName: profile.display_name ?? null,
        image: profile.images?.[0]?.url ?? null,
        product: profile.product ?? null,
        country: profile.country ?? null,
    });
    const batch = db().batch();
    batch.set(accountRef(uid), account);
    batch.set(connectionRef(uid), summary);
    batch.set(userRef(uid), { spotifyConnected: true, updatedAt: now }, { merge: true });
    await batch.commit();
    return summary;
}
async function getStoredAccount(uid) {
    const snap = await accountRef(uid).get();
    if (!snap.exists)
        return null;
    const data = snap.data();
    if (!data?.accessToken || !data?.refreshToken)
        return null;
    return data;
}
/** Mark the connection as needing re-authorization and delete the stored tokens. */
async function markReauthRequired(uid) {
    const now = Date.now();
    const batch = db().batch();
    batch.delete(accountRef(uid));
    batch.set(connectionRef(uid), {
        connected: false,
        needsReauth: true,
        tokenExpiresAt: null,
        lastRefreshedAt: null,
        updatedAt: now,
    }, { merge: true });
    batch.set(userRef(uid), { spotifyConnected: false, updatedAt: now }, { merge: true });
    await batch.commit();
}
/** Disconnect Spotify: revoke MixSongs' stored tokens and clear the summary. */
async function disconnectSpotify(uid) {
    const now = Date.now();
    const summary = {
        connected: false,
        needsReauth: false,
        spotifyUserId: null,
        displayName: null,
        image: null,
        product: null,
        country: null,
        scope: '',
        connectedAt: null,
        tokenExpiresAt: null,
        refreshTokenExpiresAt: null,
        lastRefreshedAt: null,
        updatedAt: now,
    };
    const batch = db().batch();
    batch.delete(accountRef(uid));
    batch.set(connectionRef(uid), summary);
    batch.set(userRef(uid), { spotifyConnected: false, updatedAt: now }, { merge: true });
    await batch.commit();
    return summary;
}
async function performRefresh(uid, account) {
    const result = await tokenRequest({
        grant_type: 'refresh_token',
        refresh_token: account.refreshToken,
    });
    if (!result.ok || !result.data?.access_token) {
        const appError = tokenErrorToAppError(result);
        if (appError.code === 'reauth') {
            await markReauthRequired(uid);
        }
        throw appError;
    }
    const now = Date.now();
    const rotated = Boolean(result.data.refresh_token);
    const updated = {
        ...account,
        accessToken: result.data.access_token,
        refreshToken: result.data.refresh_token || account.refreshToken,
        tokenExpiresAt: now + result.data.expires_in * 1000,
        scope: result.data.scope || account.scope,
        refreshTokenExpiresAt: rotated ? now + REFRESH_TOKEN_LIFETIME_MS : account.refreshTokenExpiresAt,
        updatedAt: now,
    };
    const batch = db().batch();
    batch.set(accountRef(uid), updated);
    batch.set(connectionRef(uid), {
        connected: true,
        needsReauth: false,
        scope: updated.scope,
        tokenExpiresAt: updated.tokenExpiresAt,
        refreshTokenExpiresAt: updated.refreshTokenExpiresAt,
        lastRefreshedAt: now,
        updatedAt: now,
    }, { merge: true });
    batch.set(userRef(uid), { spotifyConnected: true, updatedAt: now }, { merge: true });
    await batch.commit();
    return updated;
}
/** Refresh an access token, de-duplicating concurrent refreshes per user. */
async function refreshStoredAccount(uid, account) {
    const existing = inFlightRefreshes.get(uid);
    if (existing)
        return existing;
    const promise = performRefresh(uid, account).finally(() => {
        inFlightRefreshes.delete(uid);
    });
    inFlightRefreshes.set(uid, promise);
    return promise;
}
function buildUrl(path, query) {
    const cfg = (0, config_1.getConfig)();
    const url = new URL(`${cfg.apiBaseUrl}${path}`);
    if (query) {
        for (const [key, value] of Object.entries(query)) {
            if (value === undefined || value === null || value === '')
                continue;
            url.searchParams.set(key, Array.isArray(value) ? value.join(',') : String(value));
        }
    }
    return url.toString();
}
function mapApiError(status, body, retryAfter) {
    const message = body?.error?.message || '';
    if (status === 403) {
        if (ALLOWLIST_MESSAGE.test(message)) {
            return new errors_1.AppError('not_allowlisted', 'This Spotify account is not on the allowlist of the Spotify app. Add the account in the Spotify Developer Dashboard → User Management, then reconnect.', { httpStatus: status });
        }
        return new errors_1.AppError('forbidden', message || 'Spotify denied this request. The playlist may not be editable by your account, or a required permission was not granted.', { httpStatus: status });
    }
    if (status === 404) {
        return new errors_1.AppError('not_found', message || 'Spotify could not find this item. It may be private, region-restricted or removed.', {
            httpStatus: status,
        });
    }
    if (status === 429) {
        if (body?.error?.reason === 'QUOTA_EXCEEDED') {
            return new errors_1.AppError('quota', 'Spotify API quota for this app has been reached. This feature is temporarily unavailable — please try again later.', { retryAfter, httpStatus: status });
        }
        return new errors_1.AppError('rate_limited', 'Spotify rate limit reached. Please wait a moment and try again.', {
            retryAfter,
            httpStatus: status,
        });
    }
    return new errors_1.AppError('bad_request', message || 'Spotify rejected the request.', { httpStatus: status });
}
/**
 * Perform an authenticated Spotify Web API request on behalf of a user.
 * Handles token refresh, 401 retry, rate limits and quota errors.
 */
async function spotifyRequest(uid, options) {
    let account = await getStoredAccount(uid);
    if (!account) {
        throw new errors_1.AppError('reauth', 'Spotify is not connected. Connect your Spotify account to continue.');
    }
    if (Date.now() >= account.tokenExpiresAt - ACCESS_TOKEN_EARLY_REFRESH_MS) {
        account = await refreshStoredAccount(uid, account);
    }
    const url = buildUrl(options.path, options.query);
    const method = options.method ?? 'GET';
    let refreshedAfterUnauthorized = false;
    let rateLimitRetries = 0;
    let serverRetries = 0;
    for (;;) {
        const headers = {
            Authorization: `Bearer ${account.accessToken}`,
        };
        let body;
        if (options.rawBody !== undefined) {
            headers['Content-Type'] = options.contentType || 'application/octet-stream';
            body = options.rawBody;
        }
        else if (options.body !== undefined) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(options.body);
        }
        let response;
        try {
            response = await fetch(url, { method, headers, body });
        }
        catch (error) {
            console.error('[mixsongs] Spotify request failed:', error);
            throw new errors_1.AppError('unavailable', 'Could not reach Spotify. Check your connection and try again.');
        }
        if (response.ok) {
            if (response.status === 204)
                return null;
            const parsed = await readJson(response);
            return (parsed ?? null);
        }
        const retryAfter = parseRetryAfter(response);
        const errorBody = await readJson(response);
        const status = response.status;
        if (status === 401) {
            if (refreshedAfterUnauthorized) {
                await markReauthRequired(uid);
                throw new errors_1.AppError('reauth', 'Your Spotify session is no longer valid. Please reconnect your Spotify account.');
            }
            try {
                account = await refreshStoredAccount(uid, account);
            }
            catch (refreshError) {
                if (refreshError instanceof errors_1.AppError)
                    throw refreshError;
                await markReauthRequired(uid);
                throw new errors_1.AppError('reauth', 'Your Spotify session is no longer valid. Please reconnect your Spotify account.');
            }
            refreshedAfterUnauthorized = true;
            continue;
        }
        if (status === 429) {
            const reason = errorBody?.error?.reason;
            if (reason === 'QUOTA_EXCEEDED') {
                throw mapApiError(status, errorBody, retryAfter);
            }
            const waitSeconds = retryAfter ?? 1;
            if (rateLimitRetries < MAX_RATE_LIMIT_RETRIES && waitSeconds <= MAX_RATE_LIMIT_WAIT_SECONDS) {
                rateLimitRetries += 1;
                await sleep(waitSeconds * 1000);
                continue;
            }
            throw mapApiError(status, errorBody, retryAfter);
        }
        if (status >= 500) {
            if (serverRetries < 1) {
                serverRetries += 1;
                await sleep(600);
                continue;
            }
            throw new errors_1.AppError('unavailable', 'Spotify is temporarily unavailable. Please try again shortly.', {
                httpStatus: status,
            });
        }
        throw mapApiError(status, errorBody, retryAfter);
    }
}
/** Load the stored account without making a request (used for ownership checks). */
async function getSpotifyUserId(uid) {
    const account = await getStoredAccount(uid);
    if (!account) {
        throw new errors_1.AppError('reauth', 'Spotify is not connected. Connect your Spotify account to continue.');
    }
    return account.spotifyUserId;
}
//# sourceMappingURL=client.js.map