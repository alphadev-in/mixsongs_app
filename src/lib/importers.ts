/** Import helpers: Spotify references, track lists (CSV/JSON), reorder mapping. */

export const MAX_IMPORT_ROWS = 50;

/**
 * Extract a playlist ID from a Spotify URL, URI or raw ID.
 * Accepts:
 *   https://open.spotify.com/playlist/{id}?si=...
 *   https://open.spotify.com/intl-de/playlist/{id}
 *   spotify:playlist:{id}
 *   spotify:user:{user}:playlist:{id}
 *   {id}
 */
export function parseSpotifyPlaylistRef(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (/^[A-Za-z0-9_-]{22}$/.test(value)) return value;
  const uriMatch = /^spotify:(?:user:[^:]+:)?playlist:([A-Za-z0-9_-]+)$/.exec(value);
  if (uriMatch) return uriMatch[1];
  const urlMatch = /^https?:\/\/(?:open|play)\.spotify\.com\/(?:intl-[a-z-]+\/)?playlist\/([A-Za-z0-9_-]+)/i.exec(value);
  if (urlMatch) return urlMatch[1];
  return null;
}

export interface ImportedTrackRow {
  title: string;
  artist: string;
  album?: string;
}

export interface ParsedTrackList {
  rows: ImportedTrackRow[];
  totalRows: number;
  truncated: boolean;
  format: 'csv' | 'json';
  /** Rows that were skipped because they had no title/artist. */
  skipped: number;
}

function rowsFromObjects(list: unknown[]): { rows: ImportedTrackRow[]; skipped: number } {
  const rows: ImportedTrackRow[] = [];
  let skipped = 0;
  for (const entry of list) {
    if (typeof entry === 'string') {
      const parsed = parseLineEntry(entry);
      if (parsed) rows.push(parsed);
      else skipped += 1;
      continue;
    }
    if (!entry || typeof entry !== 'object') {
      skipped += 1;
      continue;
    }
    const record = entry as Record<string, unknown>;
    const pick = (...keys: string[]): string => {
      for (const key of keys) {
        const value = record[key];
        if (typeof value === 'string' && value.trim()) return value.trim();
      }
      return '';
    };
    const title = pick('title', 'name', 'track', 'song', 'Track', 'Title');
    const artist = pick('artist', 'artists', 'Artist', 'Artists', 'artistNames');
    const album = pick('album', 'Album');
    if (!title || !artist) {
      skipped += 1;
      continue;
    }
    rows.push({ title, artist, ...(album ? { album } : {}) });
  }
  return { rows, skipped };
}

/** Parse "Artist - Title" or "Title - Artist" (treated as Artist - Title). */
export function parseLineEntry(line: string): ImportedTrackRow | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  const separators = [' - ', ' – ', ' — ', '\t', ' | '];
  for (const separator of separators) {
    const index = trimmed.indexOf(separator);
    if (index > 0) {
      const artist = trimmed.slice(0, index).trim();
      const title = trimmed.slice(index + separator.length).trim();
      if (artist && title) return { artist, title };
    }
  }
  return null;
}

/**
 * Parse a pasted/uploaded track list. Supports JSON (array of objects or
 * "Artist - Title" strings) and CSV/TSV with a header row (title/track/name
 * and artist/artists columns) or plain "Artist - Title" lines.
 */
export function parseTrackList(text: string, maxRows = MAX_IMPORT_ROWS): ParsedTrackList {
  const trimmed = text.trim();
  if (!trimmed) throw new Error('Paste or upload a track list first.');

  let format: 'csv' | 'json' = 'csv';
  let rows: ImportedTrackRow[] = [];
  let skipped = 0;

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('That JSON could not be parsed. Expected an array of tracks.');
    }
    const list = Array.isArray(parsed)
      ? parsed
      : parsed && typeof parsed === 'object' && Array.isArray((parsed as { tracks?: unknown[] }).tracks)
        ? (parsed as { tracks: unknown[] }).tracks
        : null;
    if (!list) throw new Error('JSON import expects an array of tracks (or an object with a "tracks" array).');
    format = 'json';
    const result = rowsFromObjects(list);
    rows = result.rows;
    skipped = result.skipped;
  } else {
    // Header-based CSV/TSV or plain lines.
    const lines = trimmed.split(/\r?\n/).filter((line) => line.trim().length > 0);
    const first = lines[0];
    const hasHeader = /title|track|song|name/i.test(first) && /artist|artists/i.test(first) && (first.includes(',') || first.includes('\t') || first.includes(';'));
    if (hasHeader) {
      const delimiter = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
      const cells = parseDelimitedLine(first, delimiter).map((cell) => cell.trim().toLowerCase());
      const titleIndex = cells.findIndex((cell) => ['title', 'track', 'song', 'name', 'track name'].includes(cell));
      const artistIndex = cells.findIndex((cell) => ['artist', 'artists', 'artist name', 'artist names'].includes(cell));
      const albumIndex = cells.findIndex((cell) => ['album', 'album name'].includes(cell));
      for (const line of lines.slice(1)) {
        const parts = parseDelimitedLine(line, delimiter);
        const title = (parts[titleIndex] ?? '').trim();
        const artist = (parts[artistIndex] ?? '').trim();
        const album = albumIndex >= 0 ? (parts[albumIndex] ?? '').trim() : '';
        if (!title || !artist) {
          skipped += 1;
          continue;
        }
        rows.push({ title, artist, ...(album ? { album } : {}) });
      }
    } else {
      for (const line of lines) {
        const parsed = parseLineEntry(line);
        if (parsed) rows.push(parsed);
        else skipped += 1;
      }
    }
  }

  const totalRows = rows.length;
  if (totalRows === 0) {
    throw new Error('No tracks with both a title and an artist were found. Use "Artist - Title" per line or a CSV with title,artist columns.');
  }
  return {
    rows: rows.slice(0, maxRows),
    totalRows,
    truncated: totalRows > maxRows,
    format,
    skipped,
  };
}

function parseDelimitedLine(line: string, delimiter: string): string[] {
  if (delimiter === '\t') return line.split('\t');
  const result: string[] = [];
  let cell = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (inQuotes) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      result.push(cell);
      cell = '';
    } else {
      cell += char;
    }
  }
  result.push(cell);
  return result;
}

/**
 * Map a dnd-kit `arrayMove(from, to)` to Spotify's "Update Playlist Items"
 * reorder body. Spotify's `insert_before` refers to the index in the original
 * list before which the moved range is inserted.
 */
export function computeReorderPayload(from: number, to: number, total: number): { rangeStart: number; insertBefore: number; rangeLength: number } {
  if (total <= 0) throw new Error('Nothing to reorder.');
  const safeFrom = Math.max(0, Math.min(total - 1, from));
  const safeTo = Math.max(0, Math.min(total - 1, to));
  return {
    rangeStart: safeFrom,
    insertBefore: safeFrom < safeTo ? safeTo + 1 : safeTo,
    rangeLength: 1,
  };
}

/** Apply the same move locally so the optimistic UI matches Spotify's result. */
export function moveItem<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  if (from < 0 || from >= next.length || to < 0 || to >= next.length) return next;
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}
