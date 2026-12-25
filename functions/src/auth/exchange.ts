import { z } from 'zod';
import { getConfig } from '../config';
import {
  disconnectSpotify,
  exchangeAuthorizationCode,
  fetchSpotifyProfile,
  storeConnectedAccount,
} from '../spotify/client';
import { AppError } from '../utils/errors';
import { parseInput } from '../utils/validation';

const exchangeSchema = z.object({
  code: z.string().trim().min(1, 'Authorization code is required.').max(4096),
  codeVerifier: z
    .string()
    .trim()
    .min(43, 'Invalid PKCE code verifier.')
    .max(128, 'Invalid PKCE code verifier.')
    .regex(/^[A-Za-z0-9\-._~]+$/, 'Invalid PKCE code verifier.'),
  redirectUri: z.string().url('Invalid redirect URI.').max(1024),
});

/**
 * Complete the Spotify Authorization Code + PKCE flow.
 * The browser sends the authorization code and its PKCE verifier with the
 * user's Firebase ID token; the function exchanges them for tokens, reads the
 * Spotify profile and stores everything server-side.
 */
export async function handleExchangeCode(uid: string, data: unknown) {
  const input = parseInput(exchangeSchema, data);
  const cfg = getConfig();

  if (!cfg.spotifyClientId) {
    throw new AppError(
      'not_configured',
      'Spotify is not configured on the server. Set SPOTIFY_CLIENT_ID (and SPOTIFY_CLIENT_SECRET) in the Cloud Functions environment.',
    );
  }

  const redirectUri = cfg.spotifyRedirectUri || input.redirectUri;
  const tokens = await exchangeAuthorizationCode({
    code: input.code,
    codeVerifier: input.codeVerifier,
    redirectUri,
  });

  if (!tokens.refresh_token) {
    throw new AppError(
      'unavailable',
      'Spotify did not return a refresh token. Remove MixSongs from your Spotify account apps and connect again.',
    );
  }

  const profile = await fetchSpotifyProfile(tokens.access_token);
  const connection = await storeConnectedAccount(uid, tokens, profile);
  return { connection };
}

/** Forget the stored Spotify tokens and mark the account as disconnected. */
export async function handleDisconnect(uid: string) {
  const connection = await disconnectSpotify(uid);
  return { connection };
}
