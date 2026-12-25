import type { CandidateTrack, SmartRules } from '@/types/models';
import { DEFAULT_SMART_RULES } from '@/types/models';
import type { Track } from '@/types/spotify';

export function makeTrack(overrides: Partial<Track> & { id?: string | null } = {}): Track {
  const id = overrides.id === undefined ? 'track-1' : overrides.id;
  const name = overrides.name ?? 'Test Track';
  const artists = overrides.artists ?? [{ id: 'artist-1', name: 'Test Artist' }];
  return {
    id,
    uri: overrides.uri !== undefined ? overrides.uri : id ? `spotify:track:${id}` : null,
    name,
    artists,
    artistNames: overrides.artistNames ?? artists.map((artist) => artist.name).join(', '),
    album: {
      id: 'album-1',
      name: 'Test Album',
      image: null,
      releaseDate: '2020-05-01',
      releaseYear: 2020,
      ...(overrides.album ?? {}),
    },
    durationMs: overrides.durationMs ?? 210_000,
    explicit: overrides.explicit ?? false,
    popularity: overrides.popularity !== undefined ? overrides.popularity : 50,
    externalUrl: overrides.externalUrl ?? (id ? `https://open.spotify.com/track/${id}` : null),
    isLocal: overrides.isLocal ?? false,
    isUnavailable: overrides.isUnavailable ?? false,
  };
}

export function makeCandidate(track: Track, source = 'playlist:a', addedAt: string | null = null): CandidateTrack {
  return { track, sources: [source], addedAt };
}

export function makeRules(overrides: Partial<SmartRules> = {}): SmartRules {
  return { ...DEFAULT_SMART_RULES, ...overrides };
}
