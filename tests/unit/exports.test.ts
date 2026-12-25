import { describe, expect, it } from 'vitest';
import { buildWorkspaceExport } from '@/services/exports';
import { workspaceTrackToTrack } from '@/lib/trackConvert';
import type { ActivityItem, Campaign, SmartTemplate, WorkspaceArtist, WorkspacePlaylist, WorkspaceTrack } from '@/types/models';

const now = new Date('2026-06-25T10:00:00.000Z');

const playlist: WorkspacePlaylist = {
  id: 'pl-1',
  spotifyPlaylistId: 'pl-1',
  name: 'Road Trip',
  description: '',
  coverImage: null,
  ownerId: 'u1',
  ownerName: 'Me',
  artistId: null,
  public: true,
  collaborative: false,
  trackCount: 3,
  isOwned: true,
  snapshotId: null,
  source: 'spotify',
  createdAt: now,
  updatedAt: now,
  lastSyncedAt: now,
};

const track: WorkspaceTrack = {
  id: 't1',
  spotifyTrackId: 't1',
  uri: 'spotify:track:t1',
  name: 'Song One',
  artistNames: 'Artist A',
  artists: [{ id: 'a1', name: 'Artist A' }],
  album: { id: 'al1', name: 'Album', image: null, releaseDate: '2020-01-01', releaseYear: 2020 },
  durationMs: 123_000,
  explicit: false,
  popularity: 70,
  externalUrl: 'https://open.spotify.com/track/t1',
  addedAt: now,
  source: 'manual',
};

const artist: WorkspaceArtist = {
  id: 'a1',
  spotifyArtistId: 'a1',
  name: 'Artist A',
  image: null,
  genres: ['pop'],
  followers: null,
  popularity: null,
  externalUrl: null,
  addedAt: now,
  updatedAt: now,
};

const campaign: Campaign = {
  id: 'c1',
  title: 'Launch',
  description: '',
  playlistId: 'pl-1',
  playlistName: 'Road Trip',
  playlistImage: null,
  playlistUrl: null,
  coverImageUrl: null,
  status: 'active',
  startDate: '2026-06-01',
  endDate: '2026-06-30',
  slug: 'launch-abc',
  visitCount: 12,
  ownerId: 'u1',
  ownerName: 'Me',
  channels: ['Instagram'],
  createdAt: now,
  updatedAt: now,
};

const template: SmartTemplate = {
  id: 'tpl1',
  name: 'Recent',
  description: '',
  rules: {
    sourcePlaylistIds: ['pl-1'],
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
    sortBy: 'addedAt',
    sortDir: 'desc',
    limit: null,
    maxTracks: 500,
  },
  createdAt: now,
  updatedAt: now,
};

const activity: ActivityItem = {
  id: 'ev1',
  action: 'track.added',
  category: 'track',
  title: 'Added Song One',
  description: null,
  playlistId: 'pl-1',
  playlistName: 'Road Trip',
  trackId: 't1',
  entityId: null,
  entityType: null,
  timestamp: now,
  metadata: {},
};

describe('buildWorkspaceExport', () => {
  it('builds a versioned, JSON-safe backup with counts and no tokens', () => {
    const payload = buildWorkspaceExport({
      exportedAt: now,
      profile: { uid: 'u1', name: 'Me', email: 'me@example.com' },
      playlists: [playlist],
      tracks: [track],
      artists: [artist],
      campaigns: [campaign],
      templates: [template],
      activity: [activity],
    });
    expect(payload.app).toBe('MixSongs');
    expect(payload.formatVersion).toBe(1);
    expect(payload.exportedAt).toBe('2026-06-25T10:00:00.000Z');
    expect(payload.counts).toEqual({ playlists: 1, tracks: 1, artists: 1, campaigns: 1, templates: 1, activity: 1 });
    expect(payload.playlists[0].spotifyUrl).toBe('https://open.spotify.com/playlist/pl-1');
    expect(payload.tracks[0]).toMatchObject({ title: 'Song One', artist: 'Artist A', album: 'Album' });
    expect(payload.campaigns[0]).toMatchObject({ slug: 'launch-abc', landingPageVisits: 12, channels: ['Instagram'] });
    expect(payload.smartTemplates[0].rules.sortBy).toBe('addedAt');
    expect(payload.activity[0]).toMatchObject({ action: 'track.added', playlistId: 'pl-1' });

    const serialized = JSON.stringify(payload);
    expect(serialized).not.toMatch(/token|refresh|secret|password/i);
    expect(JSON.parse(serialized)).toEqual(payload);
  });

  it('handles empty workspaces and missing timestamps', () => {
    const payload = buildWorkspaceExport({
      exportedAt: now,
      profile: null,
      playlists: [{ ...playlist, updatedAt: null }],
      tracks: [{ ...track, addedAt: null }],
      artists: [],
      campaigns: [],
      templates: [],
      activity: [{ ...activity, timestamp: null }],
    });
    expect(payload.profile).toBeNull();
    expect(payload.playlists[0].updatedAt).toBeNull();
    expect(payload.tracks[0].addedAt).toBeNull();
    expect(payload.activity[0].timestamp).toBeNull();
    expect(payload.counts.tracks).toBe(1);
  });
});

describe('workspaceTrackToTrack', () => {
  it('converts a saved workspace track into the live Track shape', () => {
    const live = workspaceTrackToTrack(track);
    expect(live).toEqual({
      id: 't1',
      uri: 'spotify:track:t1',
      name: 'Song One',
      artists: track.artists,
      artistNames: 'Artist A',
      album: track.album,
      durationMs: 123_000,
      explicit: false,
      popularity: 70,
      externalUrl: 'https://open.spotify.com/track/t1',
      isLocal: false,
      isUnavailable: false,
    });
  });
});
