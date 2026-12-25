import { httpsCallable } from 'firebase/functions';
import { functions } from '@/firebase/config';
import { AppClientError, normalizeFunctionError } from '@/lib/errors';
import type { ConnectionSummary } from '@/types/spotify';

/**
 * Typed wrappers around the Cloud Functions that talk to Spotify.
 * The browser never handles Spotify access or refresh tokens.
 */

async function callFunction<TInput, TOutput>(name: string, input: TInput): Promise<TOutput> {
  try {
    const callable = httpsCallable<TInput, TOutput>(functions, name);
    const result = await callable(input);
    return result.data;
  } catch (error) {
    throw normalizeFunctionError(error);
  }
}

/** Run a whitelisted Spotify operation through the `spotifyApi` function. */
export async function callSpotify<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  const response = await callFunction<{ action: string; params: Record<string, unknown> }, { ok: boolean; data: T }>('spotifyApi', {
    action,
    params,
  });
  return response.data;
}

/** Exchange the PKCE authorization code server-side and store tokens. */
export async function exchangeSpotifyCode(input: {
  code: string;
  codeVerifier: string;
  redirectUri: string;
}): Promise<ConnectionSummary> {
  const response = await callFunction<typeof input, { connection: ConnectionSummary }>('spotifyExchangeCode', input);
  return response.connection;
}

/** Disconnect Spotify and delete stored tokens. */
export async function disconnectSpotifyAccount(): Promise<ConnectionSummary> {
  const response = await callFunction<Record<string, never>, { connection: ConnectionSummary }>('spotifyDisconnect', {});
  return response.connection;
}

export interface CampaignVisitResult {
  counted: boolean;
  visitCount: number;
  status: string;
}

/** Count a landing-page visit for an active campaign (public endpoint). */
export async function trackCampaignVisit(slug: string): Promise<CampaignVisitResult> {
  return callFunction<{ slug: string }, CampaignVisitResult>('trackCampaignVisit', { slug });
}

export { AppClientError };
