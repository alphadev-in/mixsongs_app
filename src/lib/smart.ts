import type { CandidateTrack, SmartRules, SmartSortKey } from '@/types/models';
import type { Track } from '@/types/spotify';
import { normalizeText } from '@/lib/utils';

/**
 * Pure smart-playlist engine. It receives an already-assembled candidate pool
 * (tracks gathered from playlists, artist catalogues, the workspace library
 * and manual picks) and applies the user's rules deterministically.
 *
 * `artistGenres` maps an artist id OR lower-cased artist name to genres. When a
 * genre filter is active, tracks whose artists have no known genres are
 * excluded (Spotify's Personal-tier apps do not always return genres).
 */

export interface SmartEngineContext {
  artistGenres?: Record<string, string[]>;
}

function trackGenres(track: Track, context: SmartEngineContext): string[] {
  const map = context.artistGenres ?? {};
  const genres = new Set<string>();
  for (const artist of track.artists) {
    const byId = artist.id ? map[artist.id] : undefined;
    const byName = map[artist.name.toLowerCase()];
    for (const genre of [...(byId ?? []), ...(byName ?? [])]) genres.add(genre.toLowerCase());
  }
  return [...genres];
}

function matchesGenre(track: Track, wanted: string[], context: SmartEngineContext): boolean {
  const genres = trackGenres(track, context);
  if (genres.length === 0) return false;
  return wanted.some((keyword) => {
    const needle = keyword.trim().toLowerCase();
    if (!needle) return false;
    return genres.some((genre) => genre.includes(needle));
  });
}

function compareNullableNumbers(a: number | null, b: number | null, dir: 'asc' | 'desc'): number {
  const aMissing = a === null || a === undefined || Number.isNaN(a);
  const bMissing = b === null || b === undefined || Number.isNaN(b);
  if (aMissing && bMissing) return 0;
  if (aMissing) return 1; // missing values always sort last
  if (bMissing) return -1;
  return dir === 'asc' ? a - b : b - a;
}

function compareStrings(a: string, b: string, dir: 'asc' | 'desc'): number {
  const result = a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
  return dir === 'asc' ? result : -result;
}

function sortTracks(items: CandidateTrack[], sortBy: SmartSortKey, sortDir: 'asc' | 'desc'): CandidateTrack[] {
  if (sortBy === 'source') return items;
  const indexed = items.map((item, index) => ({ item, index }));
  indexed.sort((a, b) => {
    const ta = a.item.track;
    const tb = b.item.track;
    let result = 0;
    switch (sortBy) {
      case 'title':
        result = compareStrings(ta.name, tb.name, sortDir);
        break;
      case 'artist':
        result = compareStrings(ta.artistNames, tb.artistNames, sortDir);
        break;
      case 'album':
        result = compareStrings(ta.album.name, tb.album.name, sortDir);
        break;
      case 'releaseDate': {
        const da = ta.album.releaseDate ?? '';
        const db = tb.album.releaseDate ?? '';
        if (!da && !db) result = 0;
        else if (!da) result = 1;
        else if (!db) result = -1;
        else result = sortDir === 'asc' ? da.localeCompare(db) : db.localeCompare(da);
        break;
      }
      case 'duration':
        result = compareNullableNumbers(ta.durationMs, tb.durationMs, sortDir);
        break;
      case 'popularity':
        result = compareNullableNumbers(ta.popularity, tb.popularity, sortDir);
        break;
      case 'addedAt': {
        const da = a.item.addedAt;
        const db = b.item.addedAt;
        if (!da && !db) result = 0;
        else if (!da) result = 1;
        else if (!db) result = -1;
        else result = sortDir === 'asc' ? da.localeCompare(db) : db.localeCompare(da);
        break;
      }
      default:
        result = 0;
    }
    return result !== 0 ? result : a.index - b.index;
  });
  return indexed.map((entry) => entry.item);
}

export function trackDedupeKey(track: Track): string {
  return track.uri || track.id || `${normalizeText(track.name)}|${normalizeText(track.artists[0]?.name ?? '')}`;
}

export function similarTrackKey(track: Track): string {
  return `${normalizeText(track.name)}|${normalizeText(track.artists[0]?.name ?? '')}`;
}

/** Filter + dedupe + sort + limit the candidate pool. Returns plain tracks. */
export function runSmartRules(rules: SmartRules, candidates: CandidateTrack[], context: SmartEngineContext = {}): Track[] {
  const genres = rules.genres.map((genre) => genre.trim().toLowerCase()).filter(Boolean);
  const hasPopularityFilter = rules.minPopularity !== null || rules.maxPopularity !== null;

  let result = candidates.filter(({ track }) => {
    if (rules.excludeExplicit && track.explicit) return false;
    if (rules.yearFrom !== null || rules.yearTo !== null) {
      const year = track.album.releaseYear;
      if (year === null) return false;
      if (rules.yearFrom !== null && year < rules.yearFrom) return false;
      if (rules.yearTo !== null && year > rules.yearTo) return false;
    }
    if (hasPopularityFilter) {
      if (track.popularity === null) return false;
      if (rules.minPopularity !== null && track.popularity < rules.minPopularity) return false;
      if (rules.maxPopularity !== null && track.popularity > rules.maxPopularity) return false;
    }
    if (genres.length > 0 && !matchesGenre(track, genres, context)) return false;
    return true;
  });

  if (rules.addedMonth) {
    const month = rules.addedMonth;
    result = result.filter(({ addedAt }) => typeof addedAt === 'string' && addedAt.slice(0, 7) === month);
  }

  if (rules.dedupeByUri) {
    const seen = new Set<string>();
    result = result.filter(({ track }) => {
      const key = trackDedupeKey(track);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  if (rules.dedupeSimilar) {
    const seen = new Set<string>();
    result = result.filter(({ track }) => {
      const key = similarTrackKey(track);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  const sorted = sortTracks(result, rules.sortBy, rules.sortDir);
  const limited = rules.limit !== null && rules.limit > 0 ? sorted.slice(0, rules.limit) : sorted;
  return limited.map((item) => item.track);
}

/** Convert a plain track into a candidate with provenance. */
export function toCandidate(track: Track, source: string, addedAt: string | null = null): CandidateTrack {
  return { track, sources: [source], addedAt };
}

/** Merge candidates coming from multiple sources, keeping first-seen order. */
export function mergeCandidates(existing: CandidateTrack[], incoming: CandidateTrack[]): CandidateTrack[] {
  const byKey = new Map<string, CandidateTrack>();
  const order: string[] = [];
  const add = (candidate: CandidateTrack) => {
    const key = trackDedupeKey(candidate.track);
    const current = byKey.get(key);
    if (current) {
      for (const source of candidate.sources) {
        if (!current.sources.includes(source)) current.sources.push(source);
      }
      if (!current.addedAt && candidate.addedAt) current.addedAt = candidate.addedAt;
      return;
    }
    byKey.set(key, { ...candidate, sources: [...candidate.sources] });
    order.push(key);
  };
  existing.forEach(add);
  incoming.forEach(add);
  return order.map((key) => byKey.get(key)!);
}
