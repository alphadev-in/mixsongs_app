import { describe, expect, it } from 'vitest';
import {
  mergeCandidates,
  runSmartRules,
  similarTrackKey,
  toCandidate,
  trackDedupeKey,
} from '@/lib/smart';
import { makeCandidate, makeRules, makeTrack } from './helpers';

describe('smart playlist engine', () => {
  it('dedupes by URI and preserves first-seen order by default', () => {
    const a = makeCandidate(makeTrack({ id: 'a', name: 'Alpha' }));
    const b = makeCandidate(makeTrack({ id: 'b', name: 'Beta' }));
    const aDup = makeCandidate(makeTrack({ id: 'a', name: 'Alpha' }), 'playlist:b');
    const result = runSmartRules(makeRules(), [a, b, aDup]);
    expect(result.map((track) => track.id)).toEqual(['a', 'b']);
  });

  it('can keep duplicates when dedupeByUri is false and dedupeSimilar drops same title+artist', () => {
    const original = makeCandidate(makeTrack({ id: 'a', uri: 'spotify:track:a', name: 'One More Time', artists: [{ id: '1', name: 'Daft Punk' }] }));
    const otherRelease = makeCandidate(makeTrack({ id: 'a2', uri: 'spotify:track:a2', name: 'one more time!', artists: [{ id: '1', name: 'Daft Punk' }] }));
    expect(runSmartRules(makeRules({ dedupeByUri: false, dedupeSimilar: true }), [original, otherRelease])).toHaveLength(1);
    expect(runSmartRules(makeRules({ dedupeByUri: false, dedupeSimilar: false }), [original, otherRelease])).toHaveLength(2);
  });

  it('filters explicit tracks, years, popularity and genres', () => {
    const old = makeCandidate(makeTrack({ id: 'old', explicit: true, popularity: 10, album: { id: '1', name: 'A', image: null, releaseDate: '1999-01-01', releaseYear: 1999 }, artists: [{ id: 'artist-house', name: 'House Act' }] }));
    const modern = makeCandidate(makeTrack({ id: 'modern', explicit: false, popularity: 70, album: { id: '2', name: 'B', image: null, releaseDate: '2022-01-01', releaseYear: 2022 }, artists: [{ id: 'artist-house', name: 'House Act' }] }));
    const unknownYear = makeCandidate(makeTrack({ id: 'unknown', album: { id: '3', name: 'C', image: null, releaseDate: null, releaseYear: null }, popularity: 50 }));

    const context = { artistGenres: { 'artist-house': ['tech house', 'electronic'], 'Test Artist': ['pop'] } };

    expect(runSmartRules(makeRules({ excludeExplicit: true }), [old, modern, unknownYear]).map((t) => t.id)).toEqual(['modern', 'unknown']);
    expect(runSmartRules(makeRules({ yearFrom: 2000, yearTo: 2024 }), [old, modern, unknownYear]).map((t) => t.id)).toEqual(['modern']);
    expect(runSmartRules(makeRules({ minPopularity: 40, maxPopularity: 80 }), [old, modern, unknownYear]).map((t) => t.id)).toEqual(['modern', 'unknown']);
    // Tracks with unknown popularity are excluded when a popularity filter is active.
    expect(runSmartRules(makeRules({ minPopularity: 0 }), [makeCandidate(makeTrack({ id: 'nopop', popularity: null }))])).toHaveLength(0);
    // Genre filter is case-insensitive substring match and excludes unknown genres.
    expect(runSmartRules(makeRules({ genres: ['HOUSE'] }), [old, modern, unknownYear], context).map((t) => t.id)).toEqual(['old', 'modern']);
    expect(runSmartRules(makeRules({ genres: ['house'] }), [old, modern, unknownYear])).toHaveLength(0);
  });

  it('filters by addedMonth using the source playlist addedAt', () => {
    const may = makeCandidate(makeTrack({ id: 'may' }), 'p', '2026-05-14T10:00:00Z');
    const june = makeCandidate(makeTrack({ id: 'june' }), 'p', '2026-06-01T10:00:00Z');
    const noDate = makeCandidate(makeTrack({ id: 'none' }), 'p', null);
    expect(runSmartRules(makeRules({ addedMonth: '2026-05' }), [may, june, noDate]).map((t) => t.id)).toEqual(['may']);
  });

  it('sorts by multiple keys with missing values last and applies limit', () => {
    const low = makeCandidate(makeTrack({ id: 'low', durationMs: 100, popularity: null, name: 'Charlie', album: { id: '1', name: 'Zed', image: null, releaseDate: '2001-01-01', releaseYear: 2001 } }));
    const high = makeCandidate(makeTrack({ id: 'high', durationMs: 300, popularity: 90, name: 'alpha', album: { id: '2', name: 'Beta', image: null, releaseDate: '2020-01-01', releaseYear: 2020 } }));
    const mid = makeCandidate(makeTrack({ id: 'mid', durationMs: 200, popularity: 40, name: 'Bravo', album: { id: '3', name: 'Alpha', image: null, releaseDate: null, releaseYear: null } }));
    const pool = [low, high, mid];

    expect(runSmartRules(makeRules({ sortBy: 'title', sortDir: 'asc' }), pool).map((t) => t.id)).toEqual(['high', 'mid', 'low']);
    expect(runSmartRules(makeRules({ sortBy: 'title', sortDir: 'desc' }), pool).map((t) => t.id)).toEqual(['low', 'mid', 'high']);
    expect(runSmartRules(makeRules({ sortBy: 'duration', sortDir: 'desc' }), pool).map((t) => t.id)).toEqual(['high', 'mid', 'low']);
    // Popularity: null (low) sorts last in both directions.
    expect(runSmartRules(makeRules({ sortBy: 'popularity', sortDir: 'asc' }), pool).map((t) => t.id)).toEqual(['mid', 'high', 'low']);
    // Missing release dates always sort last.
    expect(runSmartRules(makeRules({ sortBy: 'releaseDate', sortDir: 'asc' }), pool).map((t) => t.id)).toEqual(['low', 'high', 'mid']);
    expect(runSmartRules(makeRules({ sortBy: 'releaseDate', sortDir: 'desc' }), pool).map((t) => t.id)).toEqual(['high', 'low', 'mid']);
    // source sort keeps pool order.
    expect(runSmartRules(makeRules({ sortBy: 'source' }), pool).map((t) => t.id)).toEqual(['low', 'high', 'mid']);
    // limit slices after sorting.
    expect(runSmartRules(makeRules({ sortBy: 'duration', sortDir: 'asc', limit: 2 }), pool).map((t) => t.id)).toEqual(['low', 'mid']);
    // limit 0 / null means unlimited.
    expect(runSmartRules(makeRules({ limit: 0 }), pool)).toHaveLength(3);
  });

  it('sorts addedAt strings with missing values last', () => {
    const a = makeCandidate(makeTrack({ id: 'a' }), 'p', '2026-01-02');
    const b = makeCandidate(makeTrack({ id: 'b' }), 'p', '2026-03-01');
    const c = makeCandidate(makeTrack({ id: 'c' }), 'p', null);
    expect(runSmartRules(makeRules({ sortBy: 'addedAt', sortDir: 'asc' }), [c, b, a]).map((t) => t.id)).toEqual(['a', 'b', 'c']);
    expect(runSmartRules(makeRules({ sortBy: 'addedAt', sortDir: 'desc' }), [c, a, b]).map((t) => t.id)).toEqual(['b', 'a', 'c']);
  });

  it('matches genres by artist name as well as id', () => {
    const track = makeCandidate(makeTrack({ id: 'x', artists: [{ id: null, name: 'Local Hero' }] }));
    const result = runSmartRules(makeRules({ genres: ['synth'] }), [track], { artistGenres: { 'local hero': ['synthwave'] } });
    expect(result).toHaveLength(1);
  });

  it('builds dedupe keys and merges candidates keeping first-seen order and sources', () => {
    const t1 = makeTrack({ id: 'a' });
    expect(trackDedupeKey(t1)).toBe('spotify:track:a');
    expect(trackDedupeKey(makeTrack({ id: null, name: 'Hello!', artists: [{ id: '1', name: 'Adele' }] }))).toBe('hello|adele');
    expect(similarTrackKey(makeTrack({ id: 'z', name: 'Hello!', artists: [{ id: '1', name: 'Adele' }] }))).toBe('hello|adele');

    const first = toCandidate(t1, 'playlist:a');
    const incomingDuplicate = { track: t1, sources: ['library'], addedAt: '2026-01-01' };
    const other = toCandidate(makeTrack({ id: 'b' }), 'playlist:b');
    const merged = mergeCandidates([first], [incomingDuplicate, other]);
    expect(merged.map((c) => c.track.id)).toEqual(['a', 'b']);
    expect(merged[0].sources).toEqual(['playlist:a', 'library']);
    expect(merged[0].addedAt).toBe('2026-01-01');
    // Original objects are not mutated.
    expect(first.sources).toEqual(['playlist:a']);
  });
});
