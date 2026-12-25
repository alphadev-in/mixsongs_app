import { initializeApp } from 'firebase-admin/app';
import { HttpsError, onCall, type CallableRequest, type CallableOptions } from 'firebase-functions/v2/https';
import { handleDisconnect, handleExchangeCode } from './auth/exchange';
import { handleTrackVisit } from './campaigns/visits';
import { getConfig } from './config';
import { runSpotifyOperation } from './spotify/operations';
import { AppError, toHttpsError } from './utils/errors';
import { z } from 'zod';

initializeApp();

function allowedOrigins(): true | string[] {
  const raw = (process.env.ALLOWED_ORIGINS || '').trim();
  if (!raw) return true;
  const list = raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  return list.length ? list : true;
}

function callableOptions(extra: Partial<CallableOptions> = {}): CallableOptions {
  return {
    region: getConfig().region,
    cors: allowedOrigins(),
    maxInstances: 20,
    timeoutSeconds: 120,
    memory: '256MiB',
    ...extra,
  };
}

function requireAuth(request: CallableRequest): string {
  const uid = request.auth?.uid;
  if (!uid) {
    throw new HttpsError('unauthenticated', 'You must be signed in to use MixSongs.');
  }
  return uid;
}

/**
 * Exchange a Spotify PKCE authorization code for tokens (server-side) and
 * store the refresh token in the private `spotifyAccounts` collection.
 */
export const spotifyExchangeCode = onCall(callableOptions(), async (request) => {
  const uid = requireAuth(request);
  try {
    return await handleExchangeCode(uid, request.data);
  } catch (error) {
    throw toHttpsError(error);
  }
});

/** Disconnect Spotify: delete stored tokens and clear the connection summary. */
export const spotifyDisconnect = onCall(callableOptions(), async (request) => {
  const uid = requireAuth(request);
  try {
    return await handleDisconnect(uid);
  } catch (error) {
    throw toHttpsError(error);
  }
});

const spotifyApiSchema = z.object({
  action: z.string().min(1).max(64),
  params: z.record(z.unknown()).optional(),
});

/**
 * Single authenticated proxy for every Spotify Web API call MixSongs makes.
 * The browser never sees access or refresh tokens.
 */
export const spotifyApi = onCall(callableOptions(), async (request) => {
  const uid = requireAuth(request);
  try {
    const input = spotifyApiSchema.parse(request.data ?? {});
    const data = await runSpotifyOperation(uid, input.action, input.params ?? {});
    return { ok: true, data };
  } catch (error) {
    throw toHttpsError(error);
  }
});

/**
 * Public endpoint used by campaign landing pages (`/c/:slug`) to count a visit.
 * Not authenticated: anyone with an active campaign link may view it.
 */
export const trackCampaignVisit = onCall(callableOptions(), async (request) => {
  try {
    const forwarded = request.rawRequest.headers['x-forwarded-for'];
    const forwardedIp = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    const ip = request.rawRequest.ip || (forwardedIp ? forwardedIp.split(',')[0].trim() : null);
    return await handleTrackVisit(request.data, { ip });
  } catch (error) {
    if (error instanceof AppError) throw toHttpsError(error);
    throw toHttpsError(error);
  }
});
