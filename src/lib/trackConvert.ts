import type { WorkspaceTrack } from '@/types/models';
import type { Track } from '@/types/spotify';

/** Convert a saved workspace track back into the live-API Track shape. */
export function workspaceTrackToTrack(track: WorkspaceTrack): Track {
  return {
    id: track.spotifyTrackId,
    uri: track.uri,
    name: track.name,
    artists: track.artists,
    artistNames: track.artistNames,
    album: track.album,
    durationMs: track.durationMs,
    explicit: track.explicit,
    popularity: track.popularity,
    externalUrl: track.externalUrl,
    isLocal: false,
    isUnavailable: false,
  };
}
