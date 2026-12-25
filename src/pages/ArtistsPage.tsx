import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  ExternalLink,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  SearchInput,
  Segmented,
  SkeletonCards,
  Spinner,
} from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/dialog';
import { InfoTip } from '@/components/ui/overlays';
import { SpotifyGate } from '@/components/common/SpotifyGate';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { fetchArtist, searchArtists } from '@/services/spotifyOps';
import { addWorkspaceArtist, removeWorkspaceArtist } from '@/services/artists';
import { logActivity } from '@/services/activity';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { getErrorMessage } from '@/lib/errors';
import { formatCompact, formatNumber, relativeTime } from '@/lib/utils';
import type { Artist } from '@/types/spotify';
import type { WorkspaceArtist } from '@/types/models';

type TabKey = 'managed' | 'discover';

export function ArtistsPage() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const managed = useWorkspaceStore((state) => state.artists);
  const { success, error: toastError } = useToast();

  const [tab, setTab] = useState<TabKey>('managed');
  const [search, setSearch] = useState('');
  const [discoverQuery, setDiscoverQuery] = useState('');
  const debounced = useDebouncedValue(discoverQuery, 400);
  const [results, setResults] = useState<Artist[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<unknown>(null);
  const [searched, setSearched] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<WorkspaceArtist | null>(null);
  const [removing, setRemoving] = useState(false);

  const managedById = useMemo(() => new Map(managed.data.map((artist) => [artist.spotifyArtistId, artist])), [managed.data]);

  const filteredManaged = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return managed.data;
    return managed.data.filter(
      (artist) => artist.name.toLowerCase().includes(term) || artist.genres.some((genre) => genre.toLowerCase().includes(term)),
    );
  }, [managed.data, search]);

  useEffect(() => {
    if (tab !== 'discover') return;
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
    searchArtists(term, 10)
      .then((artists) => {
        if (cancelled) return;
        setResults(artists);
        setSearched(true);
      })
      .catch((error) => {
        if (cancelled) return;
        setSearchError(error);
        setResults([]);
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, tab]);

  const addArtist = async (artist: Artist, fromDiscover: boolean) => {
    if (!uid) return;
    setBusyId(artist.id);
    try {
      const existing = managedById.has(artist.id);
      await addWorkspaceArtist(uid, artist);
      if (!existing) {
        await logActivity(uid, {
          action: 'artist.added',
          category: 'artist',
          title: `Added artist ${artist.name}`,
          description: 'Artist saved to your workspace.',
          entityId: artist.id,
          entityType: 'artist',
          metadata: { genres: artist.genres.slice(0, 5) },
        });
        success('Artist added', `${artist.name} is now in your workspace.`);
      } else {
        success('Artist refreshed', `${artist.name}'s Spotify details were updated.`);
        if (fromDiscover) setTab('managed');
      }
    } catch (err) {
      toastError('Could not save artist', getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const refreshManaged = async (artist: WorkspaceArtist) => {
    if (!uid) return;
    setBusyId(artist.spotifyArtistId);
    try {
      const fresh = await fetchArtist(artist.spotifyArtistId);
      await addWorkspaceArtist(uid, fresh);
      success('Artist refreshed', `${artist.name}'s details were updated from Spotify.`);
    } catch (err) {
      toastError('Could not refresh artist', getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = async () => {
    if (!uid || !removeTarget) return;
    setRemoving(true);
    try {
      await removeWorkspaceArtist(uid, removeTarget.id);
      await logActivity(uid, {
        action: 'artist.removed',
        category: 'artist',
        title: `Removed artist ${removeTarget.name}`,
        description: 'Artist removed from your MixSongs workspace. Spotify was not changed.',
        entityId: removeTarget.spotifyArtistId,
        entityType: 'artist',
        metadata: {},
      });
      success('Artist removed', `${removeTarget.name} was removed from your workspace.`);
    } catch (err) {
      toastError('Could not remove artist', getErrorMessage(err));
    } finally {
      setRemoveTarget(null);
      setRemoving(false);
    }
  };

  return (
    <div>
      <PageHeader
        eyebrow="Library"
        title="Artist manager"
        description="Keep the artists you work with in one place. Add artists from Spotify, link them to playlists and jump into their releases."
        actions={
          <Button variant={tab === 'discover' ? 'primary' : 'outline'} onClick={() => setTab('discover')}>
            <UserPlus className="h-4 w-4" /> Add artist
          </Button>
        }
      />

      <SpotifyGate title="Connect Spotify to manage artists" description="Artist search and metadata come from Spotify's Web API. Connect your account to add and refresh artists.">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Segmented<TabKey>
            value={tab}
            onChange={setTab}
            options={[
              { value: 'managed', label: `Managed artists${managed.loaded ? ` (${managed.data.length})` : ''}` },
              { value: 'discover', label: 'Discover on Spotify' },
            ]}
          />
          {tab === 'managed' ? (
            <SearchInput value={search} onChange={setSearch} placeholder="Search managed artists or genres…" className="sm:max-w-xs" />
          ) : null}
        </div>

        {tab === 'managed' ? (
          !managed.loaded ? (
            <SkeletonCards count={6} />
          ) : managed.error ? (
            <ErrorState error={new Error(managed.error)} onRetry={() => setSearch('')} />
          ) : managed.data.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No managed artists yet"
              description="Search Spotify for the artists you produce, manage or promote and add them to your workspace."
              action={<Button onClick={() => setTab('discover')}><Search className="h-4 w-4" /> Discover artists</Button>}
            />
          ) : filteredManaged.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No artists match your search"
              description={`Nothing in your managed artists matches “${search.trim()}”.`}
              action={<Button variant="outline" onClick={() => setSearch('')}>Clear search</Button>}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredManaged.map((artist) => {
                const busy = busyId === artist.spotifyArtistId;
                return (
                  <Card key={artist.id} className="surface-hover flex flex-col p-4">
                    <div className="flex items-start gap-3">
                      <Avatar src={artist.image} name={artist.name} size="lg" className="rounded-2xl" />
                      <div className="min-w-0 flex-1">
                        <Link to={`/artists/${artist.spotifyArtistId}`} className="block">
                          <h3 className="truncate font-display text-base font-semibold text-foreground transition hover:text-primary">{artist.name}</h3>
                        </Link>
                        <p className="mt-0.5 text-xs text-muted">Added {relativeTime(artist.addedAt)}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {artist.genres.length > 0 ? (
                            artist.genres.slice(0, 3).map((genre) => <Badge key={genre} tone="neutral">{genre}</Badge>)
                          ) : (
                            <span className="text-[11px] text-muted">Genres not provided by Spotify</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-border bg-background/40 p-3 text-center">
                      <div>
                        <p className="tabular font-display text-lg font-bold text-foreground">
                          {artist.followers !== null ? formatCompact(artist.followers) : '—'}
                        </p>
                        <p className="text-[10px] font-medium uppercase tracking-wider text-muted">Followers</p>
                      </div>
                      <div>
                        <p className="tabular font-display text-lg font-bold text-foreground">
                          {artist.popularity !== null ? artist.popularity : '—'}
                        </p>
                        <p className="flex items-center justify-center gap-1 text-[10px] font-medium uppercase tracking-wider text-muted">
                          Popularity
                          <InfoTip label="Follower counts, popularity and genres are shown only when Spotify includes them for your app. Newer Spotify apps often receive 'Not provided'.">
                            <span className="cursor-help">ⓘ</span>
                          </InfoTip>
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/70 pt-3">
                      <Button variant="ghost" size="sm" loading={busy} onClick={() => void refreshManaged(artist)}>
                        {!busy ? <RefreshCw className="h-3.5 w-3.5" /> : null} Refresh
                      </Button>
                      <div className="flex items-center gap-1">
                        <Button variant="ghost" size="icon-sm" onClick={() => setRemoveTarget(artist)} aria-label={`Remove ${artist.name}`} title="Remove from workspace">
                          <Trash2 className="h-4 w-4" />
                        </Button>
                        <Link to={`/artists/${artist.spotifyArtistId}`}>
                          <Button variant="outline" size="sm">Open <ArrowUpRight className="h-3.5 w-3.5" /></Button>
                        </Link>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )
        ) : (
          <div>
            <SearchInput value={discoverQuery} onChange={setDiscoverQuery} placeholder="Search artists on Spotify…" autoFocus className="max-w-xl" />
            <div className="mt-5">
              {searching ? (
                <div className="surface flex items-center justify-center py-16"><Spinner label="Searching Spotify…" /></div>
              ) : searchError ? (
                <ErrorState error={searchError} compact />
              ) : !searched ? (
                <EmptyState
                  icon={Search}
                  title="Find an artist on Spotify"
                  description="Type at least 2 characters — a name, project or alias. Spotify returns up to 10 matching artists."
                />
              ) : results.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title={`No artists matched “${debounced.trim()}”`}
                  description="Check the spelling or try the artist's Spotify profile name."
                />
              ) : (
                <div className="surface divide-y divide-border overflow-hidden">
                  {results.map((artist) => {
                    const isManaged = managedById.has(artist.id);
                    const busy = busyId === artist.id;
                    return (
                      <div key={artist.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <Avatar src={artist.image} name={artist.name} size="lg" />
                          <div className="min-w-0">
                            <p className="truncate font-medium text-foreground">{artist.name}</p>
                            <p className="mt-0.5 text-xs text-muted">
                              {artist.followers !== null ? `${formatNumber(artist.followers)} followers` : 'Followers not provided by Spotify'}
                              {artist.popularity !== null ? ` · Popularity ${artist.popularity}` : ''}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {artist.genres.length > 0 ? (
                                artist.genres.slice(0, 3).map((genre) => <Badge key={genre} tone="neutral">{genre}</Badge>)
                              ) : (
                                <span className="text-[11px] text-muted">Genres not provided by Spotify</span>
                              )}
                            </div>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          {artist.externalUrl ? (
                            <a href={artist.externalUrl} target="_blank" rel="noreferrer" className="focus-ring rounded-lg p-2 text-muted transition hover:bg-elevated hover:text-foreground" aria-label={`Open ${artist.name} in Spotify`}>
                              <ExternalLink className="h-4 w-4" />
                            </a>
                          ) : null}
                          {isManaged ? (
                            <Link to={`/artists/${artist.id}`}><Button variant="outline" size="sm">Open artist</Button></Link>
                          ) : (
                            <Button size="sm" loading={busy} onClick={() => void addArtist(artist, true)}>
                              {!busy ? <UserPlus className="h-3.5 w-3.5" /> : null} Add to workspace
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </SpotifyGate>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        onOpenChange={(open) => (!open ? setRemoveTarget(null) : undefined)}
        title={`Remove ${removeTarget?.name ?? 'artist'} from your workspace?`}
        description="The artist is removed from your MixSongs artist manager and unlinked from your playlists. Your Spotify account and any playlists are not changed."
        confirmLabel="Remove artist"
        destructive
        loading={removing}
        onConfirm={confirmRemove}
      />
    </div>
  );
}
