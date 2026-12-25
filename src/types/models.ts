import type { Track, TrackAlbum, TrackArtist } from './spotify';

export type ThemePreference = 'dark' | 'light' | 'system';

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  photoURL: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  spotifyConnected: boolean;
  onboarded?: boolean;
}

export interface Preferences {
  theme: ThemePreference;
  defaultPublic: boolean;
  defaultCollaborative: boolean;
  confirmDestructive: boolean;
  compactRows: boolean;
  activityLogging: boolean;
  updatedAt?: Date | null;
}

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'dark',
  defaultPublic: false,
  defaultCollaborative: false,
  confirmDestructive: true,
  compactRows: false,
  activityLogging: true,
  updatedAt: null,
};

/** A playlist tracked in the user's MixSongs workspace (metadata cache + linkage). */
export interface WorkspacePlaylist {
  id: string;
  spotifyPlaylistId: string;
  name: string;
  description: string;
  coverImage: string | null;
  ownerId: string | null;
  ownerName: string | null;
  artistId: string | null;
  public: boolean | null;
  collaborative: boolean;
  trackCount: number;
  isOwned: boolean;
  snapshotId: string | null;
  source: string | null;
  createdAt: Date | null;
  updatedAt: Date | null;
  lastSyncedAt: Date | null;
}

export interface WorkspaceArtist {
  id: string;
  spotifyArtistId: string;
  name: string;
  image: string | null;
  genres: string[];
  followers: number | null;
  popularity: number | null;
  externalUrl: string | null;
  addedAt: Date | null;
  updatedAt: Date | null;
}

/** A track saved to the workspace track library. */
export interface WorkspaceTrack {
  id: string;
  spotifyTrackId: string;
  uri: string | null;
  name: string;
  artistNames: string;
  artists: TrackArtist[];
  album: TrackAlbum;
  durationMs: number;
  explicit: boolean;
  popularity: number | null;
  externalUrl: string | null;
  addedAt: Date | null;
  source: string | null;
}

export type ActivityCategory = 'playlist' | 'track' | 'artist' | 'campaign' | 'import_export' | 'spotify' | 'smart';

export interface ActivityItem {
  id: string;
  action: string;
  category: ActivityCategory;
  title: string;
  description: string | null;
  playlistId: string | null;
  playlistName: string | null;
  trackId: string | null;
  entityId: string | null;
  entityType: string | null;
  timestamp: Date | null;
  metadata: Record<string, unknown>;
}

/** Activity metadata for track add/remove operations (used by analytics). */
export interface ActivityTrackRef {
  id: string;
  name: string;
  artist: string;
}

export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed';

export interface Campaign {
  id: string;
  title: string;
  description: string;
  playlistId: string;
  playlistName: string;
  playlistImage: string | null;
  playlistUrl: string | null;
  coverImageUrl: string | null;
  status: CampaignStatus;
  /** YYYY-MM-DD (inclusive). */
  startDate: string;
  endDate: string;
  slug: string;
  visitCount: number;
  ownerId: string;
  ownerName: string | null;
  channels: string[];
  createdAt: Date | null;
  updatedAt: Date | null;
}

/** Sanitised, publicly readable campaign document (publicCampaigns/{slug}). */
export interface PublicCampaign {
  slug: string;
  ownerId: string;
  ownerName: string | null;
  title: string;
  description: string;
  playlistId: string;
  playlistName: string;
  playlistImage: string | null;
  playlistUrl: string | null;
  coverImageUrl: string | null;
  status: CampaignStatus;
  startDate: string;
  endDate: string;
  visitCount: number;
  dailyVisits: Record<string, number>;
  lastVisitAt: number | null;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export type SmartSourceKind = 'playlists' | 'artists' | 'workspace' | 'manual';

export type SmartSortKey = 'source' | 'title' | 'artist' | 'album' | 'releaseDate' | 'duration' | 'popularity' | 'addedAt';

export interface SmartRules {
  /** Playlists whose tracks are used as the candidate pool. */
  sourcePlaylistIds: string[];
  /** Managed artists whose catalogue (via Spotify search) is added to the candidate pool. */
  sourceArtistIds: string[];
  /** Include tracks saved in the workspace library. */
  includeWorkspaceTracks: boolean;
  /** Include manually picked tracks. */
  manualTracks: Track[];
  /** Genre keywords matched against artist genres when Spotify provides them. */
  genres: string[];
  yearFrom: number | null;
  yearTo: number | null;
  minPopularity: number | null;
  maxPopularity: number | null;
  excludeExplicit: boolean;
  /** 'YYYY-MM' — keep tracks that were added to their source playlist in this month. */
  addedMonth: string | null;
  dedupeByUri: boolean;
  /** Also drop tracks that share the same normalised title + primary artist. */
  dedupeSimilar: boolean;
  sortBy: SmartSortKey;
  sortDir: 'asc' | 'desc';
  limit: number | null;
  /** Safety cap on how many source tracks are fetched. */
  maxTracks: number;
}

export const DEFAULT_SMART_RULES: SmartRules = {
  sourcePlaylistIds: [],
  sourceArtistIds: [],
  includeWorkspaceTracks: false,
  manualTracks: [],
  genres: [],
  yearFrom: null,
  yearTo: null,
  minPopularity: null,
  maxPopularity: null,
  excludeExplicit: false,
  addedMonth: null,
  dedupeByUri: true,
  dedupeSimilar: false,
  sortBy: 'source',
  sortDir: 'asc',
  limit: null,
  maxTracks: 500,
};

export interface SmartTemplate {
  id: string;
  name: string;
  description: string;
  rules: SmartRules;
  createdAt: Date | null;
  updatedAt: Date | null;
}

export interface WorkspaceCounts {
  playlists: number;
  artists: number;
  tracks: number;
  campaigns: number;
  templates: number;
}

/** A track together with where it was found (used by the smart playlist engine). */
export interface CandidateTrack {
  track: Track;
  sources: string[];
  addedAt: string | null;
}
