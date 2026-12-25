import { SPOTIFY_SCOPE_STRING } from '@/lib/constants';

/**
 * Spotify Authorization Code with PKCE helpers (browser side).
 * No client secret is ever used or stored in the browser: the code + verifier
 * are sent to the `spotifyExchangeCode` Cloud Function with the user's Firebase
 * ID token, and tokens are kept server-side.
 */

export const PKCE_STORAGE_KEY = 'mixsongs.spotify.pkce';

export interface PkceSession {
  verifier: string;
  state: string;
  redirectUri: string;
  returnTo: string;
  createdAt: number;
}

export function getSpotifyClientId(): string {
  return (import.meta.env.VITE_SPOTIFY_CLIENT_ID || '').trim();
}

export function isSpotifyConfigured(): boolean {
  return getSpotifyClientId().length > 0;
}

export function getAccountsBaseUrl(): string {
  return (import.meta.env.VITE_SPOTIFY_ACCOUNTS_BASE_URL || 'https://accounts.spotify.com').replace(/\/+$/, '');
}

export function getRedirectUri(): string {
  const configured = (import.meta.env.VITE_SPOTIFY_REDIRECT_URI || '').trim();
  if (configured) return configured;
  return `${window.location.origin}/auth/spotify/callback`;
}

export function getAppUrl(): string {
  const configured = (import.meta.env.VITE_APP_URL || '').trim();
  if (configured) return configured.replace(/\/+$/, '');
  return window.location.origin;
}

export function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function generateRandomString(byteLength = 32): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return base64UrlEncode(bytes);
}

/** RFC 7636 code verifier: 43–128 characters from the unreserved set. */
export function generateCodeVerifier(): string {
  // 64 random bytes -> 86 base64url characters.
  return generateRandomString(64);
}

/** S256 code challenge: BASE64URL(SHA-256(ASCII(verifier))). */
export async function generateCodeChallenge(verifier: string): Promise<string> {
  const data = new TextEncoder().encode(verifier);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

export function buildAuthorizeUrl(options: {
  authorizeBaseUrl: string;
  clientId: string;
  redirectUri: string;
  scopes?: string;
  state: string;
  codeChallenge: string;
}): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: options.clientId,
    redirect_uri: options.redirectUri,
    scope: options.scopes ?? SPOTIFY_SCOPE_STRING,
    state: options.state,
    code_challenge_method: 'S256',
    code_challenge: options.codeChallenge,
  });
  return `${options.authorizeBaseUrl.replace(/\/+$/, '')}/authorize?${params.toString()}`;
}

export function readPkceSession(): PkceSession | null {
  try {
    const raw = sessionStorage.getItem(PKCE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PkceSession;
    if (!parsed?.verifier || !parsed?.state) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function clearPkceSession(): void {
  try {
    sessionStorage.removeItem(PKCE_STORAGE_KEY);
  } catch {
    // Ignore storage access errors (private mode, etc.)
  }
}

/**
 * Start the PKCE flow: create verifier/state, persist them in sessionStorage
 * (same tab) and return the Spotify authorize URL to navigate to.
 */
export async function startSpotifyAuthorization(returnTo = '/dashboard'): Promise<string> {
  const clientId = getSpotifyClientId();
  if (!clientId) {
    throw new Error('Spotify is not configured. Set VITE_SPOTIFY_CLIENT_ID to enable Spotify connection.');
  }
  const verifier = generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);
  const state = generateRandomString(24);
  const redirectUri = getRedirectUri();
  const session: PkceSession = {
    verifier,
    state,
    redirectUri,
    returnTo: returnTo.startsWith('/') ? returnTo : '/dashboard',
    createdAt: Date.now(),
  };
  sessionStorage.setItem(PKCE_STORAGE_KEY, JSON.stringify(session));
  return buildAuthorizeUrl({
    authorizeBaseUrl: getAccountsBaseUrl(),
    clientId,
    redirectUri,
    state,
    codeChallenge: challenge,
  });
}

/** Only allow internal, non-protocol-relative redirect targets. */
export function safeReturnTo(value: string | null | undefined, fallback = '/dashboard'): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) return fallback;
  return value;
}
