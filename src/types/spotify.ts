/** Spotify-shaped, normalised domain types used across the UI. */

export interface TrackArtist {
  id: string | null;
  name: string;
}

export interface TrackAlbum {
  id: string | null;
  name: string;
  image: string | null;
  releaseDate: string | null;
  releaseYear: number | null;
}

export interface Track {
  id: string | null;
  uri: string | null;
  name: string;
  artists: TrackArtist[];
  artistNames: string;
  album: TrackAlbum;
  durationMs: number;
  explicit: boolean;
  /** Spotify popularity (0-100) when the API provides it; often absent on the Personal tier. */
  popularity: number | null;
  externalUrl: string | null;
  isLocal: boolean;
  isUnavailable: boolean;
}

export interface PlaylistItem {
  /** Zero-based position inside the playlist (stable across pages). */
  position: number;
  track: Track;
  addedAt: string | null;
  addedBy: string | null;
}

export interface PlaylistSummary {
  id: string;
  name: string;
  description: string;
  coverImage: string | null;
  ownerId: string;
  ownerName: string;
  public: boolean | null;
  collaborative: boolean;
  trackCount: number;
  snapshotId: string | null;
  externalUrl: string;
  uri: string;
  isOwned: boolean;
}

export interface PlaylistDetails extends PlaylistSummary {
  followers: number | null;
}

export interface PlaylistPage {
  items: PlaylistSummary[];
  total: number;
  limit: number;
  offset: number;
  next: string | null;
}

export interface PlaylistItemsPage {
  items: PlaylistItem[];
  total: number;
  limit: number;
  offset: number;
  next: string | null;
}

export interface Artist {
  id: string;
  name: string;
  image: string | null;
  followers: number | null;
  popularity: number | null;
  genres: string[];
  externalUrl: string | null;
}

export interface ArtistPage {
  items: Artist[];
  total: number;
  limit: number;
  offset: number;
}

export interface AlbumSummary {
  id: string;
  name: string;
  albumType: string;
  releaseDate: string;
  releaseYear: number | null;
  cover: string | null;
  artists: TrackArtist[];
  artistNames: string;
  totalTracks: number;
  externalUrl: string | null;
}

export interface AlbumTracksPage {
  items: Track[];
  total: number;
  limit: number;
  offset: number;
}

export interface ArtistAlbumsPage {
  items: AlbumSummary[];
  total: number;
  limit: number;
  offset: number;
  next: string | null;
}

export interface TrackPage {
  items: Track[];
  total: number;
  limit: number;
  offset: number;
  next: string | null;
}

export interface ConnectionSummary {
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
  updatedAt: number | null;
}

export const EMPTY_CONNECTION: ConnectionSummary = {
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
  updatedAt: null,
};
