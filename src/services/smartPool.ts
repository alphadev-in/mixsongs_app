import { fetchAllPlaylistItems, searchTracks } from '@/services/spotifyOps';
import { mergeCandidates, toCandidate } from '@/lib/smart';
import { workspaceTrackToTrack } from '@/lib/trackConvert';
import { getErrorMessage } from '@/lib/errors';
import type { CandidateTrack, SmartRules, WorkspaceArtist, WorkspaceTrack } from '@/types/models';

export interface PoolPlaylistRef {
  id: string;
  name: string;
}

export interface GatherInput {
  rules: SmartRules;
  playlists: PoolPlaylistRef[];
  artists: WorkspaceArtist[];
  workspaceTracks: WorkspaceTrack[];
  onProgress?: (message: string) => void;
}

export interface GatherResult {
  candidates: CandidateTrack[];
  failures: string[];
  truncated: boolean;
  /** Genres known for managed artists (by id and lowercase name). */
  artistGenres: Record<string, string[]>;
}

export function buildArtistGenreMap(artists: WorkspaceArtist[]): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const artist of artists) {
    if (artist.genres.length === 0) continue;
    map[artist.spotifyArtistId] = artist.genres;
    map[artist.name.trim().toLowerCase()] = artist.genres;
  }
  return map;
}

/**
 * Assemble the smart-builder candidate pool from the selected sources.
 * Sources are fetched in the user's chosen order. A safety cap (`maxTracks`)
 * limits how many playlist tracks are fetched; individual source failures are
 * collected instead of failing the whole build.
 */
export async function gatherCandidates({ rules, playlists, artists, workspaceTracks, onProgress }: GatherInput): Promise<GatherResult> {
  const failures: string[] = [];
  const playlistById = new Map(playlists.map((playlist) => [playlist.id, playlist]));
  let candidates: CandidateTrack[] = [];
  let remaining = Math.max(1, Math.min(2000, rules.maxTracks || 500));
  let truncated = false;

  // 1. Source playlists (in the selected order).
  for (const playlistId of rules.sourcePlaylistIds) {
    const ref = playlistById.get(playlistId);
    const label = ref?.name ?? playlistId;
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    onProgress?.(`Loading tracks from “${label}”…`);
    try {
      const result = await fetchAllPlaylistItems(playlistId, remaining);
      if (result.truncated) truncated = true;
      const incoming: CandidateTrack[] = result.items
        .filter((item) => item.track && !item.track.isUnavailable)
        .map((item) => toCandidate(item.track, `Playlist: ${label}`, item.addedAt ? item.addedAt.slice(0, 10) : null));
      candidates = mergeCandidates(candidates, incoming);
      remaining -= result.items.length;
      if (remaining <= 0) truncated = true;
    } catch (error) {
      failures.push(`Playlist “${label}”: ${getErrorMessage(error)}`);
    }
  }

  // 2. Managed artist catalogues (top results from Spotify track search).
  for (const artistId of rules.sourceArtistIds) {
    const artist = artists.find((item) => item.spotifyArtistId === artistId);
    if (!artist) continue;
    onProgress?.(`Searching Spotify for ${artist.name}…`);
    try {
      const tracks = await searchTracks(`artist:"${artist.name.replace(/"/g, '')}"`, 10);
      const incoming = tracks.filter((track) => track.id && !track.isUnavailable).map((track) => toCandidate(track, `Artist: ${artist.name}`));
      candidates = mergeCandidates(candidates, incoming);
    } catch (error) {
      failures.push(`Artist “${artist.name}”: ${getErrorMessage(error)}`);
    }
  }

  // 3. Workspace track library.
  if (rules.includeWorkspaceTracks && workspaceTracks.length > 0) {
    onProgress?.(`Adding ${workspaceTracks.length} saved tracks…`);
    const incoming = workspaceTracks
      .filter((track) => track.spotifyTrackId)
      .map((track) => toCandidate(workspaceTrackToTrack(track), 'Track library', track.addedAt ? track.addedAt.toISOString().slice(0, 10) : null));
    candidates = mergeCandidates(candidates, incoming);
  }

  // 4. Manual picks.
  if (rules.manualTracks.length > 0) {
    const incoming = rules.manualTracks.filter((track) => track.id && !track.isLocal).map((track) => toCandidate(track, 'Manual pick'));
    candidates = mergeCandidates(candidates, incoming);
  }

  return { candidates, failures, truncated, artistGenres: buildArtistGenreMap(artists) };
}
