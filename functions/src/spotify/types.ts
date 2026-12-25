/** Minimal shapes of the Spotify Web API objects MixSongs relies on. */
export interface SpotifyImage {
  url: string;
  height?: number | null;
  width?: number | null;
}

export interface SpotifyUserProfile {
  id: string;
  display_name?: string | null;
  email?: string;
  country?: string;
  product?: string;
  images?: SpotifyImage[];
  external_urls?: { spotify?: string };
}

export interface SpotifyTokenResponse {
  access_token: string;
  token_type: string;
  scope?: string;
  expires_in: number;
  refresh_token?: string;
}

export interface SpotifyTokenError {
  error?: string;
  error_description?: string;
}

export interface SpotifyApiErrorBody {
  error?: {
    status?: number;
    message?: string;
    reason?: string;
  };
}

export interface StoredSpotifyAccount {
  accessToken: string;
  refreshToken: string;
  /** Epoch milliseconds at which the access token expires. */
  tokenExpiresAt: number;
  scope: string;
  spotifyUserId: string;
  connectedAt: number;
  /** Spotify dashboard refresh tokens last 180 days from authorization. */
  refreshTokenExpiresAt: number;
  updatedAt: number;
}

export interface SpotifyConnectionSummary {
  connected: boolean;
  needsReauth: boolean;
  spotifyUserId: string | null;
  displayName: string | null;
  image: string | null;
  product: string | null;
  country: string | null;
  scope: string;
  connectedAt: number | null;
  tokenExpiresAt: number | null;
  refreshTokenExpiresAt: number | null;
  lastRefreshedAt: number | null;
  updatedAt: number;
}
