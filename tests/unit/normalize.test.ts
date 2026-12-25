import { describe, expect, it } from 'vitest';
import {
  normalizeAlbumSummary,
  normalizeArtist,
  normalizeArtistAlbumsPage,
  normalizePlaylistDetails,
  normalizePlaylistItem,
  normalizePlaylistItemsPage,
  normalizePlaylistPage,
  normalizePlaylistSummary,
  normalizeTrack,
  normalizeTrackPage,
  parseReleaseYear,
  pickImage,
  unavailableTrack,
} from '@/spotify/normalize';

const rawTrack = {
  id: 'track-1',
  uri: 'spotify:track:track-1',
  name: 'One More Time',
  artists: [
    { id: 'artist-1', name: 'Daft Punk' },
    { name: '' },
    null,
  ],
  album: {
    id: 'album-1',
    name: 'Discovery',
    release_date: '2001-03-12',
    images: [{ url: '' }, { url: 'https://img.example/discovery.jpg' }],
  },
  duration_ms: 320_000,
  explicit: false,
  popularity: 85,
  external_urls: { spotify: 'https://open.spotify.com/track/track-1' },
};

describe('normalizeTrack', () => {
  it('normalises a full Spotify track', () => {
    const track = normalizeTrack(rawTrack);
    expect(track).toMatchObject({
      id: 'track-1',
      uri: 'spotify:track:track-1',
      name: 'One More Time',
      artistNames: 'Daft Punk, Unknown artist',
      durationMs: 320_000,
      explicit: false,
      popularity: 85,
      isLocal: false,
      isUnavailable: false,
    });
    expect(track.artists).toEqual([
      { id: 'artist-1', name: 'Daft Punk' },
      { id: null, name: 'Unknown artist' },
    ]);
    expect(track.album).toEqual({
      id: 'album-1',
      name: 'Discovery',
      image: 'https://img.example/discovery.jpg',
      releaseDate: '2001-03-12',
      releaseYear: 2001,
    });
  });

  it('omits popularity when Spotify (Personal tier) does not send it', () => {
    const { popularity, ...withoutPopularity } = rawTrack;
    void popularity;
    expect(normalizeTrack(withoutPopularity).popularity).toBeNull();
  });

  it('handles missing/null payloads and Personal-tier fields', () => {
    expect(normalizeTrack(null)).toEqual(unavailableTrack());
    const sparse = normalizeTrack({ name: 'Mystery', artists: [], duration_ms: 0 });
    expect(sparse).toMatchObject({
      id: null,
      artistNames: 'Unknown artist',
      durationMs: 0,
      popularity: null,
      externalUrl: null,
      isUnavailable: true,
      album: { name: 'Unknown album', image: null, releaseDate: null, releaseYear: null },
    });
    expect(normalizeTrack({ id: 'no-name' }).isUnavailable).toBe(true);
    expect(normalizeTrack({ id: 'no-name' }).name).toBe('Unavailable track');
    expect(normalizeTrack({ id: 'x', name: 'No external', external_urls: {} }).externalUrl).toBe('https://open.spotify.com/track/x');
  });

  it('flags local files via is_local or uri', () => {
    const local = normalizeTrack({ name: 'My Local File', uri: 'spotify:local:artist:album:song:123', is_local: true });
    expect(local.isLocal).toBe(true);
    expect(normalizeTrack({ name: 'x', uri: 'spotify:local:a:b:c:1' }).isLocal).toBe(true);
  });
});

describe('playlist item normalisation', () => {
  it('reads current `item` and legacy `track` shapes', () => {
    const current = normalizePlaylistItem({ added_at: '2026-01-02T03:04:05Z', added_by: { id: 'user-1' }, item: rawTrack }, 7);
    expect(current.position).toBe(7);
    expect(current.track.name).toBe('One More Time');
    expect(current.addedAt).toBe('2026-01-02T03:04:05Z');
    expect(current.addedBy).toBe('user-1');

    const legacy = normalizePlaylistItem({ track: rawTrack }, 0);
    expect(legacy.track.id).toBe('track-1');
    expect(legacy.addedAt).toBeNull();
  });

  it('treats null items as unavailable and local entries as playable local files', () => {
    const missing = normalizePlaylistItem({ item: null, track: null }, 2);
    expect(missing.track.isUnavailable).toBe(true);
    const local = normalizePlaylistItem({ is_local: true, item: { name: 'Local', uri: 'spotify:local:a:b:c:1' } }, 3);
    expect(local.track.isLocal).toBe(true);
    expect(local.track.isUnavailable).toBe(false);
  });
});

describe('playlist normalisation', () => {
  const rawPlaylist = {
    id: 'pl-1',
    name: 'Road Trip',
    description: 'Windows down',
    owner: { id: 'me', display_name: 'Me' },
    images: [{ url: 'https://img.example/cover.jpg' }],
    public: true,
    collaborative: false,
    snapshot_id: 'snap-1',
    followers: { total: 42 },
    items: { total: 12 },
  };

  it('normalises summary and details with ownership and totals', () => {
    const mine = normalizePlaylistSummary(rawPlaylist, 'me');
    expect(mine).toMatchObject({ id: 'pl-1', name: 'Road Trip', trackCount: 12, isOwned: true, public: true, coverImage: 'https://img.example/cover.jpg' });
    expect(mine.externalUrl).toBe('https://open.spotify.com/playlist/pl-1');
    expect(mine.uri).toBe('spotify:playlist:pl-1');
    expect(normalizePlaylistSummary(rawPlaylist, 'someone-else').isOwned).toBe(false);
    expect(normalizePlaylistDetails(rawPlaylist, 'me').followers).toBe(42);
  });

  it('supports legacy tracks.total and tolerates missing fields', () => {
    const legacy = normalizePlaylistSummary({ id: 'pl-2', name: '', owner: {}, tracks: { total: 3 }, images: null }, 'me');
    expect(legacy).toMatchObject({ id: 'pl-2', name: 'Untitled playlist', trackCount: 3, ownerName: 'Unknown owner', public: null, coverImage: null });
    expect(normalizePlaylistSummary({}, 'me').id).toBe('');
    expect(normalizePlaylistSummary({}, null).isOwned).toBe(false);
    expect(normalizePlaylistDetails({ id: 'x', followers: {} }, null).followers).toBeNull();
  });

  it('normalises playlist pages', () => {
    const page = normalizePlaylistPage({ items: [rawPlaylist, { name: 'no id' }], total: 2, limit: 50, offset: 0, next: 'https://api/v1/me/playlists?offset=50' }, 'me');
    expect(page.items).toHaveLength(1);
    expect(page.total).toBe(2);
    expect(page.next).toContain('offset=50');
    expect(normalizePlaylistPage({}, 'me')).toEqual({ items: [], total: 0, limit: 0, offset: 0, next: null });
  });

  it('normalises playlist item pages with offsets', () => {
    const page = normalizePlaylistItemsPage({ items: [{ item: rawTrack }, { item: null }], total: 2, limit: 2, offset: 2, next: null }, 2);
    expect(page.items.map((item) => item.position)).toEqual([2, 3]);
    expect(page).toMatchObject({ total: 2, limit: 2, offset: 2, next: null });
    expect(normalizePlaylistItemsPage({}).items).toEqual([]);
  });
});

describe('artist and album normalisation', () => {
  it('keeps Personal-tier omissions as null / empty arrays', () => {
    const artist = normalizeArtist({ id: 'artist-1', name: 'Daft Punk', genres: ['electronic', 42, null], images: [{ url: 'https://img.example/artist.jpg' }] });
    expect(artist).toEqual({
      id: 'artist-1',
      name: 'Daft Punk',
      image: 'https://img.example/artist.jpg',
      followers: null,
      popularity: null,
      genres: ['electronic'],
      externalUrl: 'https://open.spotify.com/artist/artist-1',
    });
    // Personal-tier payloads may omit all of these fields without errors.
    expect(normalizeArtist({ id: 'artist-2', name: 'Minimal' })).toMatchObject({ followers: null, popularity: null, genres: [], image: null });
    expect(normalizeArtist({}).name).toBe('Unknown artist');
    expect(normalizeArtist({ id: 'a', name: 'X', followers: { total: 10 }, popularity: 4 }).followers).toBe(10);
  });

  it('normalises artist albums and track pages with next links', () => {
    const albums = normalizeArtistAlbumsPage({
      items: [
        { id: 'al-1', name: 'Discovery', album_type: 'album', release_date: '2001-03-12', total_tracks: 14, images: [{ url: 'https://img.example/a.jpg' }], artists: [{ id: 'artist-1', name: 'Daft Punk' }], external_urls: { spotify: 'https://open.spotify.com/album/al-1' } },
        { name: 'No id' },
      ],
      total: 30,
      limit: 10,
      offset: 0,
      next: 'https://api.spotify.com/v1/artists/artist-1/albums?offset=10&limit=10',
    });
    expect(albums.items).toHaveLength(1);
    expect(albums.items[0]).toEqual({
      id: 'al-1',
      name: 'Discovery',
      albumType: 'album',
      releaseDate: '2001-03-12',
      releaseYear: 2001,
      cover: 'https://img.example/a.jpg',
      artists: [{ id: 'artist-1', name: 'Daft Punk' }],
      artistNames: 'Daft Punk',
      totalTracks: 14,
      externalUrl: 'https://open.spotify.com/album/al-1',
    });
    expect(albums.next).toContain('offset=10');
    expect(normalizeArtistAlbumsPage({}).next).toBeNull();

    const trackPage = normalizeTrackPage({ items: [rawTrack], total: 1, next: null }, 10, 20);
    expect(trackPage).toMatchObject({ total: 1, limit: 10, offset: 20, next: null });
    expect(trackPage.items[0].name).toBe('One More Time');
  });

  it('normalises album summaries defensively', () => {
    expect(normalizeAlbumSummary({ id: 'a', name: 'X' })).toMatchObject({ albumType: 'album', releaseDate: '', totalTracks: 0, releaseYear: null, cover: null, artists: [], artistNames: 'Unknown artist', externalUrl: null });
  });
});

describe('small helpers', () => {
  it('picks the first usable image and parses release years', () => {
    expect(pickImage([{ url: '' }, { url: 'https://x/1.jpg' }])).toBe('https://x/1.jpg');
    expect(pickImage(null)).toBeNull();
    expect(parseReleaseYear('2024-02-29')).toBe(2024);
    expect(parseReleaseYear(null)).toBeNull();
    expect(parseReleaseYear('unknown')).toBeNull();
  });
});
