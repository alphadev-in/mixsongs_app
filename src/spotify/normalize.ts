import type {
  AlbumSummary,
  Artist,
  ArtistAlbumsPage,
  ArtistPage,
  PlaylistDetails,
  PlaylistItem,
  PlaylistItemsPage,
  PlaylistPage,
  PlaylistSummary,
  Track,
  TrackAlbum,
  TrackArtist,
  TrackPage,
} from '@/types/spotify';

/**
 * Normalisers that turn raw Spotify Web API payloads into the stable shapes the
 * UI consumes. They tolerate every documented variation:
 *  - playlist entries use `item` (current) or `track` (deprecated alias) or null
 *  - local files have no Spotify ID, no images and no links
 *  - paging totals live in `items.total` (current) or `tracks.total` (legacy)
 *  - followers, popularity, genres, email, country and product are optional and
 *    are often omitted for Personal-tier apps
 */

// Raw payloads are intentionally loosely typed.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Raw = Record<string, any>;

export function pickImage(images: Raw[] | undefined | null): string | null {
  if (!Array.isArray(images)) return null;
  const found = images.find((image) => image && typeof image.url === 'string' && image.url.length > 0);
  return found?.url ?? null;
}

export function parseReleaseYear(date: string | null | undefined): number | null {
  if (!date) return null;
  const match = /^(\d{4})/.exec(date);
  return match ? Number(match[1]) : null;
}

function normalizeTrackArtists(raw: Raw[] | undefined | null): TrackArtist[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((artist) => artist && typeof artist === 'object')
    .map((artist) => ({
      id: typeof artist.id === 'string' ? artist.id : null,
      name: typeof artist.name === 'string' && artist.name ? artist.name : 'Unknown artist',
    }));
}

export function normalizeAlbum(raw: Raw | undefined | null): TrackAlbum {
  return {
    id: typeof raw?.id === 'string' ? raw.id : null,
    name: typeof raw?.name === 'string' && raw.name ? raw.name : 'Unknown album',
    image: pickImage(raw?.images),
    releaseDate: typeof raw?.release_date === 'string' ? raw.release_date : null,
    releaseYear: parseReleaseYear(raw?.release_date),
  };
}

export function unavailableTrack(name = 'Unavailable track'): Track {
  return {
    id: null,
    uri: null,
    name,
    artists: [],
    artistNames: 'Unknown artist',
    album: { id: null, name: 'Unknown album', image: null, releaseDate: null, releaseYear: null },
    durationMs: 0,
    explicit: false,
    popularity: null,
    externalUrl: null,
    isLocal: false,
    isUnavailable: true,
  };
}

export function normalizeTrack(raw: Raw | undefined | null): Track {
  if (!raw || typeof raw !== 'object') return unavailableTrack();
  const uri = typeof raw.uri === 'string' ? raw.uri : null;
  const isLocal = Boolean(raw.is_local) || (uri?.startsWith('spotify:local:') ?? false);
  const artists = normalizeTrackArtists(raw.artists);
  const id = typeof raw.id === 'string' ? raw.id : null;
  const name = typeof raw.name === 'string' && raw.name ? raw.name : 'Unavailable track';
  return {
    id,
    uri,
    name,
    artists,
    artistNames: artists.length > 0 ? artists.map((artist) => artist.name).join(', ') : 'Unknown artist',
    album: normalizeAlbum(raw.album),
    durationMs: typeof raw.duration_ms === 'number' && raw.duration_ms > 0 ? raw.duration_ms : 0,
    explicit: Boolean(raw.explicit),
    popularity: typeof raw.popularity === 'number' ? raw.popularity : null,
    externalUrl: typeof raw.external_urls?.spotify === 'string' ? raw.external_urls.spotify : id ? `https://open.spotify.com/track/${id}` : null,
    isLocal,
    isUnavailable: !raw.name || (!id && !isLocal),
  };
}

export function normalizePlaylistItem(raw: Raw, position: number): PlaylistItem {
  const entry = raw?.item ?? raw?.track ?? null;
  const isLocal = Boolean(raw?.is_local || entry?.is_local || (typeof entry?.uri === 'string' && entry.uri.startsWith('spotify:local:')));
  const track = normalizeTrack(entry);
  if (isLocal) {
    track.isLocal = true;
    track.isUnavailable = false;
  }
  return {
    position,
    track,
    addedAt: typeof raw?.added_at === 'string' ? raw.added_at : null,
    addedBy: raw?.added_by?.id ?? raw?.added_by?.display_name ?? null,
  };
}

export function normalizePlaylistSummary(raw: Raw, currentUserId: string | null): PlaylistSummary {
  const ownerId = typeof raw?.owner?.id === 'string' ? raw.owner.id : '';
  const ownerName = raw?.owner?.display_name || raw?.owner?.id || 'Unknown owner';
  const trackCount = typeof raw?.items?.total === 'number' ? raw.items.total : typeof raw?.tracks?.total === 'number' ? raw.tracks.total : 0;
  const id = typeof raw?.id === 'string' ? raw.id : '';
  return {
    id,
    name: typeof raw?.name === 'string' && raw.name ? raw.name : 'Untitled playlist',
    description: typeof raw?.description === 'string' ? raw.description : '',
    coverImage: pickImage(raw?.images),
    ownerId,
    ownerName,
    public: typeof raw?.public === 'boolean' ? raw.public : null,
    collaborative: Boolean(raw?.collaborative),
    trackCount,
    snapshotId: typeof raw?.snapshot_id === 'string' ? raw.snapshot_id : null,
    externalUrl: raw?.external_urls?.spotify || (id ? `https://open.spotify.com/playlist/${id}` : 'https://open.spotify.com'),
    uri: raw?.uri || (id ? `spotify:playlist:${id}` : ''),
    isOwned: Boolean(currentUserId && ownerId === currentUserId),
  };
}

export function normalizePlaylistDetails(raw: Raw, currentUserId: string | null): PlaylistDetails {
  const summary = normalizePlaylistSummary(raw, currentUserId);
  return {
    ...summary,
    followers: typeof raw?.followers?.total === 'number' ? raw.followers.total : null,
  };
}

export function normalizePlaylistPage(raw: Raw, currentUserId: string | null): PlaylistPage {
  const items = Array.isArray(raw?.items) ? raw.items.map((item: Raw) => normalizePlaylistSummary(item, currentUserId)).filter((item: PlaylistSummary) => item.id) : [];
  return {
    items,
    total: typeof raw?.total === 'number' ? raw.total : items.length,
    limit: typeof raw?.limit === 'number' ? raw.limit : items.length,
    offset: typeof raw?.offset === 'number' ? raw.offset : 0,
    next: typeof raw?.next === 'string' ? raw.next : null,
  };
}

export function normalizePlaylistItemsPage(raw: Raw, offset = 0): PlaylistItemsPage {
  const rawItems: Raw[] = Array.isArray(raw?.items) ? raw.items : [];
  const items = rawItems.map((entry, index) => normalizePlaylistItem(entry, offset + index));
  return {
    items,
    total: typeof raw?.total === 'number' ? raw.total : items.length,
    limit: typeof raw?.limit === 'number' ? raw.limit : items.length,
    offset: typeof raw?.offset === 'number' ? raw.offset : offset,
    next: typeof raw?.next === 'string' ? raw.next : null,
  };
}

export function normalizeArtist(raw: Raw): Artist {
  return {
    id: typeof raw?.id === 'string' ? raw.id : '',
    name: typeof raw?.name === 'string' && raw.name ? raw.name : 'Unknown artist',
    image: pickImage(raw?.images),
    followers: typeof raw?.followers?.total === 'number' ? raw.followers.total : null,
    popularity: typeof raw?.popularity === 'number' ? raw.popularity : null,
    genres: Array.isArray(raw?.genres) ? raw.genres.filter((genre: unknown): genre is string => typeof genre === 'string') : [],
    externalUrl: typeof raw?.external_urls?.spotify === 'string' ? raw.external_urls.spotify : typeof raw?.id === 'string' ? `https://open.spotify.com/artist/${raw.id}` : null,
  };
}

export function normalizeArtistPage(raw: Raw): ArtistPage {
  const items = Array.isArray(raw?.artists?.items) ? raw.artists.items.map((artist: Raw) => normalizeArtist(artist)).filter((artist: Artist) => artist.id) : [];
  return {
    items,
    total: typeof raw?.artists?.total === 'number' ? raw.artists.total : items.length,
    limit: typeof raw?.artists?.limit === 'number' ? raw.artists.limit : items.length,
    offset: typeof raw?.artists?.offset === 'number' ? raw.artists.offset : 0,
  };
}

export function normalizeAlbumSummary(raw: Raw): AlbumSummary {
  const artists = normalizeTrackArtists(raw?.artists);
  return {
    id: typeof raw?.id === 'string' ? raw.id : '',
    name: typeof raw?.name === 'string' && raw.name ? raw.name : 'Untitled release',
    albumType: typeof raw?.album_type === 'string' ? raw.album_type : 'album',
    releaseDate: typeof raw?.release_date === 'string' ? raw.release_date : '',
    releaseYear: parseReleaseYear(raw?.release_date),
    cover: pickImage(raw?.images),
    artists,
    artistNames: artists.length > 0 ? artists.map((artist) => artist.name).join(', ') : 'Unknown artist',
    totalTracks: typeof raw?.total_tracks === 'number' ? raw.total_tracks : 0,
    externalUrl: typeof raw?.external_urls?.spotify === 'string' ? raw.external_urls.spotify : null,
  };
}

export function normalizeArtistAlbumsPage(raw: Raw): ArtistAlbumsPage {
  const items = Array.isArray(raw?.items) ? raw.items.map((album: Raw) => normalizeAlbumSummary(album)).filter((album: AlbumSummary) => album.id) : [];
  return {
    items,
    total: typeof raw?.total === 'number' ? raw.total : items.length,
    limit: typeof raw?.limit === 'number' ? raw.limit : items.length,
    offset: typeof raw?.offset === 'number' ? raw.offset : 0,
    next: typeof raw?.next === 'string' ? raw.next : null,
  };
}

export function normalizeTrackPage(raw: Raw, limit: number, offset: number): TrackPage {
  const items = Array.isArray(raw?.items) ? raw.items.map((track: Raw) => normalizeTrack(track)) : [];
  return {
    items,
    total: typeof raw?.total === 'number' ? raw.total : items.length,
    limit,
    offset,
    next: typeof raw?.next === 'string' ? raw.next : null,
  };
}
