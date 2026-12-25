import { describe, expect, it } from 'vitest';
import {
  computeReorderPayload,
  MAX_IMPORT_ROWS,
  moveItem,
  parseLineEntry,
  parseSpotifyPlaylistRef,
  parseTrackList,
} from '@/lib/importers';

describe('parseSpotifyPlaylistRef', () => {
  const id = '37i9dQZF1DXcBWIGoYBM5M';

  it('accepts URLs, URIs and raw IDs', () => {
    expect(parseSpotifyPlaylistRef(`https://open.spotify.com/playlist/${id}?si=abc123`)).toBe(id);
    expect(parseSpotifyPlaylistRef(`https://open.spotify.com/intl-de/playlist/${id}`)).toBe(id);
    expect(parseSpotifyPlaylistRef(`http://play.spotify.com/playlist/${id}`)).toBe(id);
    expect(parseSpotifyPlaylistRef(`spotify:playlist:${id}`)).toBe(id);
    expect(parseSpotifyPlaylistRef(`spotify:user:someone:playlist:${id}`)).toBe(id);
    expect(parseSpotifyPlaylistRef(`  ${id}  `)).toBe(id);
    // Base64url IDs may contain '-' and '_'.
    expect(parseSpotifyPlaylistRef('https://open.spotify.com/playlist/pl-collab-1?si=e2e')).toBe('pl-collab-1');
    expect(parseSpotifyPlaylistRef('spotify:playlist:37i9dQZF1DX-cWIGoYBM5M')).toBe('37i9dQZF1DX-cWIGoYBM5M');
  });

  it('rejects other URLs and garbage', () => {
    expect(parseSpotifyPlaylistRef('')).toBeNull();
    expect(parseSpotifyPlaylistRef('https://open.spotify.com/album/abc')).toBeNull();
    expect(parseSpotifyPlaylistRef('spotify:track:abc')).toBeNull();
    expect(parseSpotifyPlaylistRef('not a playlist')).toBeNull();
    expect(parseSpotifyPlaylistRef('https://evil.example/playlist/abc')).toBeNull();
    expect(parseSpotifyPlaylistRef('short')).toBeNull();
  });
});

describe('parseLineEntry', () => {
  it('parses "Artist - Title" with common dash styles', () => {
    expect(parseLineEntry('Daft Punk - One More Time')).toEqual({ artist: 'Daft Punk', title: 'One More Time' });
    expect(parseLineEntry('Disclosure – Latch')).toEqual({ artist: 'Disclosure', title: 'Latch' });
    expect(parseLineEntry('Fred again.. — Delilah')).toEqual({ artist: 'Fred again..', title: 'Delilah' });
    expect(parseLineEntry('Artist\tTitle')).toEqual({ artist: 'Artist', title: 'Title' });
    expect(parseLineEntry('Artist | Title')).toEqual({ artist: 'Artist', title: 'Title' });
    expect(parseLineEntry('  ')).toBeNull();
    expect(parseLineEntry('Just a title')).toBeNull();
    expect(parseLineEntry(' - Missing artist')).toBeNull();
  });
});

describe('parseTrackList', () => {
  it('parses plain "Artist - Title" lines and reports skipped lines', () => {
    const parsed = parseTrackList('Daft Punk - One More Time\n\nbad line\nDisclosure - Latch');
    expect(parsed.format).toBe('csv');
    expect(parsed.rows).toEqual([
      { artist: 'Daft Punk', title: 'One More Time' },
      { artist: 'Disclosure', title: 'Latch' },
    ]);
    expect(parsed.totalRows).toBe(2);
    expect(parsed.skipped).toBe(1);
    expect(parsed.truncated).toBe(false);
  });

  it('parses a CSV with header, quoted commas and reordered columns', () => {
    const csv = 'artist,title,album\n"Earth, Wind & Fire",September,"The Best of, Vol. 1"\nDaft Punk,One More Time,Discovery\n,Missing Artist,\n';
    const parsed = parseTrackList(csv);
    expect(parsed.rows).toEqual([
      { artist: 'Earth, Wind & Fire', title: 'September', album: 'The Best of, Vol. 1' },
      { artist: 'Daft Punk', title: 'One More Time', album: 'Discovery' },
    ]);
    expect(parsed.skipped).toBe(1);
  });

  it('parses TSV and semicolon-delimited headers', () => {
    expect(parseTrackList('title\tartist\nSong A\tArtist A').rows).toEqual([{ title: 'Song A', artist: 'Artist A' }]);
    expect(parseTrackList('name;artists\nSong B;Artist B').rows).toEqual([{ title: 'Song B', artist: 'Artist B' }]);
  });

  it('parses JSON arrays, string arrays and MixSongs workspace exports', () => {
    const json = JSON.stringify([
      { title: 'Song A', artist: 'Artist A', album: 'Album A' },
      { name: 'Song B', artists: 'Artist B' },
      'Artist C - Song C',
      { title: 'No artist' },
    ]);
    const parsed = parseTrackList(json);
    expect(parsed.format).toBe('json');
    expect(parsed.rows).toEqual([
      { title: 'Song A', artist: 'Artist A', album: 'Album A' },
      { title: 'Song B', artist: 'Artist B' },
      { title: 'Song C', artist: 'Artist C' },
    ]);
    expect(parsed.skipped).toBe(1);

    const backup = JSON.stringify({
      app: 'MixSongs',
      tracks: [
        { title: 'Exported One', artist: 'Artist One', album: 'Album' },
        { title: 'Exported Two', artist: 'Artist Two' },
      ],
    });
    expect(parseTrackList(backup).rows).toHaveLength(2);
  });

  it('caps rows at maxRows and reports truncation', () => {
    const lines = Array.from({ length: MAX_IMPORT_ROWS + 7 }, (_, i) => `Artist ${i} - Song ${i}`).join('\n');
    const parsed = parseTrackList(lines);
    expect(parsed.rows).toHaveLength(MAX_IMPORT_ROWS);
    expect(parsed.totalRows).toBe(MAX_IMPORT_ROWS + 7);
    expect(parsed.truncated).toBe(true);
    expect(parseTrackList(lines, 3).rows).toHaveLength(3);
  });

  it('throws helpful errors for empty or unusable input', () => {
    expect(() => parseTrackList('   ')).toThrow(/first/i);
    expect(() => parseTrackList('not json at all {')).toThrow();
    expect(() => parseTrackList('[{"foo":1}]')).toThrow(/title and an artist/i);
    expect(() => parseTrackList('{ "bad": [] }')).toThrow(/tracks/i);
    expect(() => parseTrackList('[{"title":"x"')).toThrow(/JSON/i);
  });
});

describe('computeReorderPayload', () => {
  it('maps moves down to to + 1 and moves up to to', () => {
    // Moving item 0 below item 2: in the original list, insert before item 3.
    expect(computeReorderPayload(0, 2, 5)).toEqual({ rangeStart: 0, insertBefore: 3, rangeLength: 1 });
    // Moving item 0 directly after item 1.
    expect(computeReorderPayload(0, 1, 5)).toEqual({ rangeStart: 0, insertBefore: 2, rangeLength: 1 });
    // Moving item 3 up to position 1: insert before original item 1.
    expect(computeReorderPayload(3, 1, 5)).toEqual({ rangeStart: 3, insertBefore: 1, rangeLength: 1 });
    // Moving to the last position.
    expect(computeReorderPayload(1, 4, 5)).toEqual({ rangeStart: 1, insertBefore: 5, rangeLength: 1 });
    // Moving to the first position.
    expect(computeReorderPayload(4, 0, 5)).toEqual({ rangeStart: 4, insertBefore: 0, rangeLength: 1 });
  });

  it('clamps out-of-range indices and rejects empty lists', () => {
    expect(computeReorderPayload(-3, 99, 4)).toEqual({ rangeStart: 0, insertBefore: 4, rangeLength: 1 });
    expect(() => computeReorderPayload(0, 0, 0)).toThrow();
  });

  it('agrees with moveItem for every from/to pair', () => {
    for (let total = 1; total <= 8; total += 1) {
      const original = Array.from({ length: total }, (_, i) => i);
      for (let from = 0; from < total; from += 1) {
        for (let to = 0; to < total; to += 1) {
          const expected = moveItem(original, from, to);
          // Simulate Spotify: remove the moved range, then insert before the
          // item that was at `insertBefore` in the original list.
          const { rangeStart, insertBefore } = computeReorderPayload(from, to, total);
          const anchor = original[insertBefore] ?? null;
          const moved = original[rangeStart];
          const without = original.filter((_, i) => i !== rangeStart);
          // Missing anchor -> append; anchor is the moved item itself (from === to) -> no-op.
          const anchorIndex = anchor === null ? -1 : without.indexOf(anchor);
          const insertAt = anchor === null ? without.length : anchorIndex === -1 ? rangeStart : anchorIndex;
          const simulated = [...without.slice(0, insertAt), moved, ...without.slice(insertAt)];
          expect(simulated, `total=${total} from=${from} to=${to}`).toEqual(expected);
        }
      }
    }
  });
});
