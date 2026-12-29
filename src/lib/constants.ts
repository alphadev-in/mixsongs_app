import type { ActivityCategory, CampaignStatus, SmartSortKey } from '@/types/models';

export const APP_NAME = 'MixSongs';
export const APP_TAGLINE = 'Playlist management for music teams.';

export const COMPANY_NAME = 'Aelius Venture Limited';
export const COMPANY_ADDRESS = '20 Red Lion St, London WC1R 4PS, United Kingdom';
export const LEGAL_LAST_UPDATED = '29 December 2026';

export interface ScopeInfo {
  scope: string;
  label: string;
  description: string;
}

/**
 * Scopes requested during Spotify authorization. Every scope maps to a feature
 * MixSongs actually uses; nothing extra is requested.
 */
export const SPOTIFY_SCOPES: ScopeInfo[] = [
  {
    scope: 'user-read-private',
    label: 'Account basics',
    description: 'Read your Spotify user ID and plan details when Spotify provides them.',
  },
  {
    scope: 'user-read-email',
    label: 'Email address',
    description: 'Read the email on your Spotify account when Spotify provides it.',
  },
  {
    scope: 'playlist-read-private',
    label: 'Read your playlists',
    description: 'See your private playlists, their tracks and whether playlists are in your library.',
  },
  {
    scope: 'playlist-read-collaborative',
    label: 'Collaborative playlists',
    description: 'Include collaborative playlists in the playlists MixSongs can read.',
  },
  {
    scope: 'playlist-modify-public',
    label: 'Edit public playlists',
    description: 'Create and edit public playlists, and follow or unfollow playlists.',
  },
  {
    scope: 'playlist-modify-private',
    label: 'Edit private playlists',
    description: 'Create and edit private playlists in your library.',
  },
  {
    scope: 'ugc-image-upload',
    label: 'Playlist covers',
    description: 'Upload a custom cover image to playlists you own.',
  },
];

export const SPOTIFY_SCOPE_STRING = SPOTIFY_SCOPES.map((item) => item.scope).join(' ');

export const ACTIVITY_CATEGORY_LABELS: Record<ActivityCategory, string> = {
  playlist: 'Playlists',
  track: 'Tracks',
  artist: 'Artists',
  campaign: 'Campaigns',
  import_export: 'Import / Export',
  spotify: 'Spotify',
  smart: 'Smart Builder',
};

export const ACTIVITY_CATEGORY_OPTIONS: Array<{ value: ActivityCategory | 'all'; label: string }> = [
  { value: 'all', label: 'All activity' },
  { value: 'playlist', label: 'Playlists' },
  { value: 'track', label: 'Tracks' },
  { value: 'artist', label: 'Artists' },
  { value: 'smart', label: 'Smart Builder' },
  { value: 'campaign', label: 'Campaigns' },
  { value: 'import_export', label: 'Import / Export' },
  { value: 'spotify', label: 'Spotify' },
];

export const CAMPAIGN_STATUS_META: Record<CampaignStatus, { label: string; tone: 'neutral' | 'green' | 'amber' | 'blue' }> = {
  draft: { label: 'Draft', tone: 'neutral' },
  active: { label: 'Active', tone: 'green' },
  paused: { label: 'Paused', tone: 'amber' },
  completed: { label: 'Completed', tone: 'blue' },
};

export const CAMPAIGN_STATUSES: CampaignStatus[] = ['draft', 'active', 'paused', 'completed'];

export const SORT_OPTIONS: Array<{ value: SmartSortKey; label: string }> = [
  { value: 'source', label: 'Source order' },
  { value: 'title', label: 'Title' },
  { value: 'artist', label: 'Artist' },
  { value: 'album', label: 'Album' },
  { value: 'releaseDate', label: 'Release date' },
  { value: 'duration', label: 'Duration' },
  { value: 'popularity', label: 'Popularity' },
  { value: 'addedAt', label: 'Date added to playlist' },
];

/** Fixed chart palette that stays legible in both themes. */
export const CHART_COLORS = ['#1ED760', '#38BDF8', '#A78BFA', '#FBBF24', '#FB7185', '#2DD4BF', '#F97316', '#818CF8'];

export const TRACK_PAGE_SIZE = 10;
export const PLAYLIST_PAGE_SIZE = 50;
export const ALBUM_PAGE_SIZE = 10;
export const ACTIVITY_PAGE_SIZE = 25;
export const MAX_IMPORT_ROWS = 50;
