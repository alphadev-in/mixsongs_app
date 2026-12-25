import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Disc3,
  ExternalLink,
  Link2,
  ListMusic,
  Music2,
  RefreshCw,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Cover,
  EmptyState,
  ErrorState,
  PageHeader,
  Skeleton,
} from '@/components/ui/primitives';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/overlays';
import { ConfirmDialog } from '@/components/ui/dialog';
import { SpotifyGate } from '@/components/common/SpotifyGate';
import { TrackRow } from '@/components/tracks/TrackRow';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { fetchArtist, fetchArtistAlbums } from '@/services/spotifyOps';
import { addWorkspaceArtist, removeWorkspaceArtist } from '@/services/artists';
import { setPlaylistArtist } from '@/services/playlists';
import { logActivity } from '@/services/activity';
import { getErrorMessage } from '@/lib/errors';
import { formatCompact, formatDateInputLabel, normalizeText } from '@/lib/utils';
import type { WorkspaceTrack } from '@/types/models';

function workspaceTrackToTrack(track: WorkspaceTrack) {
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

export function ArtistDetailsPage() {
  const { artistId = '' } = useParams();
  const navigate = useNavigate();
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const { success, error: toastError } = useToast();

  const managed = useWorkspaceStore((state) => state.artists.data);
  const playlists = useWorkspaceStore((state) => state.playlists.data);
  const tracks = useWorkspaceStore((state) => state.tracks.data);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const artistQuery = useQuery({
    queryKey: ['spotify', 'artist', artistId],
    queryFn: () => fetchArtist(artistId),
    enabled: Boolean(uid) && connected && Boolean(artistId),
    staleTime: 5 * 60_000,
  });

  const albumsQuery = useInfiniteQuery({
    queryKey: ['spotify', 'artistAlbums', artistId],
    queryFn: ({ pageParam }) => fetchArtistAlbums(artistId, 10, pageParam, ['album', 'single']),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((total, page) => total + page.items.length, 0);
      if (lastPage.items.length === 0) return undefined;
      if (lastPage.next === null && lastPage.items.length < 10) return undefined;
      if (lastPage.total > 0 && loaded >= lastPage.total) return undefined;
      return loaded;
    },
    enabled: Boolean(uid) && connected && Boolean(artistId),
    staleTime: 5 * 60_000,
  });

  const artist = artistQuery.data;
  const managedArtist = managed.find((item) => item.spotifyArtistId === artistId);
  const albums = albumsQuery.data?.pages.flatMap((page) => page.items) ?? [];

  const linkedPlaylists = useMemo(() => playlists.filter((playlist) => playlist.artistId === artistId), [playlists, artistId]);
  const unlinkedPlaylists = useMemo(() => playlists.filter((playlist) => playlist.artistId !== artistId), [playlists, artistId]);

  /** "Popular tracks" derived from the user's own workspace library. */
  const libraryTracks = useMemo(() => {
    const name = normalizeText(artist?.name ?? managedArtist?.name ?? '');
    const matched = tracks.filter((track) => {
      if (track.artists.some((entry) => entry.id === artistId)) return true;
      if (!name) return false;
      return track.artists.some((entry) => normalizeText(entry.name) === name) || normalizeText(track.artistNames).split(' ').includes(name);
    });
    return matched
      .map((track) => ({ ...track, matchedName: name }))
      .sort((a, b) => {
        const pa = a.popularity;
        const pb = b.popularity;
        if (pa === null && pb === null) return (b.addedAt?.getTime() ?? 0) - (a.addedAt?.getTime() ?? 0);
        if (pa === null) return 1;
        if (pb === null) return -1;
        return pb - pa;
      })
      .slice(0, 6);
  }, [tracks, artistId, artist?.name, managedArtist?.name]);

  const handleAdd = async () => {
    if (!uid || !artist) return;
    setBusy('add');
    try {
      await addWorkspaceArtist(uid, artist);
      await logActivity(uid, {
        action: 'artist.added',
        category: 'artist',
        title: `Added artist ${artist.name}`,
        description: 'Artist saved to your workspace.',
        entityId: artist.id,
        entityType: 'artist',
        metadata: {},
      });
      success('Artist added', `${artist.name} is now in your workspace.`);
    } catch (err) {
      toastError('Could not add artist', getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleRefresh = async () => {
    if (!uid || !artist) return;
    setBusy('refresh');
    try {
      await addWorkspaceArtist(uid, artist);
      success('Artist refreshed', 'Workspace details updated from Spotify.');
    } catch (err) {
      toastError('Could not refresh artist', getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const handleRemove = async () => {
    if (!uid) return;
    setConfirmRemove(false);
    setBusy('remove');
    try {
      await removeWorkspaceArtist(uid, artistId);
      await logActivity(uid, {
        action: 'artist.removed',
        category: 'artist',
        title: `Removed artist ${artist?.name ?? managedArtist?.name ?? ''}`,
        entityId: artistId,
        entityType: 'artist',
        metadata: {},
      });
      success('Artist removed', 'Artist removed from your workspace.');
    } catch (err) {
      toastError('Could not remove artist', getErrorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const linkPlaylist = async (playlistId: string, playlistName: string) => {
    if (!uid) return;
    try {
      await setPlaylistArtist(uid, playlistId, artistId);
      success('Playlist linked', `"${playlistName}" is now linked to ${artist?.name ?? 'this artist'}.`);
    } catch (err) {
      toastError('Could not link playlist', getErrorMessage(err));
    }
  };

  const unlinkPlaylist = async (playlistId: string, playlistName: string) => {
    if (!uid) return;
    try {
      await setPlaylistArtist(uid, playlistId, null);
      success('Playlist unlinked', `"${playlistName}" is no longer linked to this artist.`);
    } catch (err) {
      toastError('Could not unlink playlist', getErrorMessage(err));
    }
  };

  return (
    <div>
      <Link to="/artists" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to artists
      </Link>

      <SpotifyGate title="Connect Spotify to view this artist" description="Artist details and releases are loaded live from Spotify.">
        {artistQuery.isLoading ? (
          <div className="surface flex flex-col gap-6 p-6 sm:flex-row">
            <Skeleton className="h-40 w-40 rounded-full" />
            <div className="flex-1 space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-9 w-1/2" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </div>
        ) : artistQuery.isError || !artist ? (
          <ErrorState error={artistQuery.error} onRetry={() => void artistQuery.refetch()} />
        ) : (
          <>
            <div className="surface relative overflow-hidden p-5 sm:p-6">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-primary/10 to-transparent" aria-hidden />
              <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end">
                <Cover src={artist.image} name={artist.name} rounded="rounded-full" className="h-36 w-36 shadow-lift sm:h-44 sm:w-44" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="neutral">Artist</Badge>
                    {managedArtist ? <Badge tone="green">Managed in workspace</Badge> : <Badge tone="neutral">Not in workspace</Badge>}
                  </div>
                  <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-foreground sm:text-4xl">{artist.name}</h1>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                    <span>{artist.followers !== null ? `${formatCompact(artist.followers)} followers` : 'Followers not provided by Spotify'}</span>
                    <span>{artist.popularity !== null ? `Popularity ${artist.popularity}/100` : 'Popularity not provided by Spotify'}</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {artist.genres.length > 0 ? (
                      artist.genres.slice(0, 6).map((genre) => <Badge key={genre} tone="neutral">{genre}</Badge>)
                    ) : (
                      <span className="text-xs text-muted">Genres not provided by Spotify</span>
                    )}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {artist.externalUrl ? (
                      <a href={artist.externalUrl} target="_blank" rel="noreferrer">
                        <Button variant="spotify" size="sm"><ExternalLink className="h-3.5 w-3.5" /> Open in Spotify</Button>
                      </a>
                    ) : null}
                    {managedArtist ? (
                      <>
                        <Button variant="outline" size="sm" loading={busy === 'refresh'} onClick={() => void handleRefresh()}>
                          {busy !== 'refresh' ? <RefreshCw className="h-3.5 w-3.5" /> : null} Refresh
                        </Button>
                        <Button variant="ghost" size="sm" loading={busy === 'remove'} onClick={() => setConfirmRemove(true)}>
                          Remove from workspace
                        </Button>
                      </>
                    ) : (
                      <Button size="sm" loading={busy === 'add'} onClick={() => void handleAdd()}>
                        {busy !== 'add' ? <UserPlus className="h-3.5 w-3.5" /> : null} Add to workspace
                      </Button>
                    )}
                    <Button variant="outline" size="sm" onClick={() => navigate(`/smart-playlist?artist=${encodeURIComponent(artistId)}`)}>
                      <Sparkles className="h-3.5 w-3.5" /> Use in Smart Builder
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-5 grid gap-5 xl:grid-cols-3">
              <div className="space-y-5 xl:col-span-2">
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Releases</CardTitle>
                      <p className="mt-1 text-sm text-muted">Albums and singles from Spotify, newest first.</p>
                    </div>
                    {albumsQuery.data ? <Badge tone="neutral">{albumsQuery.data.pages[0]?.total ?? albums.length} releases</Badge> : null}
                  </CardHeader>
                  <CardContent>
                    {albumsQuery.isLoading ? (
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {[0, 1, 2].map((index) => (
                          <div key={index} className="space-y-2">
                            <Skeleton className="aspect-square w-full rounded-xl" />
                            <Skeleton className="h-3.5 w-3/4" />
                            <Skeleton className="h-3 w-1/3" />
                          </div>
                        ))}
                      </div>
                    ) : albumsQuery.isError ? (
                      <ErrorState error={albumsQuery.error} onRetry={() => void albumsQuery.refetch()} compact />
                    ) : albums.length === 0 ? (
                      <EmptyState icon={Disc3} title="No releases found" description="Spotify did not return any albums or singles for this artist." className="border-0 py-8" />
                    ) : (
                      <>
                        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          {albums.map((album) => (
                            <a
                              key={album.id}
                              href={album.externalUrl ?? `https://open.spotify.com/album/${album.id}`}
                              target="_blank"
                              rel="noreferrer"
                              className="group rounded-2xl border border-border bg-background/40 p-3 transition hover:border-primary/35 hover:bg-elevated/50"
                            >
                              <Cover src={album.cover} name={album.name} className="aspect-square w-full rounded-xl" />
                              <div className="mt-3 flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="line-clamp-1 text-sm font-semibold text-foreground group-hover:text-primary">{album.name}</p>
                                  <p className="mt-0.5 text-xs text-muted">
                                    {album.releaseYear ?? '—'} · {album.albumType} · {album.totalTracks} {album.totalTracks === 1 ? 'track' : 'tracks'}
                                  </p>
                                </div>
                                <ArrowUpRight className="mt-0.5 h-4 w-4 shrink-0 text-muted group-hover:text-primary" aria-hidden />
                              </div>
                            </a>
                          ))}
                        </div>
                        {albumsQuery.hasNextPage ? (
                          <div className="mt-5 flex justify-center">
                            <Button variant="outline" size="sm" loading={albumsQuery.isFetchingNextPage} onClick={() => void albumsQuery.fetchNextPage()}>
                              Load more releases
                            </Button>
                          </div>
                        ) : null}
                      </>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Popular tracks in your library</CardTitle>
                      <p className="mt-1 text-sm text-muted">Derived from tracks saved in your MixSongs track library.</p>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <p className="mb-4 flex items-start gap-2 rounded-xl bg-elevated/60 p-3 text-xs leading-relaxed text-muted">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" aria-hidden />
                      Spotify's "top tracks" endpoint is not available to apps on the Personal access tier, so MixSongs does not request it. This list ranks
                      tracks already in your workspace library by Spotify popularity when provided, otherwise by most recently saved.
                    </p>
                    {libraryTracks.length === 0 ? (
                      <EmptyState
                        icon={Music2}
                        title="No library tracks by this artist yet"
                        description="Save tracks from your playlists or Spotify search to the Track Library and they will appear here."
                        action={<Link to="/tracks"><Button variant="outline" size="sm">Open Track Library</Button></Link>}
                        className="border-0 py-8"
                      />
                    ) : (
                      <div className="overflow-hidden rounded-xl border border-border">
                        {libraryTracks.map((track, index) => (
                          <TrackRow key={track.id} track={workspaceTrackToTrack(track)} index={index} />
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="space-y-5">
                <Card>
                  <CardHeader>
                    <div>
                      <CardTitle>Linked playlists</CardTitle>
                      <p className="mt-1 text-sm text-muted">Workspace playlists associated with this artist.</p>
                    </div>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm" disabled={unlinkedPlaylists.length === 0}><Link2 className="h-3.5 w-3.5" /> Link</Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent className="max-h-72 w-64 overflow-y-auto">
                        <DropdownMenuLabel>Link a workspace playlist</DropdownMenuLabel>
                        {unlinkedPlaylists.map((playlist) => (
                          <DropdownMenuItem key={playlist.id} onSelect={() => void linkPlaylist(playlist.spotifyPlaylistId, playlist.name)}>
                            <ListMusic className="h-4 w-4 text-muted" />
                            <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </CardHeader>
                  <CardContent>
                    {playlists.length === 0 ? (
                      <p className="text-sm text-muted">
                        No playlists synced to your workspace yet.{' '}
                        <Link to="/playlists" className="font-medium text-primary hover:underline">Sync a playlist</Link> to link it here.
                      </p>
                    ) : linkedPlaylists.length === 0 ? (
                      <p className="text-sm text-muted">No playlists are linked to this artist yet. Use “Link” to associate one.</p>
                    ) : (
                      <ul className="space-y-2.5">
                        {linkedPlaylists.map((playlist) => (
                          <li key={playlist.id} className="flex items-center gap-3 rounded-xl border border-border bg-background/40 p-2.5">
                            <Cover src={playlist.coverImage} name={playlist.name} className="h-10 w-10 rounded-lg" />
                            <Link to={`/playlists/${playlist.spotifyPlaylistId}`} className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-foreground hover:text-primary">{playlist.name}</p>
                              <p className="text-[11px] text-muted">{playlist.trackCount} tracks</p>
                            </Link>
                            <button
                              type="button"
                              onClick={() => void unlinkPlaylist(playlist.spotifyPlaylistId, playlist.name)}
                              className="rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-destructive"
                              aria-label={`Unlink ${playlist.name}`}
                              title="Unlink playlist"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>

                {managedArtist ? (
                  <Card>
                    <CardHeader><CardTitle>Workspace notes</CardTitle></CardHeader>
                    <CardContent className="space-y-2 text-sm text-muted">
                      <p>Managed since {managedArtist.addedAt ? formatDateInputLabel(managedArtist.addedAt.toISOString().slice(0, 10)) : '—'}.</p>
                      <p>Spotify data was last refreshed {managedArtist.updatedAt ? managedArtist.updatedAt.toLocaleDateString() : '—'}.</p>
                      <p className="text-xs">Genres and follower counts are only as complete as Spotify makes them for your app.</p>
                    </CardContent>
                  </Card>
                ) : null}
              </div>
            </div>
          </>
        )}
      </SpotifyGate>

      <ConfirmDialog
        open={confirmRemove}
        onOpenChange={setConfirmRemove}
        title={`Remove ${artist?.name ?? managedArtist?.name ?? 'artist'} from your workspace?`}
        description="The artist is removed from your MixSongs artist manager and unlinked from your playlists. Your Spotify account and any playlists are not changed."
        confirmLabel="Remove artist"
        destructive
        loading={busy === 'remove'}
        onConfirm={handleRemove}
      />
    </div>
  );
}
