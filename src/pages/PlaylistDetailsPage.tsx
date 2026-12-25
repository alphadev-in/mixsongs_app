import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  ArrowLeft,
  BookmarkPlus,
  Copy,
  Download,
  ExternalLink,
  FileJson,
  FileText,
  GripVertical,
  Info,
  ListMusic,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Unlock,
  UserMinus,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  Cover,
  EmptyState,
  ErrorState,
  SearchInput,
  Spinner,
} from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlays';
import { SpotifyGate } from '@/components/common/SpotifyGate';
import { PlaylistTrackRow, TrackRowsSkeleton } from '@/components/tracks/TrackRow';
import { AddToPlaylistMenu } from '@/components/tracks/AddToPlaylistMenu';
import { TrackSearchDialog } from '@/components/tracks/TrackSearchDialog';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { callSpotify } from '@/spotify/api';
import {
  addTracksToSpotifyPlaylist,
  dedupeSpotifyPlaylist,
  fetchAllPlaylistItems,
  fetchPlaylistDetails,
  followSpotifyPlaylist,
  removeTracksFromSpotifyPlaylist,
  syncPlaylistToWorkspace,
  unfollowSpotifyPlaylist,
} from '@/services/spotifyOps';
import { saveWorkspaceTrack, saveWorkspaceTracks } from '@/services/tracks';
import { exportPlaylistTracksCsv, exportPlaylistTracksJson } from '@/services/exports';
import { logActivity, toActivityTrackRefs } from '@/services/activity';
import { getErrorMessage } from '@/lib/errors';
import { computeReorderPayload, moveItem } from '@/lib/importers';
import { cn, formatDuration, formatNumber, formatTotalDuration, relativeTime } from '@/lib/utils';
import type { PlaylistItem } from '@/types/spotify';

const MAX_LOADED_ITEMS = 1000;

function rowKey(item: PlaylistItem): string {
  return `${item.position}:${item.track.uri ?? item.track.id ?? item.track.name}`;
}

function SortableTrackRow({
  item,
  actions,
}: {
  item: PlaylistItem;
  actions: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: String(item.position) });
  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(isDragging && 'relative z-10 rounded-xl bg-card opacity-90 shadow-lift ring-1 ring-primary/40')}
    >
      <PlaylistTrackRow
        item={item}
        showAddedAt
        leading={
          <button
            type="button"
            {...attributes}
            {...listeners}
            className="focus-ring shrink-0 cursor-grab touch-none rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-foreground active:cursor-grabbing"
            aria-label={`Reorder ${item.track.name}`}
            title="Drag to reorder"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        }
        actions={actions}
      />
    </div>
  );
}

export function PlaylistDetailsPage() {
  const { playlistId = '' } = useParams();
  const navigate = useNavigate();
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const cachedPlaylist = useWorkspaceStore((state) => state.playlists.data.find((playlist) => playlist.spotifyPlaylistId === playlistId));
  const { success, info, error: toastError, toast } = useToast();

  const [items, setItems] = useState<PlaylistItem[]>([]);
  const [itemsTotal, setItemsTotal] = useState(0);
  const [truncated, setTruncated] = useState(false);
  const [loadProgress, setLoadProgress] = useState<{ loaded: number; total: number } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [reorderMode, setReorderMode] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [dedupeOpen, setDedupeOpen] = useState(false);
  const [deduping, setDeduping] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [unfollowOpen, setUnfollowOpen] = useState(false);
  const [unfollowing, setUnfollowing] = useState(false);

  const detailsQuery = useQuery({
    queryKey: ['spotify', 'playlist', playlistId],
    queryFn: () => fetchPlaylistDetails(playlistId),
    enabled: Boolean(uid) && connected && Boolean(playlistId),
    staleTime: 15_000,
  });

  const itemsQuery = useQuery({
    queryKey: ['spotify', 'playlistItems', playlistId],
    queryFn: async () => {
      setLoadProgress({ loaded: 0, total: 0 });
      const result = await fetchAllPlaylistItems(playlistId, MAX_LOADED_ITEMS, (loaded, total) => setLoadProgress({ loaded, total }));
      setLoadProgress(null);
      return result;
    },
    enabled: Boolean(uid) && connected && Boolean(playlistId),
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  const details = detailsQuery.data;
  const canEditItems = Boolean(details && (details.isOwned || details.collaborative));

  const savedQuery = useQuery({
    queryKey: ['spotify', 'playlistSaved', playlistId, details?.isOwned],
    queryFn: () => callSpotify<{ saved: boolean[] }>('getSavedPlaylists', { playlistIds: [playlistId] }),
    enabled: Boolean(uid) && connected && Boolean(playlistId) && Boolean(details) && !details?.isOwned,
    staleTime: 30_000,
  });
  const isSaved = details?.isOwned ? true : Boolean(savedQuery.data?.saved?.[0]);

  useEffect(() => {
    if (!itemsQuery.data) return;
    setItems(itemsQuery.data.items);
    setItemsTotal(itemsQuery.data.total);
    setTruncated(itemsQuery.data.truncated);
    setSelected(new Set());
  }, [itemsQuery.data]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const selectedItems = useMemo(() => items.filter((item) => selected.has(rowKey(item))), [items, selected]);
  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter(
      (item) =>
        item.track.name.toLowerCase().includes(term) ||
        item.track.artistNames.toLowerCase().includes(term) ||
        item.track.album.name.toLowerCase().includes(term),
    );
  }, [items, search]);

  const totalDuration = useMemo(() => items.reduce((total, item) => total + item.track.durationMs, 0), [items]);

  const refreshAll = async () => {
    await Promise.all([detailsQuery.refetch(), itemsQuery.refetch()]);
  };

  const toggleSelect = (key: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedItems.length === filteredItems.length && filteredItems.length > 0) setSelected(new Set());
    else setSelected(new Set(filteredItems.map(rowKey)));
  };

  const handleSync = async () => {
    if (!uid) return;
    setBusyAction('sync');
    try {
      await syncPlaylistToWorkspace(uid, playlistId);
      success('Playlist synced', 'Workspace metadata is up to date.');
      await detailsQuery.refetch();
    } catch (err) {
      toastError('Could not sync playlist', getErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveSelected = async () => {
    if (!uid || selectedItems.length === 0) return;
    setBusyAction('save');
    try {
      const count = await saveWorkspaceTracks(uid, selectedItems.map((item) => item.track), { source: 'playlist', playlistId });
      await logActivity(uid, {
        action: 'tracks.saved',
        category: 'track',
        title: `Saved ${count} ${count === 1 ? 'track' : 'tracks'} to the track library`,
        playlistId,
        playlistName: details?.name ?? null,
        entityId: playlistId,
        entityType: 'playlist',
        metadata: { count, tracks: toActivityTrackRefs(selectedItems.map((item) => item.track)) },
      });
      success('Saved to track library', `${count} ${count === 1 ? 'track' : 'tracks'} saved from "${details?.name}".`);
      setSelected(new Set());
    } catch (err) {
      toastError('Could not save tracks', getErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveOne = async (item: PlaylistItem) => {
    if (!uid || !item.track.id) return;
    try {
      const outcome = await saveWorkspaceTrack(uid, item.track, { source: 'playlist', playlistId });
      success(outcome === 'added' ? 'Saved to track library' : 'Track refreshed', `${item.track.name} — ${item.track.artistNames}`);
    } catch (err) {
      toastError('Could not save track', getErrorMessage(err));
    }
  };

  const handleAddTracks = async (tracks: Parameters<typeof addTracksToSpotifyPlaylist>[2]) => {
    if (!uid || !details) return;
    setAdding(true);
    try {
      const count = await addTracksToSpotifyPlaylist(uid, { id: details.id, name: details.name }, tracks);
      success('Tracks added', `${count} ${count === 1 ? 'track' : 'tracks'} added to "${details.name}".`);
      setAddDialogOpen(false);
      await refreshAll();
    } catch (err) {
      toastError('Could not add tracks', getErrorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  const duplicateSelected = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) if (item.track.uri) counts.set(item.track.uri, (counts.get(item.track.uri) ?? 0) + 1);
    return selectedItems.filter((item) => item.track.uri && (counts.get(item.track.uri) ?? 0) > 1).length;
  }, [items, selectedItems]);

  const confirmRemoveSelected = async () => {
    if (!uid || !details) return;
    setRemoving(true);
    try {
      const result = await removeTracksFromSpotifyPlaylist(uid, { id: details.id, name: details.name }, selectedItems.map((item) => item.track));
      success(
        'Tracks removed',
        `${result.removedUris} ${result.removedUris === 1 ? 'track' : 'tracks'} removed from "${details.name}".${result.skippedLocal ? ` ${result.skippedLocal} local ${result.skippedLocal === 1 ? 'file was' : 'files were'} skipped.` : ''}`,
      );
      setSelected(new Set());
      await refreshAll();
    } catch (err) {
      toastError('Could not remove tracks', getErrorMessage(err));
    } finally {
      setRemoveOpen(false);
      setRemoving(false);
    }
  };

  const handleDedupe = async () => {
    if (!uid || !details) return;
    setDeduping(true);
    try {
      const result = await dedupeSpotifyPlaylist(uid, { id: details.id, name: details.name }, MAX_LOADED_ITEMS);
      if (result.removed > 0) {
        success('Duplicates removed', `${result.removed} duplicate ${result.removed === 1 ? 'copy' : 'copies'} removed. The first occurrence of each track was kept in place.`);
      } else {
        info('No duplicates found', `Scanned ${result.scanned} ${result.scanned === 1 ? 'track' : 'tracks'} — every track appears once.`);
      }
      setDedupeOpen(false);
      await refreshAll();
    } catch (err) {
      toastError('Could not remove duplicates', getErrorMessage(err));
    } finally {
      setDedupeOpen(false);
      setDeduping(false);
    }
  };

  const handleUnfollow = async () => {
    if (!uid || !details) return;
    setUnfollowing(true);
    try {
      await unfollowSpotifyPlaylist(uid, { id: details.id, name: details.name });
      success('Removed from your Spotify library', `"${details.name}" still exists on Spotify — only your library entry was removed.`);
      setUnfollowOpen(false);
      await savedQuery.refetch();
    } catch (err) {
      toastError('Could not remove from library', getErrorMessage(err));
    } finally {
      setUnfollowOpen(false);
      setUnfollowing(false);
    }
  };

  const handleFollow = async () => {
    if (!uid || !details) return;
    setBusyAction('follow');
    try {
      await followSpotifyPlaylist(uid, { id: details.id, name: details.name });
      success('Saved to your Spotify library', `"${details.name}" was added to Your Library.`);
      await savedQuery.refetch();
    } catch (err) {
      toastError('Could not save playlist', getErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id || reordering) return;
    const from = Number(active.id);
    const to = Number(over.id);
    if (!Number.isFinite(from) || !Number.isFinite(to) || from === to) return;
    if (truncated) {
      toast({ title: 'Reordering is limited to loaded tracks', description: 'This playlist has more than 1,000 tracks. Only the first 1,000 are loaded.', variant: 'warning' });
      return;
    }
    const previous = items;
    const optimistic = moveItem(items, from, to).map((item, index) => ({ ...item, position: index }));
    setItems(optimistic);
    setReordering(true);
    try {
      const payload = computeReorderPayload(from, to, items.length);
      await callSpotify('reorderPlaylistItems', { playlistId, ...payload });
      if (uid) {
        await logActivity(uid, {
          action: 'playlist.reordered',
          category: 'playlist',
          title: `Reordered "${details?.name ?? 'playlist'}"`,
          description: `Moved "${items[from]?.track.name}" from position ${from + 1} to ${to + 1}.`,
          playlistId,
          playlistName: details?.name ?? null,
          entityId: playlistId,
          entityType: 'playlist',
          metadata: {},
        });
      }
      await refreshAll();
    } catch (err) {
      setItems(previous);
      toastError('Could not save the new order', `${getErrorMessage(err)} The previous order was restored.`);
    } finally {
      setReordering(false);
    }
  };

  return (
    <div>
      <Link to="/playlists" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to playlists
      </Link>

      <SpotifyGate title="Connect Spotify to open this playlist" description="Playlist tracks are read live from Spotify. Connect your account to view, reorder and manage this playlist.">
        {detailsQuery.isLoading ? (
          <div className="surface flex flex-col gap-6 p-6 sm:flex-row">
            <div className="skeleton h-40 w-40 rounded-2xl" />
            <div className="flex-1 space-y-3">
              <div className="skeleton h-4 w-24" />
              <div className="skeleton h-9 w-2/3" />
              <div className="skeleton h-4 w-1/2" />
              <div className="skeleton h-10 w-64" />
            </div>
          </div>
        ) : detailsQuery.isError || !details ? (
          <ErrorState error={detailsQuery.error} onRetry={() => void detailsQuery.refetch()} />
        ) : (
          <>
            {/* Header */}
            <div className="surface relative overflow-hidden p-5 sm:p-6">
              <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-primary/10 to-transparent" aria-hidden />
              <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end">
                <Cover src={details.coverImage} name={details.name} className="h-36 w-36 rounded-2xl shadow-lift sm:h-44 sm:w-44" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={details.isOwned ? 'green' : 'neutral'}>{details.isOwned ? 'Owned by you' : `By ${details.ownerName}`}</Badge>
                    {details.collaborative ? <Badge tone="purple">Collaborative</Badge> : null}
                    {details.public === false ? <Badge tone="neutral">Private</Badge> : details.public === true ? <Badge tone="blue">Public</Badge> : null}
                    {cachedPlaylist ? <Badge tone="green">In workspace</Badge> : null}
                  </div>
                  <h1 className="mt-3 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">{details.name}</h1>
                  {details.description ? <p className="mt-2 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-muted">{details.description}</p> : null}
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
                    <span>{formatNumber(itemsTotal || details.trackCount)} {itemsTotal === 1 ? 'track' : 'tracks'}</span>
                    {items.length > 0 ? <span>{formatTotalDuration(totalDuration)}</span> : null}
                    <span>
                      {details.followers !== null
                        ? `${formatNumber(details.followers)} followers`
                        : <span title="Spotify does not always provide follower counts to newer apps.">Followers not provided by Spotify</span>}
                    </span>
                    {cachedPlaylist?.lastSyncedAt ? <span>Workspace synced {relativeTime(cachedPlaylist.lastSyncedAt)}</span> : null}
                  </div>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <a href={details.externalUrl} target="_blank" rel="noreferrer">
                      <Button variant="spotify" size="sm"><Play className="h-3.5 w-3.5" /> Open in Spotify</Button>
                    </a>
                    {details.isOwned ? (
                      <Link to={`/playlists/${details.id}/edit`}>
                        <Button variant="outline" size="sm"><Pencil className="h-3.5 w-3.5" /> Edit details</Button>
                      </Link>
                    ) : null}
                    <Button variant="outline" size="sm" loading={busyAction === 'sync'} onClick={() => void handleSync()}>
                      {busyAction !== 'sync' ? <RefreshCw className="h-3.5 w-3.5" /> : null} {cachedPlaylist ? 'Re-sync to workspace' : 'Sync to workspace'}
                    </Button>
                    {!details.isOwned ? (
                      isSaved ? (
                        <Button variant="ghost" size="sm" onClick={() => setUnfollowOpen(true)}><UserMinus className="h-3.5 w-3.5" /> Remove from library</Button>
                      ) : (
                        <Button variant="outline" size="sm" loading={busyAction === 'follow'} onClick={() => void handleFollow()}>
                          {busyAction !== 'follow' ? <BookmarkPlus className="h-3.5 w-3.5" /> : null} Save to library
                        </Button>
                      )
                    ) : null}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="outline" size="sm"><Download className="h-3.5 w-3.5" /> Export</Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuItem disabled={items.length === 0} onSelect={() => exportPlaylistTracksCsv(details.name, items)}>
                          <FileText className="h-4 w-4" /> Export loaded tracks as CSV
                        </DropdownMenuItem>
                        <DropdownMenuItem disabled={items.length === 0} onSelect={() => exportPlaylistTracksJson(details.name, items)}>
                          <FileJson className="h-4 w-4" /> Export loaded tracks as JSON
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </div>
            </div>

            {truncated ? (
              <div className="mt-4 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>
                  This playlist has {formatNumber(itemsTotal)} tracks. MixSongs loaded the first {formatNumber(items.length)} to stay within Spotify
                  rate limits — search, selection, reorder and dedupe on this page apply to the loaded tracks.
                </p>
              </div>
            ) : null}

            {/* Tracks card */}
            <Card className="mt-5 overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-border p-4 lg:flex-row lg:items-center">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <SearchInput value={search} onChange={setSearch} placeholder="Search in this playlist…" className="w-full sm:max-w-xs" />
                  {items.length > 0 ? (
                    <span className="text-xs text-muted">{filteredItems.length} of {items.length} loaded</span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {canEditItems ? (
                    <>
                      <Button size="sm" onClick={() => setAddDialogOpen(true)} data-testid="add-tracks-button"><Plus className="h-3.5 w-3.5" /> Add tracks</Button>
                      <Button variant={reorderMode ? 'primary' : 'outline'} size="sm" onClick={() => { setReorderMode((value) => !value); setSelected(new Set()); }} disabled={items.length < 2 || truncated} title={truncated ? 'Reordering is only available for playlists with up to 1,000 loaded tracks' : undefined}>
                        <GripVertical className="h-3.5 w-3.5" /> {reorderMode ? 'Done reordering' : 'Reorder'}
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setDedupeOpen(true)}>
                        <Copy className="h-3.5 w-3.5" /> Remove duplicates
                      </Button>
                    </>
                  ) : (
                    <span className="flex items-center gap-1.5 rounded-lg bg-elevated px-2.5 py-1.5 text-xs text-muted">
                      <Unlock className="h-3.5 w-3.5" /> Read-only: you don't own this playlist
                    </span>
                  )}
                </div>
              </div>

              {reorderMode ? (
                <div className="flex items-center gap-2 border-b border-border bg-primary/5 px-4 py-2.5 text-xs text-muted">
                  {reordering ? <Spinner label="Saving new order…" /> : (
                    <>
                      <Info className="h-3.5 w-3.5 text-primary" aria-hidden />
                      Drag tracks by the handle to reorder. Changes are saved to Spotify as soon as you drop a track.
                    </>
                  )}
                </div>
              ) : null}

              {!reorderMode && selectedItems.length > 0 && canEditItems ? (
                <div className="flex flex-wrap items-center gap-2 border-b border-border bg-primary/5 px-4 py-2.5">
                  <span className="text-sm font-medium text-foreground">{selectedItems.length} selected</span>
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    <Button variant="ghost" size="xs" onClick={() => void handleSaveSelected()} loading={busyAction === 'save'}>
                      {busyAction !== 'save' ? <BookmarkPlus className="h-3.5 w-3.5" /> : null} Save to library
                    </Button>
                    <AddToPlaylistMenu tracks={selectedItems.map((item) => item.track)} variant="button" label="Add to playlist" className="h-7 text-xs" />
                    <Button variant="destructive-outline" size="xs" onClick={() => setRemoveOpen(true)}>
                      <Trash2 className="h-3.5 w-3.5" /> Remove from playlist
                    </Button>
                    <Button variant="ghost" size="xs" onClick={() => setSelected(new Set())}>Clear</Button>
                  </div>
                </div>
              ) : null}

              {itemsQuery.isLoading ? (
                <div className="p-4">
                  <TrackRowsSkeleton rows={8} />
                  {loadProgress ? (
                    <p className="mt-3 text-center text-xs text-muted">
                      Loading tracks… {loadProgress.loaded}{loadProgress.total > 0 ? ` of ${loadProgress.total}` : ''}
                    </p>
                  ) : null}
                </div>
              ) : itemsQuery.isError ? (
                <div className="p-4">
                  <ErrorState error={itemsQuery.error} onRetry={() => void itemsQuery.refetch()} compact />
                </div>
              ) : items.length === 0 ? (
                <EmptyState
                  icon={ListMusic}
                  title="This playlist is empty"
                  description={canEditItems ? 'Search Spotify and add the first tracks to get it started.' : 'The owner has not added any tracks yet.'}
                  action={canEditItems ? <Button onClick={() => setAddDialogOpen(true)}><Plus className="h-4 w-4" /> Add tracks</Button> : undefined}
                  className="m-4 border-0"
                />
              ) : filteredItems.length === 0 ? (
                <EmptyState
                  icon={Search}
                  title="No tracks match your search"
                  description={`Nothing in this playlist matches “${search.trim()}”.`}
                  action={<Button variant="outline" onClick={() => setSearch('')}>Clear search</Button>}
                  className="m-4 border-0"
                />
              ) : reorderMode ? (
                <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={(event) => void handleDragEnd(event)}>
                  <SortableContext items={items.map((item) => String(item.position))} strategy={verticalListSortingStrategy}>
                    <div>
                      {items.map((item) => (
                        <SortableTrackRow key={String(item.position)} item={item} actions={null} />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              ) : (
                <>
                  <div className="flex items-center gap-3 border-b border-border/60 bg-elevated/30 px-3 py-2 text-xs text-muted sm:px-4">
                    {canEditItems ? (
                      <input
                        type="checkbox"
                        checked={filteredItems.length > 0 && selectedItems.length === filteredItems.length}
                        onChange={toggleSelectAll}
                        aria-label="Select all visible tracks"
                        className="h-4 w-4 cursor-pointer rounded border-input accent-[rgb(var(--primary))]"
                      />
                    ) : <span className="w-4" />}
                    <span className="w-6 text-right">#</span>
                    <span className="flex-1">Title</span>
                    <span className="w-11 text-right">Time</span>
                    <span className="w-[104px]" />
                  </div>
                  <div>
                    {filteredItems.map((item) => {
                      const key = rowKey(item);
                      const uri = item.track.uri;
                      const isDuplicate = Boolean(uri && items.filter((other) => other.track.uri === uri).length > 1);
                      return (
                        <PlaylistTrackRow
                          key={key}
                          item={item}
                          selectable={canEditItems}
                          selected={selected.has(key)}
                          onToggle={() => toggleSelect(key)}
                          showAddedAt
                          actions={
                            <>
                              {isDuplicate ? (
                                <span className="mr-1 hidden rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-semibold text-amber-600 dark:text-amber-300 lg:inline" title="This track appears more than once in this playlist">
                                  Duplicate
                                </span>
                              ) : null}
                              <AddToPlaylistMenu tracks={[item.track]} />
                              <button
                                type="button"
                                onClick={() => void handleSaveOne(item)}
                                disabled={!item.track.id}
                                className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-primary disabled:opacity-40"
                                aria-label={`Save ${item.track.name} to track library`}
                                title="Save to track library"
                              >
                                <BookmarkPlus className="h-4 w-4" />
                              </button>
                              {item.track.externalUrl ? (
                                <a
                                  href={item.track.externalUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-foreground"
                                  aria-label={`Open ${item.track.name} in Spotify`}
                                  title="Open in Spotify"
                                >
                                  <ExternalLink className="h-4 w-4" />
                                </a>
                              ) : null}
                            </>
                          }
                        />
                      );
                    })}
                  </div>
                </>
              )}
            </Card>

            {!canEditItems ? (
              <p className="mt-3 text-xs text-muted">
                You can read this playlist and save its tracks to your library. Only the owner or a collaborator can add, remove or reorder tracks.
              </p>
            ) : null}

            {/* Dialogs */}
            <TrackSearchDialog
              open={addDialogOpen}
              onOpenChange={setAddDialogOpen}
              title={`Add tracks to "${details.name}"`}
              description="Search Spotify and pick the tracks to append to this playlist."
              onSelect={handleAddTracks}
              actionLabel="Add to playlist"
              busy={adding}
            />

            <ConfirmDialog
              open={removeOpen}
              onOpenChange={setRemoveOpen}
              title={`Remove ${selectedItems.length} ${selectedItems.length === 1 ? 'track' : 'tracks'} from this playlist?`}
              description={
                <div className="space-y-2">
                  <p>Tracks are removed from the playlist on Spotify. This cannot be undone automatically.</p>
                  {duplicateSelected > 0 ? (
                    <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-200">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>
                        {duplicateSelected} of the selected {duplicateSelected === 1 ? 'track appears' : 'tracks appear'} more than once in this playlist. Spotify removes
                        every occurrence of a selected track — use “Remove duplicates” if you want to keep one copy.
                      </span>
                    </p>
                  ) : null}
                  {selectedItems.some((item) => item.track.isLocal) ? (
                    <p className="text-xs text-muted">Local files cannot be removed through the Spotify API and will be skipped.</p>
                  ) : null}
                </div>
              }
              confirmLabel="Remove tracks"
              destructive
              loading={removing}
              onConfirm={confirmRemoveSelected}
            />

            <ConfirmDialog
              open={dedupeOpen}
              onOpenChange={setDedupeOpen}
              title="Remove duplicate tracks?"
              description={
                <div className="space-y-2">
                  <p>
                    MixSongs scans up to the first {formatNumber(MAX_LOADED_ITEMS)} tracks and removes repeated copies of the same Spotify track URI, keeping the
                    first occurrence in its original position.
                  </p>
                  <p className="text-xs text-muted">
                    Spotify removes tracks by URI, so MixSongs removes all copies of a duplicated track and re-inserts one copy at the original index. Local files
                    are left untouched. Every re-inserted track is recorded in your activity log.
                  </p>
                </div>
              }
              confirmLabel="Remove duplicates"
              loading={deduping}
              onConfirm={handleDedupe}
            />

            <ConfirmDialog
              open={unfollowOpen}
              onOpenChange={setUnfollowOpen}
              title="Remove playlist from your Spotify library?"
              description={
                <div className="space-y-2">
                  <p><span className="font-medium text-foreground">{details.name}</span> will be removed from <span className="font-medium text-foreground">Your Library</span> on Spotify.</p>
                  <p className="flex items-start gap-2 rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>Spotify's Web API has no delete-playlist endpoint. The playlist itself stays on Spotify and can still be opened from a direct link.</span>
                  </p>
                </div>
              }
              confirmLabel="Remove from library"
              destructive
              loading={unfollowing}
              onConfirm={handleUnfollow}
            />
          </>
        )}
      </SpotifyGate>
    </div>
  );
}
