import { downloadTextFile, toCsv } from '@/lib/csv';
import { formatDateTime, toDateInput } from '@/lib/utils';
import type {
  ActivityItem,
  Campaign,
  SmartTemplate,
  WorkspaceArtist,
  WorkspacePlaylist,
  WorkspaceTrack,
} from '@/types/models';
import type { PlaylistItem, Track } from '@/types/spotify';

export function exportPlaylistsCsv(playlists: WorkspacePlaylist[]): void {
  const csv = toCsv(playlists, [
    { key: 'id', label: 'spotify_playlist_id', value: (p) => p.spotifyPlaylistId },
    { key: 'name', label: 'name', value: (p) => p.name },
    { key: 'description', label: 'description', value: (p) => p.description },
    { key: 'owner', label: 'owner', value: (p) => p.ownerName ?? '' },
    { key: 'tracks', label: 'track_count', value: (p) => p.trackCount },
    { key: 'public', label: 'public', value: (p) => (p.public === null ? '' : p.public) },
    { key: 'collaborative', label: 'collaborative', value: (p) => p.collaborative },
    { key: 'owned', label: 'owned', value: (p) => p.isOwned },
    { key: 'artist', label: 'artist_id', value: (p) => p.artistId ?? '' },
    { key: 'updated', label: 'updated_at', value: (p) => (p.updatedAt ? p.updatedAt.toISOString() : '') },
    { key: 'url', label: 'spotify_url', value: (p) => (p.spotifyPlaylistId ? `https://open.spotify.com/playlist/${p.spotifyPlaylistId}` : '') },
  ]);
  downloadTextFile(`mixsongs-playlists-${toDateInput(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportTracksCsv(tracks: WorkspaceTrack[]): void {
  const csv = toCsv(tracks, [
    { key: 'id', label: 'spotify_track_id', value: (t) => t.spotifyTrackId },
    { key: 'title', label: 'title', value: (t) => t.name },
    { key: 'artist', label: 'artist', value: (t) => t.artistNames },
    { key: 'album', label: 'album', value: (t) => t.album.name },
    { key: 'released', label: 'release_date', value: (t) => t.album.releaseDate ?? '' },
    { key: 'duration_ms', label: 'duration_ms', value: (t) => t.durationMs },
    { key: 'explicit', label: 'explicit', value: (t) => t.explicit },
    { key: 'popularity', label: 'popularity', value: (t) => (t.popularity === null ? '' : t.popularity) },
    { key: 'uri', label: 'uri', value: (t) => t.uri ?? '' },
    { key: 'url', label: 'spotify_url', value: (t) => t.externalUrl ?? '' },
    { key: 'added', label: 'added_at', value: (t) => (t.addedAt ? t.addedAt.toISOString() : '') },
  ]);
  downloadTextFile(`mixsongs-track-library-${toDateInput(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportArtistsCsv(artists: WorkspaceArtist[]): void {
  const csv = toCsv(artists, [
    { key: 'id', label: 'spotify_artist_id', value: (a) => a.spotifyArtistId },
    { key: 'name', label: 'name', value: (a) => a.name },
    { key: 'genres', label: 'genres', value: (a) => a.genres.join('; ') },
    { key: 'followers', label: 'followers', value: (a) => (a.followers === null ? '' : a.followers) },
    { key: 'popularity', label: 'popularity', value: (a) => (a.popularity === null ? '' : a.popularity) },
    { key: 'url', label: 'spotify_url', value: (a) => a.externalUrl ?? '' },
    { key: 'added', label: 'added_at', value: (a) => (a.addedAt ? a.addedAt.toISOString() : '') },
  ]);
  downloadTextFile(`mixsongs-artists-${toDateInput(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportPlaylistTracksCsv(playlistName: string, items: PlaylistItem[]): void {
  const csv = toCsv(items, [
    { key: 'position', label: 'position', value: (item) => item.position + 1 },
    { key: 'title', label: 'title', value: (item) => item.track.name },
    { key: 'artist', label: 'artist', value: (item) => item.track.artistNames },
    { key: 'album', label: 'album', value: (item) => item.track.album.name },
    { key: 'released', label: 'release_date', value: (item) => item.track.album.releaseDate ?? '' },
    { key: 'duration_ms', label: 'duration_ms', value: (item) => item.track.durationMs },
    { key: 'explicit', label: 'explicit', value: (item) => item.track.explicit },
    { key: 'uri', label: 'uri', value: (item) => item.track.uri ?? '' },
    { key: 'added_at', label: 'added_at', value: (item) => item.addedAt ?? '' },
  ]);
  const safeName = playlistName.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'playlist';
  downloadTextFile(`mixsongs-${safeName}-${toDateInput(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportCampaignsCsv(campaigns: Campaign[]): void {
  const csv = toCsv(campaigns, [
    { key: 'title', label: 'title', value: (c) => c.title },
    { key: 'status', label: 'status', value: (c) => c.status },
    { key: 'playlist', label: 'playlist_name', value: (c) => c.playlistName },
    { key: 'playlistId', label: 'spotify_playlist_id', value: (c) => c.playlistId },
    { key: 'start', label: 'start_date', value: (c) => c.startDate },
    { key: 'end', label: 'end_date', value: (c) => c.endDate },
    { key: 'visits', label: 'landing_page_visits', value: (c) => c.visitCount },
    { key: 'slug', label: 'slug', value: (c) => c.slug },
    { key: 'channels', label: 'channels', value: (c) => c.channels.join('; ') },
    { key: 'created', label: 'created_at', value: (c) => (c.createdAt ? c.createdAt.toISOString() : '') },
  ]);
  downloadTextFile(`mixsongs-campaigns-${toDateInput(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
}

export function exportActivityCsv(items: ActivityItem[]): void {
  const csv = toCsv(items, [
    { key: 'timestamp', label: 'timestamp', value: (a) => (a.timestamp ? a.timestamp.toISOString() : '') },
    { key: 'category', label: 'category', value: (a) => a.category },
    { key: 'action', label: 'action', value: (a) => a.action },
    { key: 'title', label: 'title', value: (a) => a.title },
    { key: 'description', label: 'description', value: (a) => a.description ?? '' },
    { key: 'playlist', label: 'playlist_name', value: (a) => a.playlistName ?? '' },
    { key: 'playlistId', label: 'playlist_id', value: (a) => a.playlistId ?? '' },
  ]);
  downloadTextFile(`mixsongs-activity-${toDateInput(new Date())}.csv`, csv, 'text/csv;charset=utf-8');
}

export interface WorkspaceExportInput {
  exportedAt: Date;
  profile: { uid: string; name: string; email: string } | null;
  playlists: WorkspacePlaylist[];
  tracks: WorkspaceTrack[];
  artists: WorkspaceArtist[];
  campaigns: Campaign[];
  templates: SmartTemplate[];
  activity: ActivityItem[];
}

/** Full workspace JSON export (workspace data only — never Spotify tokens). */
export function buildWorkspaceExport(input: WorkspaceExportInput) {
  return {
    app: 'MixSongs',
    formatVersion: 1,
    exportedAt: input.exportedAt.toISOString(),
    profile: input.profile,
    counts: {
      playlists: input.playlists.length,
      tracks: input.tracks.length,
      artists: input.artists.length,
      campaigns: input.campaigns.length,
      templates: input.templates.length,
      activity: input.activity.length,
    },
    playlists: input.playlists.map((playlist) => ({
      spotifyPlaylistId: playlist.spotifyPlaylistId,
      name: playlist.name,
      description: playlist.description,
      ownerName: playlist.ownerName,
      artistId: playlist.artistId,
      public: playlist.public,
      collaborative: playlist.collaborative,
      trackCount: playlist.trackCount,
      isOwned: playlist.isOwned,
      updatedAt: playlist.updatedAt?.toISOString() ?? null,
      spotifyUrl: `https://open.spotify.com/playlist/${playlist.spotifyPlaylistId}`,
    })),
    tracks: input.tracks.map((track) => ({
      spotifyTrackId: track.spotifyTrackId,
      title: track.name,
      artist: track.artistNames,
      album: track.album.name,
      releaseDate: track.album.releaseDate,
      durationMs: track.durationMs,
      explicit: track.explicit,
      popularity: track.popularity,
      uri: track.uri,
      spotifyUrl: track.externalUrl,
      addedAt: track.addedAt?.toISOString() ?? null,
    })),
    artists: input.artists.map((artist) => ({
      spotifyArtistId: artist.spotifyArtistId,
      name: artist.name,
      genres: artist.genres,
      followers: artist.followers,
      popularity: artist.popularity,
      spotifyUrl: artist.externalUrl,
    })),
    campaigns: input.campaigns.map((campaign) => ({
      title: campaign.title,
      status: campaign.status,
      playlistId: campaign.playlistId,
      playlistName: campaign.playlistName,
      startDate: campaign.startDate,
      endDate: campaign.endDate,
      slug: campaign.slug,
      landingPageVisits: campaign.visitCount,
      channels: campaign.channels,
    })),
    smartTemplates: input.templates.map((template) => ({
      name: template.name,
      description: template.description,
      rules: template.rules,
    })),
    activity: input.activity.map((item) => ({
      timestamp: item.timestamp?.toISOString() ?? null,
      category: item.category,
      action: item.action,
      title: item.title,
      description: item.description,
      playlistId: item.playlistId,
      playlistName: item.playlistName,
    })),
  };
}

export function downloadWorkspaceJson(input: WorkspaceExportInput): void {
  const payload = buildWorkspaceExport(input);
  downloadTextFile(`mixsongs-workspace-${toDateInput(input.exportedAt)}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

/** Serialise the currently loaded playlist tracks for JSON download. */
export function exportPlaylistTracksJson(playlistName: string, items: PlaylistItem[]): void {
  const payload = {
    app: 'MixSongs',
    exportedAt: new Date().toISOString(),
    playlist: playlistName,
    tracks: items.map((item) => ({
      position: item.position + 1,
      title: item.track.name,
      artist: item.track.artistNames,
      album: item.track.album.name,
      releaseDate: item.track.album.releaseDate,
      durationMs: item.track.durationMs,
      explicit: item.track.explicit,
      uri: item.track.uri,
      spotifyUrl: item.track.externalUrl,
      addedAt: item.addedAt,
    })),
  };
  const safeName = playlistName.replace(/[^a-z0-9-_]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'playlist';
  downloadTextFile(`mixsongs-${safeName}-${toDateInput(new Date())}.json`, JSON.stringify(payload, null, 2), 'application/json');
}

/** CSV of a set of tracks (used for smart-builder result exports). */
export function exportTracksListCsv(filename: string, tracks: Track[]): void {
  const csv = toCsv(tracks, [
    { key: 'title', label: 'title', value: (t) => t.name },
    { key: 'artist', label: 'artist', value: (t) => t.artistNames },
    { key: 'album', label: 'album', value: (t) => t.album.name },
    { key: 'released', label: 'release_date', value: (t) => t.album.releaseDate ?? '' },
    { key: 'duration_ms', label: 'duration_ms', value: (t) => t.durationMs },
    { key: 'explicit', label: 'explicit', value: (t) => t.explicit },
    { key: 'uri', label: 'uri', value: (t) => t.uri ?? '' },
    { key: 'url', label: 'spotify_url', value: (t) => t.externalUrl ?? '' },
  ]);
  downloadTextFile(filename, csv, 'text/csv;charset=utf-8');
}

export { formatDateTime };
