import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookmarkPlus,
  Download,
  ExternalLink,
  FileText,
  Music2,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  SearchInput,
  Segmented,
  Select,
  SkeletonRows,
  Spinner,
} from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/dialog';
import { TrackRow } from '@/components/tracks/TrackRow';
import { AddToPlaylistMenu } from '@/components/tracks/AddToPlaylistMenu';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { searchTracks } from '@/services/spotifyOps';
import { clearWorkspaceTracks, removeWorkspaceTrack, saveWorkspaceTracks } from '@/services/tracks';
import { exportTracksCsv, exportTracksListCsv } from '@/services/exports';
import { logActivity, toActivityTrackRefs } from '@/services/activity';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { getErrorMessage } from '@/lib/errors';
import { workspaceTrackToTrack } from '@/lib/trackConvert';
import { formatNumber, relativeTime } from '@/lib/utils';
import type { Track } from '@/types/spotify';

const PAGE_SIZE = 25;

type TabKey = 'library' | 'search';
type SortKey = 'added' | 'title' | 'artist' | 'duration';

export function TrackLibraryPage() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const tracks = useWorkspaceStore((state) => state.tracks);
  const { success, error: toastError } = useToast();

  const [tab, setTab] = useState<TabKey>('library');
  // Library state
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<SortKey>('added');
  const [page, setPage] = useState(1);
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // Search state
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query, 400);
  const [results, setResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<unknown>(null);
  const [searched, setSearched] = useState(false);
  const [picked, setPicked] = useState<Record<string, Track>>({});
  const [saving, setSaving] = useState(false);

  const savedIds = useMemo(() => new Set(tracks.data.map((track) => track.spotifyTrackId)), [tracks.data]);

  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [search, sort]);

  useEffect(() => {
    if (tab !== 'search') return;
    const term = debounced.trim();
    if (term.length < 2) {
      setResults([]);
      setSearched(false);
      setSearchError(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setSearchError(null);
    searchTracks(term, 10)
      .then((list) => {
        if (cancelled) return;
        setResults(list.filter((track) => track.id && !track.isLocal));
        setSearched(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setSearchError(err);
        setResults([]);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, tab]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    let list = tracks.data.filter((track) => {
      if (!term) return true;
      return (
        track.name.toLowerCase().includes(term) ||
        track.artistNames.toLowerCase().includes(term) ||
        track.album.name.toLowerCase().includes(term)
      );
    });
    if (sort === 'title') list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'artist') list = [...list].sort((a, b) => a.artistNames.localeCompare(b.artistNames));
    if (sort === 'duration') list = [...list].sort((a, b) => b.durationMs - a.durationMs);
    return list;
  }, [tracks.data, search, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const pickedTracks = Object.values(picked);
  const allPageSelected = pageItems.length > 0 && pageItems.every((item) => selected.has(item.id));

  const togglePicked = (track: Track) => {
    if (!track.id) return;
    setPicked((current) => {
      const next = { ...current };
      if (next[track.id!]) delete next[track.id!];
      else next[track.id!] = track;
      return next;
    });
  };

  const toggleSelected = (id: string) => {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectPage = () => {
    setSelected((current) => {
      const next = new Set(current);
      if (allPageSelected) for (const item of pageItems) next.delete(item.id);
      else for (const item of pageItems) next.add(item.id);
      return next;
    });
  };

  const savePicked = async (targets: Track[]) => {
    if (!uid || targets.length === 0) return;
    setSaving(true);
    try {
      const count = await saveWorkspaceTracks(uid, targets, { source: 'search' });
      await logActivity(uid, {
        action: 'tracks.saved',
        category: 'track',
        title: `Saved ${count} ${count === 1 ? 'track' : 'tracks'} from Spotify search`,
        entityType: 'track',
        metadata: { count, tracks: toActivityTrackRefs(targets) },
      });
      success('Saved to track library', `${count} ${count === 1 ? 'track is' : 'tracks are'} now in your library.`);
      setPicked({});
    } catch (err) {
      toastError('Could not save tracks', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!uid || !removeTarget) return;
    setRemoving(true);
    const track = tracks.data.find((item) => item.id === removeTarget);
    try {
      await removeWorkspaceTrack(uid, removeTarget);
      await logActivity(uid, {
        action: 'track.removed_from_library',
        category: 'track',
        title: `Removed ${track?.name ?? 'a track'} from the track library`,
        trackId: removeTarget,
        entityId: removeTarget,
        entityType: 'track',
        metadata: {},
      });
      success('Track removed', 'The track was removed from your MixSongs library. Spotify was not changed.');
    } catch (err) {
      toastError('Could not remove track', getErrorMessage(err));
    } finally {
      setRemoveTarget(null);
      setRemoving(false);
    }
  };

  const handleBulkRemove = async () => {
    if (!uid || selected.size === 0) return;
    const ids = [...selected];
    setClearing(true);
    try {
      await clearWorkspaceTracks(uid, ids);
      await logActivity(uid, {
        action: 'tracks.removed_from_library',
        category: 'track',
        title: `Removed ${ids.length} ${ids.length === 1 ? 'track' : 'tracks'} from the track library`,
        metadata: { count: ids.length },
      });
      success('Tracks removed', `${ids.length} ${ids.length === 1 ? 'track was' : 'tracks were'} removed from your library.`);
      setSelected(new Set());
    } catch (err) {
      toastError('Could not remove tracks', getErrorMessage(err));
    } finally {
      setClearOpen(false);
      setClearing(false);
    }
  };

  const selectedTracks: Track[] = tracks.data.filter((track) => selected.has(track.id)).map(workspaceTrackToTrack);

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="Track library"
        description="Save tracks from playlists and Spotify search into your own curated library, then push them into any playlist you own."
        actions={
          tracks.data.length > 0 ? (
            <>
              <Button variant="outline" onClick={() => exportTracksCsv(tracks.data)}>
                <Download className="h-4 w-4" /> Export CSV
              </Button>
              <AddToPlaylistMenu tracks={selectedTracks} variant="button" label={selectedTracks.length > 0 ? `Add ${selectedTracks.length} to playlist` : 'Add to playlist'} />
            </>
          ) : null
        }
      />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Segmented<TabKey>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'library', label: `Saved tracks${tracks.loaded ? ` (${tracks.data.length})` : ''}` },
            { value: 'search', label: 'Search Spotify' },
          ]}
        />
        {tab === 'library' && tracks.data.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput value={search} onChange={setSearch} placeholder="Search saved tracks…" className="w-full sm:w-64" />
            <Select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="Sort saved tracks" className="w-auto min-w-[150px]">
              <option value="added">Recently added</option>
              <option value="title">Title A–Z</option>
              <option value="artist">Artist A–Z</option>
              <option value="duration">Longest first</option>
            </Select>
          </div>
        ) : null}
      </div>

      {tab === 'library' ? (
        !tracks.loaded ? (
          <SkeletonRows rows={6} />
        ) : tracks.error ? (
          <ErrorState error={new Error(tracks.error)} />
        ) : tracks.data.length === 0 ? (
          <EmptyState
            icon={Music2}
            title="Your track library is empty"
            description="Save tracks from any playlist or from Spotify search. Saved tracks can be exported, filtered in the Smart Builder and added to your playlists."
            action={
              <>
                <Button onClick={() => setTab('search')} disabled={!connected}><Search className="h-4 w-4" /> Search Spotify</Button>
                <Link to="/playlists"><Button variant="outline">Open a playlist</Button></Link>
              </>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No saved tracks match your search"
            description={`Nothing in your library matches “${search.trim()}”.`}
            action={<Button variant="outline" onClick={() => setSearch('')}>Clear search</Button>}
          />
        ) : (
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-3 border-b border-border bg-elevated/30 px-4 py-2.5">
              <input
                type="checkbox"
                checked={allPageSelected}
                onChange={toggleSelectPage}
                aria-label="Select all tracks on this page"
                className="h-4 w-4 cursor-pointer rounded border-input accent-[rgb(var(--primary))]"
              />
              <span className="text-xs text-muted">
                {filtered.length} {filtered.length === 1 ? 'track' : 'tracks'}{search.trim() ? ` matching “${search.trim()}”` : ''}
              </span>
              {selected.size > 0 ? (
                <>
                  <Badge tone="green">{selected.size} selected</Badge>
                  <div className="ml-auto flex flex-wrap items-center gap-1.5">
                    <AddToPlaylistMenu tracks={selectedTracks} variant="button" label="Add to playlist" className="h-7 text-xs" />
                    <Button variant="destructive-outline" size="xs" onClick={() => setClearOpen(true)}>
                      <Trash2 className="h-3.5 w-3.5" /> Remove from library
                    </Button>
                    <Button variant="ghost" size="xs" onClick={() => setSelected(new Set())}>Clear</Button>
                  </div>
                </>
              ) : null}
            </div>
            <div>
              {pageItems.map((track) => (
                <TrackRow
                  key={track.id}
                  track={workspaceTrackToTrack(track)}
                  selected={selected.has(track.id)}
                  onToggle={() => toggleSelected(track.id)}
                  meta={
                    <span>
                      Saved {track.addedAt ? relativeTime(track.addedAt) : '—'}
                      {track.source ? ` · from ${track.source}` : ''}
                    </span>
                  }
                  actions={
                    <>
                      <AddToPlaylistMenu tracks={[workspaceTrackToTrack(track)]} />
                      {track.externalUrl ? (
                        <a
                          href={track.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-foreground"
                          aria-label={`Open ${track.name} in Spotify`}
                          title="Open in Spotify"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setRemoveTarget(track.id)}
                        className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-destructive"
                        aria-label={`Remove ${track.name} from library`}
                        title="Remove from library"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  }
                />
              ))}
            </div>
            <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 sm:flex-row">
              <span className="text-xs text-muted">
                Page {safePage} of {totalPages} · {formatNumber(filtered.length)} saved tracks
              </span>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="xs" disabled={safePage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button>
                <Button variant="outline" size="xs" disabled={safePage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>Next</Button>
              </div>
            </div>
          </Card>
        )
      ) : !connected ? (
        <EmptyState
          icon={Music2}
          title="Connect Spotify to search tracks"
          description="Track search uses Spotify's Web API. Connect your account from the dashboard or Spotify settings."
          action={<Link to="/spotify"><Button variant="outline">Spotify connection</Button></Link>}
        />
      ) : (
        <div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput value={query} onChange={setQuery} placeholder="Search songs, artists or albums on Spotify…" autoFocus className="sm:max-w-xl sm:flex-1" />
            {pickedTracks.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted">{pickedTracks.length} selected</span>
                <Button variant="ghost" size="sm" onClick={() => setPicked({})}>Clear</Button>
                <Button size="sm" loading={saving} onClick={() => void savePicked(pickedTracks)}>
                  <BookmarkPlus className="h-3.5 w-3.5" /> Save to library ({pickedTracks.length})
                </Button>
                <AddToPlaylistMenu tracks={pickedTracks} variant="button" label="Add to playlist" className="h-8" />
                <Button variant="outline" size="sm" onClick={() => exportTracksListCsv(`mixsongs-search-${new Date().toISOString().slice(0, 10)}.csv`, pickedTracks)}>
                  <FileText className="h-3.5 w-3.5" /> CSV
                </Button>
              </div>
            ) : null}
          </div>
          <p className="mt-2 text-[11px] text-muted">Spotify returns up to 10 results per search. Pick tracks to save them to your library or add them straight to a playlist.</p>

          <div className="mt-5">
            {searching ? (
              <div className="surface flex items-center justify-center py-16"><Spinner label="Searching Spotify…" /></div>
            ) : searchError ? (
              <ErrorState error={searchError} compact />
            ) : !searched ? (
              <EmptyState
                icon={Search}
                title="Search Spotify for tracks"
                description="Type at least 2 characters. Search by song title, artist name or a mix like “artist:daft punk”."
              />
            ) : results.length === 0 ? (
              <EmptyState
                icon={Music2}
                title={`No tracks matched “${debounced.trim()}”`}
                description="Check the spelling or try searching for the artist instead."
              />
            ) : (
              <Card className="overflow-hidden">
                <div className="flex items-center justify-between border-b border-border bg-elevated/30 px-4 py-2 text-xs text-muted">
                  <span>{results.length} results for “{debounced.trim()}”</span>
                  <span>{savedIds.size} tracks already in your library</span>
                </div>
                <div>
                  {results.map((track) => {
                    const isPicked = Boolean(track.id && picked[track.id]);
                    const isSaved = Boolean(track.id && savedIds.has(track.id));
                    return (
                      <TrackRow
                        key={track.id ?? track.uri}
                        track={track}
                        selected={isPicked}
                        onToggle={() => togglePicked(track)}
                        actions={
                          <>
                            {isSaved ? <Badge tone="green">Saved</Badge> : null}
                            <AddToPlaylistMenu tracks={[track]} />
                            {!isSaved ? (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => void savePicked([track])}
                                className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-primary disabled:opacity-40"
                                aria-label={`Save ${track.name} to library`}
                                title="Save to track library"
                              >
                                <BookmarkPlus className="h-4 w-4" />
                              </button>
                            ) : null}
                            {track.externalUrl ? (
                              <a
                                href={track.externalUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-foreground"
                                aria-label={`Open ${track.name} in Spotify`}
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
              </Card>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => (!open ? setRemoveTarget(null) : undefined)}
        title="Remove track from your library?"
        description="The track is removed from your MixSongs track library. Your Spotify account and playlists are not changed."
        confirmLabel="Remove track"
        destructive
        loading={removing}
        onConfirm={handleRemove}
      />

      <ConfirmDialog
        open={clearOpen}
        onOpenChange={setClearOpen}
        title={`Remove ${selected.size} ${selected.size === 1 ? 'track' : 'tracks'} from your library?`}
        description="Selected tracks are removed from your MixSongs track library. Your Spotify account and playlists are not changed."
        confirmLabel="Remove from library"
        destructive
        loading={clearing}
        onConfirm={handleBulkRemove}
      />
    </div>
  );
}
