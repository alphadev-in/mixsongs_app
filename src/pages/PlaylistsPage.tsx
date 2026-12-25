import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ExternalLink,
  ListMusic,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  UserMinus,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Cover,
  EmptyState,
  ErrorState,
  PageHeader,
  SearchInput,
  Segmented,
  Select,
  SkeletonCards,
} from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlays';
import { SpotifyGate } from '@/components/common/SpotifyGate';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { fetchMyPlaylists, syncPlaylistToWorkspace, unfollowSpotifyPlaylist } from '@/services/spotifyOps';
import { removeWorkspacePlaylist } from '@/services/playlists';
import { logActivity } from '@/services/activity';
import { getErrorMessage } from '@/lib/errors';
import { formatNumber, relativeTime } from '@/lib/utils';
import type { PlaylistSummary } from '@/types/spotify';

type FilterKey = 'all' | 'owned' | 'collaborative' | 'workspace';
type SortKey = 'spotify' | 'name' | 'tracks' | 'updated';

export function PlaylistsPage() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const workspacePlaylists = useWorkspaceStore((state) => state.playlists.data);
  const { success, error: toastError } = useToast();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterKey>('all');
  const [sort, setSort] = useState<SortKey>('spotify');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [unfollowTarget, setUnfollowTarget] = useState<PlaylistSummary | null>(null);
  const [unfollowing, setUnfollowing] = useState(false);
  const [workspaceTarget, setWorkspaceTarget] = useState<PlaylistSummary | null>(null);
  const [removing, setRemoving] = useState(false);

  const query = useInfiniteQuery({
    queryKey: ['spotify', 'myPlaylists', uid],
    queryFn: ({ pageParam }) => fetchMyPlaylists(50, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((total, page) => total + page.items.length, 0);
      if (lastPage.items.length === 0) return undefined;
      if (lastPage.next === null && lastPage.items.length < 50) return undefined;
      if (lastPage.total > 0 && loaded >= lastPage.total) return undefined;
      return loaded;
    },
    enabled: Boolean(uid) && connected,
    staleTime: 30_000,
  });

  const cached = useMemo(() => {
    const map = new Map<string, (typeof workspacePlaylists)[number]>();
    for (const playlist of workspacePlaylists) map.set(playlist.spotifyPlaylistId, playlist);
    return map;
  }, [workspacePlaylists]);

  const spotifyPlaylists = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  const totalFromSpotify = query.data?.pages[0]?.total ?? spotifyPlaylists.length;

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    let list = spotifyPlaylists.filter((playlist) => {
      if (term && !playlist.name.toLowerCase().includes(term) && !playlist.ownerName.toLowerCase().includes(term)) return false;
      if (filter === 'owned' && !playlist.isOwned) return false;
      if (filter === 'collaborative' && !playlist.collaborative) return false;
      if (filter === 'workspace' && !cached.has(playlist.id)) return false;
      return true;
    });
    if (sort === 'name') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'tracks') list = [...list].sort((a, b) => b.trackCount - a.trackCount);
    if (sort === 'updated') {
      list = [...list].sort((a, b) => {
        const ua = cached.get(a.id)?.updatedAt?.getTime() ?? 0;
        const ub = cached.get(b.id)?.updatedAt?.getTime() ?? 0;
        return ub - ua;
      });
    }
    return list;
  }, [spotifyPlaylists, search, filter, sort, cached]);

  const sync = async (playlist: PlaylistSummary) => {
    if (!uid) return;
    setBusyId(playlist.id);
    try {
      await syncPlaylistToWorkspace(uid, playlist.id);
      success('Playlist synced', `"${playlist.name}" is now tracked in your workspace.`);
    } catch (err) {
      toastError('Could not sync playlist', getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const confirmUnfollow = async () => {
    if (!uid || !unfollowTarget) return;
    setUnfollowing(true);
    try {
      await unfollowSpotifyPlaylist(uid, { id: unfollowTarget.id, name: unfollowTarget.name });
      success('Removed from your Spotify library', `"${unfollowTarget.name}" is no longer in Your Library. The playlist still exists on Spotify.`);
      await query.refetch();
    } catch (err) {
      toastError('Could not remove from library', getErrorMessage(err));
    } finally {
      setUnfollowTarget(null);
      setUnfollowing(false);
    }
  };

  const confirmRemoveWorkspace = async () => {
    if (!uid || !workspaceTarget) return;
    setRemoving(true);
    try {
      await removeWorkspacePlaylist(uid, workspaceTarget.id);
      await logActivity(uid, {
        action: 'playlist.removed_from_workspace',
        category: 'playlist',
        title: `Removed "${workspaceTarget.name}" from the workspace`,
        description: 'The playlist itself was not changed on Spotify.',
        playlistId: workspaceTarget.id,
        playlistName: workspaceTarget.name,
        entityId: workspaceTarget.id,
        entityType: 'playlist',
        metadata: {},
      });
      success('Removed from workspace', 'The playlist on Spotify was not changed.');
    } catch (err) {
      toastError('Could not remove from workspace', getErrorMessage(err));
    } finally {
      setWorkspaceTarget(null);
      setRemoving(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="My Playlists"
        description="Every playlist in your Spotify library. Sync the ones you want to manage to your MixSongs workspace."
        actions={
          <>
            <Link to="/import-export">
              <Button variant="outline"><Upload className="h-4 w-4" /> Import</Button>
            </Link>
            <Button variant="outline" onClick={() => void query.refetch()} loading={query.isRefetching} aria-label="Refresh playlists">
              <RefreshCw className="h-4 w-4" /> Refresh
            </Button>
            <Link to="/playlists/new">
              <Button><Plus className="h-4 w-4" /> New playlist</Button>
            </Link>
          </>
        }
      />

      <SpotifyGate title="Connect Spotify to see your playlists" description="MixSongs reads your playlists directly from Spotify. Connect your account to browse, sync and manage them here.">
        <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center">
          <SearchInput value={search} onChange={setSearch} placeholder="Search your playlists…" className="lg:max-w-sm lg:flex-1" />
          <div className="flex flex-wrap items-center gap-2">
            <Segmented<FilterKey>
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: 'All' },
                { value: 'owned', label: 'Owned' },
                { value: 'collaborative', label: 'Collaborative' },
                { value: 'workspace', label: 'In workspace' },
              ]}
            />
            <Select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="Sort playlists" className="w-auto min-w-[160px]">
              <option value="spotify">Spotify order</option>
              <option value="name">Name A–Z</option>
              <option value="tracks">Most tracks</option>
              <option value="updated">Recently synced</option>
            </Select>
          </div>
        </div>

        {query.isLoading ? (
          <SkeletonCards count={6} />
        ) : query.isError ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : spotifyPlaylists.length === 0 ? (
          <EmptyState
            icon={ListMusic}
            title="Your Spotify library has no playlists yet"
            description="Create a playlist here or in Spotify, then come back and sync it to your workspace."
            action={<Link to="/playlists/new"><Button><Plus className="h-4 w-4" /> Create playlist</Button></Link>}
          />
        ) : visible.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No playlists match these filters"
            description="Try a different search term or switch the filter back to All."
            action={<Button variant="outline" onClick={() => { setSearch(''); setFilter('all'); }}>Clear filters</Button>}
          />
        ) : (
          <>
            <div className="mb-4 flex items-center justify-between text-xs text-muted">
              <span>Showing {visible.length} of {formatNumber(totalFromSpotify)} Spotify playlists</span>
              <span>{workspacePlaylists.length} tracked in workspace</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {visible.map((playlist) => {
                const ws = cached.get(playlist.id);
                const busy = busyId === playlist.id;
                return (
                  <Card key={playlist.id} className="surface-hover flex flex-col p-4" data-testid="playlist-card">
                    <div className="flex items-start gap-3">
                      <Link to={`/playlists/${playlist.id}`} className="shrink-0">
                        <Cover src={playlist.coverImage} name={playlist.name} className="h-[72px] w-[72px]" />
                      </Link>
                      <div className="min-w-0 flex-1">
                        <Link to={`/playlists/${playlist.id}`} className="block">
                          <h3 className="line-clamp-2 font-display text-[15px] font-semibold leading-snug text-foreground transition hover:text-primary">
                            {playlist.name}
                          </h3>
                        </Link>
                        <p className="mt-1 truncate text-xs text-muted">
                          {playlist.isOwned ? 'Owned by you' : `By ${playlist.ownerName}`} · {formatNumber(playlist.trackCount)} {playlist.trackCount === 1 ? 'track' : 'tracks'}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {playlist.isOwned ? <Badge tone="green">Owned</Badge> : <Badge tone="neutral">Followed</Badge>}
                          {playlist.collaborative ? <Badge tone="purple">Collaborative</Badge> : null}
                          {playlist.public === false ? <Badge tone="neutral">Private</Badge> : playlist.public === true ? <Badge tone="blue">Public</Badge> : null}
                          {ws ? <Badge tone="green">In workspace</Badge> : null}
                        </div>
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-foreground"
                            aria-label={`More actions for ${playlist.name}`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem asChild>
                            <Link to={`/playlists/${playlist.id}`}><ListMusic className="h-4 w-4" /> Open playlist</Link>
                          </DropdownMenuItem>
                          <DropdownMenuItem disabled={busy} onSelect={() => void sync(playlist)}>
                            <RefreshCw className="h-4 w-4" /> {ws ? 'Re-sync metadata' : 'Sync to workspace'}
                          </DropdownMenuItem>
                          {playlist.isOwned ? (
                            <DropdownMenuItem asChild>
                              <Link to={`/playlists/${playlist.id}/edit`}><Pencil className="h-4 w-4" /> Edit details</Link>
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem asChild>
                            <a href={playlist.externalUrl} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Open in Spotify</a>
                          </DropdownMenuItem>
                          {ws ? (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem destructive onSelect={() => setWorkspaceTarget(playlist)}>
                                <Trash2 className="h-4 w-4" /> Remove from workspace
                              </DropdownMenuItem>
                            </>
                          ) : null}
                          <DropdownMenuSeparator />
                          <DropdownMenuItem destructive onSelect={() => setUnfollowTarget(playlist)}>
                            <UserMinus className="h-4 w-4" /> Remove from Spotify library
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>

                    <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-xs leading-relaxed text-muted">
                      {ws?.description || playlist.description || 'No description.'}
                    </p>

                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
                      <span className="truncate text-[11px] text-muted">
                        {ws?.updatedAt ? `Synced ${relativeTime(ws.updatedAt)}` : 'Not synced yet'}
                      </span>
                      <div className="flex shrink-0 gap-1.5">
                        {playlist.isOwned ? (
                          <Link to={`/playlists/${playlist.id}/edit`}>
                            <Button variant="ghost" size="xs"><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                          </Link>
                        ) : null}
                        <Button size="xs" variant={ws ? 'outline' : 'primary'} loading={busy} onClick={() => void sync(playlist)}>
                          {!busy ? <RefreshCw className="h-3.5 w-3.5" /> : null}
                          {ws ? 'Re-sync' : 'Sync'}
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>

            {query.hasNextPage ? (
              <div className="mt-8 flex justify-center">
                <Button variant="outline" onClick={() => void query.fetchNextPage()} loading={query.isFetchingNextPage}>
                  Load more playlists
                </Button>
              </div>
            ) : (
              <p className="mt-8 text-center text-xs text-muted">You have reached the end of your Spotify library.</p>
            )}
          </>
        )}
      </SpotifyGate>

      <ConfirmDialog
        open={Boolean(unfollowTarget)}
        onOpenChange={(open) => (!open ? setUnfollowTarget(null) : undefined)}
        title="Remove playlist from your Spotify library?"
        description={
          <div className="space-y-2">
            <p>
              <span className="font-medium text-foreground">{unfollowTarget?.name}</span> will be removed from <span className="font-medium text-foreground">Your Library</span> on Spotify.
            </p>
            <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
              <span>Spotify's Web API has no endpoint to delete a playlist. The playlist itself still exists on Spotify and can be opened from a direct link — only its place in your library is removed.</span>
            </p>
            <p>Your MixSongs workspace entry is kept unless you remove it separately.</p>
          </div>
        }
        confirmLabel="Remove from library"
        destructive
        loading={unfollowing}
        onConfirm={confirmUnfollow}
      />

      <ConfirmDialog
        open={Boolean(workspaceTarget)}
        onOpenChange={(open) => (!open ? setWorkspaceTarget(null) : undefined)}
        title="Remove from your MixSongs workspace?"
        description={
          <p>
            <span className="font-medium text-foreground">{workspaceTarget?.name}</span> will be removed from your MixSongs workspace. The playlist on
            Spotify is not changed, and you can sync it again at any time.
          </p>
        }
        confirmLabel="Remove from workspace"
        destructive
        loading={removing}
        onConfirm={confirmRemoveWorkspace}
      />
    </div>
  );
}
