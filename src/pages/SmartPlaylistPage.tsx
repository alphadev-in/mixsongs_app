import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownUp,
  BookmarkPlus,
  Check,
  ChevronDown,
  Download,
  ExternalLink,
  FileText,
  Layers,
  ListMusic,
  Loader2,
  Plus,
  Save,
  Scissors,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  InlineError,
  PageHeader,
  Segmented,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { ConfirmDialog, Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger, Switch } from '@/components/ui/overlays';
import { TrackRow } from '@/components/tracks/TrackRow';
import { TrackSearchDialog } from '@/components/tracks/TrackSearchDialog';
import { AddToPlaylistMenu } from '@/components/tracks/AddToPlaylistMenu';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { fetchAllPlaylistItems, fetchMyPlaylists, addTracksToSpotifyPlaylist, createSpotifyPlaylist, playlistRef } from '@/services/spotifyOps';
import { gatherCandidates, type PoolPlaylistRef } from '@/services/smartPool';
import { createSmartTemplate, deleteSmartTemplate, updateSmartTemplate } from '@/services/templates';
import { exportTracksListCsv } from '@/services/exports';
import { logActivity, toActivityTrackRefs } from '@/services/activity';
import { DEFAULT_SMART_RULES, type SmartRules, type SmartTemplate } from '@/types/models';
import type { Track } from '@/types/spotify';
import { runSmartRules, trackDedupeKey } from '@/lib/smart';
import { SORT_OPTIONS } from '@/lib/constants';
import { getErrorMessage } from '@/lib/errors';
import { cn, formatDuration, formatTotalDuration } from '@/lib/utils';

type TabKey = 'build' | 'merge' | 'split' | 'templates';

interface SmartResult {
  tracks: Track[];
  sources: Record<string, string[]>;
  candidateCount: number;
  truncated: boolean;
  failures: string[];
}

interface MergeResult {
  tracks: Track[];
  truncated: boolean;
  failures: string[];
}

interface SplitChunk {
  name: string;
  tracks: Track[];
}

// ── Shared: playlist source picker ─────────────────────────────────────────

function PlaylistPicker({
  playlists,
  selected,
  onToggle,
  loading,
  emptyHint,
}: {
  playlists: PoolPlaylistRef[];
  selected: string[];
  onToggle: (id: string) => void;
  loading?: boolean;
  emptyHint: string;
}) {
  if (loading) {
    return (
      <div className="space-y-2">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-9 w-full" />
        ))}
      </div>
    );
  }
  if (playlists.length === 0) {
    return <p className="rounded-xl border border-dashed border-border bg-background/30 p-3 text-xs leading-relaxed text-muted">{emptyHint}</p>;
  }
  return (
    <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-border bg-background/40 p-1.5">
      {playlists.map((playlist) => {
        const checked = selected.includes(playlist.id);
        return (
          <label
            key={playlist.id}
            className={cn(
              'flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition',
              checked ? 'bg-primary/10 text-foreground' : 'text-muted hover:bg-elevated hover:text-foreground',
            )}
          >
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onToggle(playlist.id)}
              className="h-4 w-4 shrink-0 cursor-pointer rounded border-input accent-[rgb(var(--primary))]"
            />
            <ListMusic className="h-4 w-4 shrink-0 text-muted" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
            {checked ? <span className="text-[10px] font-semibold uppercase tracking-wider text-primary">#{selected.indexOf(playlist.id) + 1}</span> : null}
          </label>
        );
      })}
    </div>
  );
}

// ── Shared: new playlist dialog ────────────────────────────────────────────

function NewPlaylistDialog({
  open,
  onOpenChange,
  defaultName,
  defaultPublic,
  count,
  busy,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultName: string;
  defaultPublic: boolean;
  count: number;
  busy: boolean;
  onCreate: (input: { name: string; description: string; public: boolean }) => void | Promise<void>;
}) {
  const [name, setName] = useState(defaultName);
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(defaultPublic);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName(defaultName);
      setDescription('');
      setIsPublic(defaultPublic);
      setError(null);
    }
  }, [open, defaultName, defaultPublic]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Give the new playlist a name.');
      return;
    }
    if (trimmed.length > 100) {
      setError('Spotify allows up to 100 characters.');
      return;
    }
    if (description.length > 300) {
      setError('Spotify allows up to 300 characters for the description.');
      return;
    }
    await onCreate({ name: trimmed, description, public: isPublic });
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!busy ? onOpenChange(next) : undefined)}>
      <DialogContent title="Save as a new Spotify playlist" description={`${count} ${count === 1 ? 'track' : 'tracks'} will be added to a new playlist in your Spotify account.`}>
        {error ? <div className="mb-3"><InlineError error={new Error(error)} /></div> : null}
        <div className="space-y-4">
          <div>
            <label htmlFor="smart-new-name" className="mb-1.5 block text-sm font-medium text-foreground">Playlist name</label>
            <input
              id="smart-new-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              className="input-base"
              placeholder="Playlist name"
              autoFocus
            />
          </div>
          <div>
            <label htmlFor="smart-new-desc" className="mb-1.5 block text-sm font-medium text-foreground">Description <span className="font-normal text-muted">(optional)</span></label>
            <Textarea id="smart-new-desc" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={300} rows={2} placeholder="Built with the MixSongs Smart Builder" />
          </div>
          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background/40 p-3">
            <span>
              <span className="block text-sm font-medium text-foreground">Public playlist</span>
              <span className="block text-xs text-muted">When off, the playlist is private to you.</span>
            </span>
            <Switch checked={isPublic} onCheckedChange={setIsPublic} aria-label="Public playlist" />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button onClick={() => void submit()} loading={busy}><Plus className="h-4 w-4" /> Create playlist</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Shared: track results list ─────────────────────────────────────────────

function ResultTracks({ tracks, sourceMap }: { tracks: Track[]; sourceMap?: Record<string, string[]> }) {
  const [visible, setVisible] = useState(100);
  useEffect(() => setVisible(100), [tracks]);
  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border">
        {tracks.slice(0, visible).map((track, index) => (
          <TrackRow
            key={`${track.id ?? track.uri ?? track.name}-${index}`}
            track={track}
            index={index}
            meta={
              sourceMap?.[trackDedupeKey(track)] ? (
                <span className="flex items-center gap-1.5">
                  <Layers className="h-3 w-3" aria-hidden /> {sourceMap[trackDedupeKey(track)].join(' · ')}
                </span>
              ) : undefined
            }
            actions={
              track.externalUrl ? (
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
              ) : null
            }
          />
        ))}
      </div>
      {tracks.length > visible ? (
        <div className="mt-3 flex justify-center">
          <Button variant="outline" size="sm" onClick={() => setVisible((value) => value + 200)}>
            Show more ({tracks.length - visible} remaining)
          </Button>
        </div>
      ) : null}
    </>
  );
}

// ── Build tab ──────────────────────────────────────────────────────────────

function BuildTab({
  rules,
  setRules,
  allPlaylists,
  playlistsLoading,
  spotifyConnected,
  onSaveTemplate,
}: {
  rules: SmartRules;
  setRules: (updater: (current: SmartRules) => SmartRules) => void;
  allPlaylists: PoolPlaylistRef[];
  playlistsLoading: boolean;
  spotifyConnected: boolean;
  onSaveTemplate: () => void;
}) {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const preferences = useAuthStore((state) => state.preferences);
  const artists = useWorkspaceStore((state) => state.artists.data);
  const workspaceTracks = useWorkspaceStore((state) => state.tracks.data);
  const workspacePlaylists = useWorkspaceStore((state) => state.playlists.data);
  const { success, info, error: toastError } = useToast();
  const navigate = useNavigate();

  const [manualOpen, setManualOpen] = useState(false);
  const [genreInput, setGenreInput] = useState('');
  const [building, setBuilding] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<SmartResult | null>(null);
  const [newDialogOpen, setNewDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const patch = (partial: Partial<SmartRules>) => setRules((current) => ({ ...current, ...partial }));

  const toggleList = (key: 'sourcePlaylistIds' | 'sourceArtistIds', id: string) =>
    setRules((current) => ({
      ...current,
      [key]: current[key].includes(id) ? current[key].filter((item) => item !== id) : [...current[key], id],
    }));

  const genreSuggestions = useMemo(() => {
    const all = new Set<string>();
    for (const artist of artists) for (const genre of artist.genres) all.add(genre);
    return [...all].sort().slice(0, 14);
  }, [artists]);

  const addGenre = (value: string) => {
    const trimmed = value.trim().toLowerCase();
    if (!trimmed) return;
    setRules((current) => (current.genres.includes(trimmed) || current.genres.length >= 20 ? current : { ...current, genres: [...current.genres, trimmed] }));
    setGenreInput('');
  };

  const playlistMap = useMemo(() => new Map(allPlaylists.map((playlist) => [playlist.id, playlist])), [allPlaylists]);
  const sourceCount =
    rules.sourcePlaylistIds.length + rules.sourceArtistIds.length + (rules.includeWorkspaceTracks ? 1 : 0) + (rules.manualTracks.length > 0 ? 1 : 0);

  const numberValue = (value: string, min: number, max: number, fallback: number | null): number | null => {
    if (value.trim() === '') return fallback;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return null;
    return Math.max(min, Math.min(max, Math.round(parsed)));
  };

  const validate = (): string | null => {
    if (sourceCount === 0) return 'Choose at least one source: a playlist, an artist, your track library or manual picks.';
    if (rules.sourcePlaylistIds.some((id) => !playlistMap.has(id)) && spotifyConnected) {
      // Missing playlists are handled as a source failure during the build.
    }
    if (rules.yearFrom !== null && rules.yearTo !== null && rules.yearFrom > rules.yearTo) return 'The "from" year must be before the "to" year.';
    if (rules.minPopularity !== null && rules.maxPopularity !== null && rules.minPopularity > rules.maxPopularity) {
      return 'Minimum popularity cannot be higher than maximum popularity.';
    }
    return null;
  };

  const build = async () => {
    if (!uid) return;
    const validation = validate();
    if (validation) {
      toastError('Check your rules', validation);
      return;
    }
    setBuilding(true);
    setProgress('Gathering candidate tracks…');
    setResult(null);
    try {
      const gathered = await gatherCandidates({
        rules,
        playlists: allPlaylists,
        artists,
        workspaceTracks,
        onProgress: setProgress,
      });
      if (gathered.candidates.length === 0) {
        setResult({ tracks: [], sources: {}, candidateCount: 0, truncated: false, failures: gathered.failures });
        info('No candidate tracks', gathered.failures[0] ?? 'The selected sources did not return any tracks.');
        return;
      }
      setProgress('Applying rules…');
      const tracks = runSmartRules(rules, gathered.candidates, { artistGenres: gathered.artistGenres });
      const sources: Record<string, string[]> = {};
      for (const candidate of gathered.candidates) sources[trackDedupeKey(candidate.track)] = candidate.sources;
      setResult({ tracks, sources, candidateCount: gathered.candidates.length, truncated: gathered.truncated, failures: gathered.failures });
      await logActivity(uid, {
        action: 'smart.applied',
        category: 'smart',
        title: `Smart Builder produced ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`,
        description: `${gathered.candidates.length} candidates from ${rules.sourcePlaylistIds.length} playlist(s), ${rules.sourceArtistIds.length} artist(s)${rules.includeWorkspaceTracks ? ', track library' : ''}.`,
        metadata: {
          resultCount: tracks.length,
          candidateCount: gathered.candidates.length,
          sourcePlaylists: rules.sourcePlaylistIds.length,
          tracks: toActivityTrackRefs(tracks),
        },
      });
      if (tracks.length === 0) info('No tracks matched', 'Candidates were found, but none matched every rule. Try relaxing a filter.');
    } catch (error) {
      toastError('Could not build the playlist', getErrorMessage(error));
    } finally {
      setBuilding(false);
      setProgress(null);
    }
  };

  const resultTracks = result?.tracks ?? [];
  const resultDuration = useMemo(() => resultTracks.reduce((total, track) => total + track.durationMs, 0), [resultTracks]);
  const ownedPlaylists = workspacePlaylists.filter((playlist) => playlist.isOwned);

  const createNewPlaylist = async (input: { name: string; description: string; public: boolean }) => {
    if (!uid || resultTracks.length === 0) return;
    setCreating(true);
    try {
      const details = await createSpotifyPlaylist(uid, { ...input, collaborative: false }, { tracks: resultTracks, source: 'smart' });
      await logActivity(uid, {
        action: 'smart.saved',
        category: 'smart',
        title: `Saved "${details.name}" from the Smart Builder`,
        description: `${resultTracks.length} tracks written to a new Spotify playlist.`,
        playlistId: details.id,
        playlistName: details.name,
        entityId: details.id,
        entityType: 'playlist',
        metadata: { count: resultTracks.length, tracks: toActivityTrackRefs(resultTracks) },
      });
      success('Playlist created', `"${details.name}" was created with ${resultTracks.length} ${resultTracks.length === 1 ? 'track' : 'tracks'}.`);
      setNewDialogOpen(false);
      navigate(`/playlists/${details.id}`);
    } catch (error) {
      toastError('Could not create the playlist', getErrorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[0.95fr_1.05fr]">
      {/* Rules */}
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>1. Choose your sources</CardTitle>
              <CardDescription>Tracks from every selected source are combined into one candidate pool.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-foreground">Playlists</p>
                {rules.sourcePlaylistIds.length > 0 ? <Badge tone="green">{rules.sourcePlaylistIds.length} selected</Badge> : null}
              </div>
              <PlaylistPicker
                playlists={allPlaylists}
                selected={rules.sourcePlaylistIds}
                onToggle={(id) => toggleList('sourcePlaylistIds', id)}
                loading={playlistsLoading}
                emptyHint="No playlists available yet. Sync a playlist to your workspace from My Playlists, or connect Spotify."
              />
              {rules.sourcePlaylistIds.some((id) => !playlistMap.has(id)) ? (
                <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-300">Some selected playlists are no longer available and will be skipped.</p>
              ) : null}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-foreground">Managed artists</p>
                <Link to="/artists" className="text-xs font-medium text-primary hover:underline">Manage artists</Link>
              </div>
              {artists.length === 0 ? (
                <p className="rounded-xl border border-dashed border-border bg-background/30 p-3 text-xs leading-relaxed text-muted">
                  Add artists in the Artist manager to use their Spotify top results as a source. Spotify returns up to 10 tracks per artist here.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {artists.map((artist) => {
                    const checked = rules.sourceArtistIds.includes(artist.spotifyArtistId);
                    return (
                      <button
                        key={artist.id}
                        type="button"
                        onClick={() => toggleList('sourceArtistIds', artist.spotifyArtistId)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                          checked ? 'border-primary/40 bg-primary/15 text-primary' : 'border-border bg-background/40 text-muted hover:border-primary/30 hover:text-foreground',
                        )}
                        aria-pressed={checked}
                      >
                        {checked ? <Check className="h-3 w-3" /> : null} {artist.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                Artist sources use Spotify track search (10 results per artist). Spotify's full artist top-tracks endpoint is not available on the Personal access tier.
              </p>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background/40 p-3">
              <span>
                <span className="flex items-center gap-1.5 text-sm font-medium text-foreground"><BookmarkPlus className="h-4 w-4 text-primary" /> Track library</span>
                <span className="mt-0.5 block text-xs text-muted">Include {workspaceTracks.length} saved {workspaceTracks.length === 1 ? 'track' : 'tracks'} from your workspace.</span>
              </span>
              <Switch checked={rules.includeWorkspaceTracks} onCheckedChange={(checked) => patch({ includeWorkspaceTracks: checked })} aria-label="Include workspace track library" />
            </label>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-semibold text-foreground">Manual picks</p>
                <Button variant="outline" size="xs" onClick={() => setManualOpen(true)}><Plus className="h-3.5 w-3.5" /> Add tracks</Button>
              </div>
              {rules.manualTracks.length === 0 ? (
                <p className="text-xs text-muted">No manual picks. Search Spotify to add specific tracks to the pool.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {rules.manualTracks.map((track) => (
                    <span key={track.id ?? track.uri} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/50 py-1 pl-2.5 pr-1 text-xs text-foreground">
                      <span className="max-w-[180px] truncate">{track.name}</span>
                      <button
                        type="button"
                        onClick={() => patch({ manualTracks: rules.manualTracks.filter((item) => item.id !== track.id) })}
                        className="rounded-full p-0.5 text-muted transition hover:bg-elevated hover:text-destructive"
                        aria-label={`Remove ${track.name} from manual picks`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>2. Shape the result</CardTitle>
              <CardDescription>Only filters you set are applied. Missing metadata never matches a filter.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-5">
            <div>
              <p className="mb-1.5 text-sm font-semibold text-foreground">Genres</p>
              <div className="flex gap-2">
                <input
                  value={genreInput}
                  onChange={(event) => setGenreInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addGenre(genreInput);
                    }
                  }}
                  placeholder="e.g. house, indie, hip-hop"
                  className="input-base"
                  aria-label="Add genre keyword"
                />
                <Button variant="outline" size="sm" onClick={() => addGenre(genreInput)} disabled={!genreInput.trim()}>Add</Button>
              </div>
              {rules.genres.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {rules.genres.map((genre) => (
                    <span key={genre} className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 py-1 pl-2.5 pr-1 text-xs font-medium text-primary">
                      {genre}
                      <button type="button" onClick={() => patch({ genres: rules.genres.filter((item) => item !== genre) })} className="rounded-full p-0.5 hover:bg-primary/20" aria-label={`Remove genre ${genre}`}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              {genreSuggestions.length > 0 ? (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-muted">From managed artists:</span>
                  {genreSuggestions.map((genre) => (
                    <button
                      key={genre}
                      type="button"
                      onClick={() => addGenre(genre)}
                      disabled={rules.genres.includes(genre)}
                      className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted transition hover:border-primary/40 hover:text-primary disabled:opacity-40"
                    >
                      + {genre}
                    </button>
                  ))}
                </div>
              ) : null}
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                Genres come from managed artists' Spotify profiles. Spotify does not always provide genres to newer apps — tracks whose artists have no known genres are excluded while a genre filter is active.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="year-from" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Release year from</label>
                <input
                  id="year-from"
                  type="number"
                  min={1900}
                  max={2100}
                  value={rules.yearFrom ?? ''}
                  onChange={(event) => patch({ yearFrom: numberValue(event.target.value, 1900, 2100, null) })}
                  placeholder="Any"
                  className="input-base tabular"
                />
              </div>
              <div>
                <label htmlFor="year-to" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Release year to</label>
                <input
                  id="year-to"
                  type="number"
                  min={1900}
                  max={2100}
                  value={rules.yearTo ?? ''}
                  onChange={(event) => patch({ yearTo: numberValue(event.target.value, 1900, 2100, null) })}
                  placeholder="Any"
                  className="input-base tabular"
                />
              </div>
              <div>
                <label htmlFor="pop-min" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Min popularity (0–100)</label>
                <input
                  id="pop-min"
                  type="number"
                  min={0}
                  max={100}
                  value={rules.minPopularity ?? ''}
                  onChange={(event) => patch({ minPopularity: numberValue(event.target.value, 0, 100, null) })}
                  placeholder="Any"
                  className="input-base tabular"
                />
              </div>
              <div>
                <label htmlFor="pop-max" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Max popularity (0–100)</label>
                <input
                  id="pop-max"
                  type="number"
                  min={0}
                  max={100}
                  value={rules.maxPopularity ?? ''}
                  onChange={(event) => patch({ maxPopularity: numberValue(event.target.value, 0, 100, null) })}
                  placeholder="Any"
                  className="input-base tabular"
                />
              </div>
              <div>
                <label htmlFor="added-month" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Added to playlist in</label>
                <input
                  id="added-month"
                  type="month"
                  value={rules.addedMonth ?? ''}
                  onChange={(event) => patch({ addedMonth: event.target.value || null })}
                  className="input-base"
                />
              </div>
              <div>
                <label htmlFor="smart-limit" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Limit result to</label>
                <input
                  id="smart-limit"
                  type="number"
                  min={1}
                  max={2000}
                  value={rules.limit ?? ''}
                  onChange={(event) => patch({ limit: numberValue(event.target.value, 1, 2000, null) })}
                  placeholder="No limit"
                  className="input-base tabular"
                />
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                <span className="text-sm text-foreground">Exclude explicit tracks</span>
                <Switch checked={rules.excludeExplicit} onCheckedChange={(checked) => patch({ excludeExplicit: checked })} aria-label="Exclude explicit tracks" />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                <span className="text-sm text-foreground">Remove duplicate tracks</span>
                <Switch checked={rules.dedupeByUri} onCheckedChange={(checked) => patch({ dedupeByUri: checked })} aria-label="Remove duplicate tracks" />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                <span className="text-sm text-foreground">Also remove similar title + artist</span>
                <Switch checked={rules.dedupeSimilar} onCheckedChange={(checked) => patch({ dedupeSimilar: checked })} aria-label="Also remove similar title and artist" />
              </label>
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background/40 px-3 py-2.5">
                <span className="text-sm text-foreground">Safety cap</span>
                <Select
                  value={String(rules.maxTracks)}
                  onChange={(event) => patch({ maxTracks: Number(event.target.value) })}
                  aria-label="Maximum candidate tracks to fetch"
                  className="h-8 w-auto min-w-[96px] py-0 text-xs"
                >
                  {[100, 250, 500, 1000, 2000].map((value) => (
                    <option key={value} value={value}>{value} tracks</option>
                  ))}
                </Select>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="sort-by" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Sort results by</label>
                <Select id="sort-by" value={rules.sortBy} onChange={(event) => patch({ sortBy: event.target.value as SmartRules['sortBy'] })}>
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </Select>
              </div>
              <div>
                <label htmlFor="sort-dir" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-muted">Order</label>
                <Select id="sort-dir" value={rules.sortDir} onChange={(event) => patch({ sortDir: event.target.value as SmartRules['sortDir'] })} disabled={rules.sortBy === 'source'}>
                  <option value="asc">Ascending / oldest first</option>
                  <option value="desc">Descending / newest first</option>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
              <Button variant="ghost" size="sm" onClick={() => { setRules(() => ({ ...DEFAULT_SMART_RULES })); setResult(null); }}>Reset rules</Button>
              <Button variant="outline" size="sm" onClick={onSaveTemplate}><Save className="h-3.5 w-3.5" /> Save as template</Button>
              <Button onClick={() => void build()} loading={building} disabled={!spotifyConnected && rules.sourcePlaylistIds.length === 0 && rules.sourceArtistIds.length === 0}>
                {!building ? <Sparkles className="h-4 w-4" /> : null} Build playlist ({sourceCount} {sourceCount === 1 ? 'source' : 'sources'})
              </Button>
            </div>
            {!spotifyConnected ? (
              <p className="text-[11px] leading-relaxed text-muted">Spotify is not connected. You can still build from your workspace track library and manual picks — load manual picks while connected.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>

      {/* Results */}
      <div className="space-y-5">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>3. Review & save</CardTitle>
              <CardDescription>Results are previews until you save them to Spotify.</CardDescription>
            </div>
            {result ? <Badge tone={result.tracks.length > 0 ? 'green' : 'neutral'}>{result.tracks.length} {result.tracks.length === 1 ? 'track' : 'tracks'}</Badge> : null}
          </CardHeader>
          <CardContent>
            {building ? (
              <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
                <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden />
                <p className="text-sm text-muted">{progress ?? 'Building…'}</p>
                <p className="text-xs text-muted/80">Large playlists are fetched 100 tracks at a time to respect Spotify rate limits.</p>
              </div>
            ) : !result ? (
              <EmptyState
                icon={Wand2}
                title="Your smart playlist will appear here"
                description="Pick your sources, adjust the rules and press Build. Every step runs on real Spotify and workspace data."
                className="border-0 py-14"
              />
            ) : (
              <div className="space-y-4">
                {result.failures.length > 0 ? (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-200">
                    <p className="font-semibold">Some sources could not be loaded:</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {result.failures.map((failure) => <li key={failure}>{failure}</li>)}
                    </ul>
                  </div>
                ) : null}
                {result.truncated ? (
                  <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                    The safety cap was reached while fetching source tracks. Increase the cap or use fewer playlists to include everything.
                  </p>
                ) : null}
                <div className="grid grid-cols-3 gap-3 rounded-xl border border-border bg-background/40 p-3 text-center">
                  <div>
                    <p className="tabular font-display text-xl font-bold text-foreground">{result.candidateCount}</p>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-muted">Candidates</p>
                  </div>
                  <div>
                    <p className="tabular font-display text-xl font-bold text-foreground">{result.tracks.length}</p>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-muted">After rules</p>
                  </div>
                  <div>
                    <p className="tabular font-display text-xl font-bold text-foreground">{formatTotalDuration(resultDuration)}</p>
                    <p className="text-[10px] font-medium uppercase tracking-wider text-muted">Duration</p>
                  </div>
                </div>

                {result.tracks.length === 0 ? (
                  <EmptyState
                    icon={Sparkles}
                    title="No tracks matched all of your rules"
                    description="Nothing in the candidate pool passed every filter. Try removing a filter, widening a year range or adding another source."
                    className="border-0 py-8"
                  />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button size="sm" onClick={() => setNewDialogOpen(true)} disabled={!spotifyConnected}>
                        <Plus className="h-3.5 w-3.5" /> Save as new playlist
                      </Button>
                      <AddToPlaylistMenu tracks={resultTracks} variant="button" label="Add to existing" className="h-8" />
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => exportTracksListCsv(`mixsongs-smart-playlist-${new Date().toISOString().slice(0, 10)}.csv`, resultTracks)}
                      >
                        <FileText className="h-3.5 w-3.5" /> Export CSV
                      </Button>
                    </div>
                    {!spotifyConnected ? <p className="text-xs text-muted">Connect Spotify to save these tracks to a playlist. You can still export them as CSV.</p> : null}
                    {ownedPlaylists.length === 0 && spotifyConnected ? (
                      <p className="text-[11px] text-muted">“Add to existing” lists owned playlists synced to your workspace. Sync one from My Playlists first, or create a new playlist above.</p>
                    ) : null}
                    <ResultTracks tracks={resultTracks} sourceMap={result.sources} />
                  </>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <TrackSearchDialog
        open={manualOpen}
        onOpenChange={setManualOpen}
        title="Add manual picks"
        description="Search Spotify and choose tracks to include as a source in the candidate pool."
        actionLabel="Add to pool"
        onSelect={(tracks) => {
          setRules((current) => {
            const existing = new Set(current.manualTracks.map((track) => track.id));
            const additions = tracks.filter((track) => track.id && !existing.has(track.id));
            return { ...current, manualTracks: [...current.manualTracks, ...additions].slice(0, 100) };
          });
          setManualOpen(false);
        }}
      />

      <NewPlaylistDialog
        open={newDialogOpen}
        onOpenChange={setNewDialogOpen}
        defaultName={`Smart Mix — ${new Date().toLocaleDateString()}`}
        defaultPublic={preferences.defaultPublic}
        count={resultTracks.length}
        busy={creating}
        onCreate={createNewPlaylist}
      />
    </div>
  );
}

// ── Merge tab ──────────────────────────────────────────────────────────────

function MergeTab({
  allPlaylists,
  playlistsLoading,
  spotifyConnected,
}: {
  allPlaylists: PoolPlaylistRef[];
  playlistsLoading: boolean;
  spotifyConnected: boolean;
}) {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const preferences = useAuthStore((state) => state.preferences);
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [selected, setSelected] = useState<string[]>([]);
  const [strategy, setStrategy] = useState<'append' | 'interleave'>('append');
  const [dedupe, setDedupe] = useState(true);
  const [merging, setMerging] = useState(false);
  const [result, setResult] = useState<MergeResult | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const toggle = (id: string) => setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));

  const merge = async () => {
    if (selected.length < 2) {
      toastError('Pick at least two playlists', 'Merging combines tracks from two or more playlists.');
      return;
    }
    setMerging(true);
    setResult(null);
    const failures: string[] = [];
    let truncated = false;
    try {
      const lists: Array<{ ref: PoolPlaylistRef; tracks: Track[] }> = [];
      for (const id of selected) {
        const ref = allPlaylists.find((playlist) => playlist.id === id);
        if (!ref) continue;
        try {
          const page = await fetchAllPlaylistItems(id, 300);
          if (page.truncated) truncated = true;
          lists.push({ ref, tracks: page.items.filter((item) => item.track && !item.track.isUnavailable).map((item) => item.track) });
        } catch (error) {
          failures.push(`Playlist “${ref.name}”: ${getErrorMessage(error)}`);
        }
      }
      const merged: Track[] = [];
      if (strategy === 'append') {
        for (const list of lists) merged.push(...list.tracks);
      } else {
        const max = Math.max(0, ...lists.map((list) => list.tracks.length));
        for (let index = 0; index < max; index += 1) {
          for (const list of lists) {
            if (index < list.tracks.length) merged.push(list.tracks[index]);
          }
        }
      }
      const seenUri = new Set<string>();
      const seenSimilar = new Set<string>();
      const tracks = merged.filter((track) => {
        const key = trackDedupeKey(track);
        if (dedupe && seenUri.has(key)) return false;
        seenUri.add(key);
        if (dedupe) {
          const sim = `${track.name.toLowerCase().trim()}|${(track.artists[0]?.name ?? '').toLowerCase().trim()}`;
          if (seenSimilar.has(sim)) return false;
          seenSimilar.add(sim);
        }
        return true;
      });
      setResult({ tracks, truncated, failures });
      if (tracks.length === 0) toastError('Nothing to merge', 'The selected playlists did not return any tracks, or all tracks were duplicates.');
    } finally {
      setMerging(false);
    }
  };

  const tracks = result?.tracks ?? [];
  const duration = useMemo(() => tracks.reduce((total, track) => total + track.durationMs, 0), [tracks]);

  const createMerged = async (input: { name: string; description: string; public: boolean }) => {
    if (!uid || tracks.length === 0) return;
    setCreating(true);
    try {
      const details = await createSpotifyPlaylist(uid, { ...input, collaborative: false }, { tracks, source: 'merge' });
      await logActivity(uid, {
        action: 'smart.merged',
        category: 'smart',
        title: `Merged ${selected.length} playlists into "${details.name}"`,
        description: `${tracks.length} tracks combined using ${strategy === 'append' ? 'append' : 'interleave'} order${dedupe ? ' with duplicates removed' : ''}.`,
        playlistId: details.id,
        playlistName: details.name,
        entityId: details.id,
        entityType: 'playlist',
        metadata: { count: tracks.length, sourcePlaylists: selected.length, tracks: toActivityTrackRefs(tracks) },
      });
      success('Merged playlist created', `"${details.name}" has ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}.`);
      setDialogOpen(false);
      navigate(`/playlists/${details.id}`);
    } catch (error) {
      toastError('Could not create the merged playlist', getErrorMessage(error));
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Merge playlists</CardTitle>
            <CardDescription>Combine two or more playlists into a single new playlist. Source playlists are not modified.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-foreground">Source playlists</p>
              {selected.length > 0 ? <Badge tone="green">{selected.length} selected</Badge> : null}
            </div>
            <PlaylistPicker
              playlists={allPlaylists}
              selected={selected}
              onToggle={toggle}
              loading={playlistsLoading}
              emptyHint="No playlists available yet. Sync playlists from My Playlists first."
            />
            <p className="mt-2 text-[11px] text-muted">Up to 300 tracks are loaded per playlist (100 per request).</p>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-semibold text-foreground">Merge order</p>
            <Segmented
              value={strategy}
              onChange={setStrategy}
              options={[
                { value: 'append', label: 'Append in order' },
                { value: 'interleave', label: 'Interleave (round-robin)' },
              ]}
            />
          </div>

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-background/40 p-3">
            <span>
              <span className="block text-sm font-medium text-foreground">Remove duplicates</span>
              <span className="mt-0.5 block text-xs text-muted">Keeps the first occurrence by Spotify track URI and by title + primary artist.</span>
            </span>
            <Switch checked={dedupe} onCheckedChange={setDedupe} aria-label="Remove duplicates while merging" />
          </label>

          <Button className="w-full" onClick={() => void merge()} loading={merging} disabled={selected.length < 2}>
            {!merging ? <ArrowDownUp className="h-4 w-4" /> : null} Merge {selected.length >= 2 ? `${selected.length} playlists` : 'playlists'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Merged preview</CardTitle>
            <CardDescription>The new playlist is only created when you save.</CardDescription>
          </div>
          {result ? <Badge tone={tracks.length > 0 ? 'green' : 'neutral'}>{tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}</Badge> : null}
        </CardHeader>
        <CardContent>
          {merging ? (
            <div className="flex flex-col items-center justify-center gap-3 py-20 text-center">
              <Loader2 className="h-7 w-7 animate-spin text-primary" aria-hidden />
              <p className="text-sm text-muted">Loading tracks from {selected.length} playlists…</p>
            </div>
          ) : !result ? (
            <EmptyState icon={Layers} title="Choose playlists to merge" description="Select at least two playlists on the left, pick an order and press Merge." className="border-0 py-14" />
          ) : (
            <div className="space-y-4">
              {result.failures.length > 0 ? (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-200">
                  {result.failures.map((failure) => <p key={failure}>{failure}</p>)}
                </div>
              ) : null}
              {result.truncated ? (
                <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-200">
                  At least one playlist has more than 300 tracks. Only the first 300 tracks of each playlist were merged.
                </p>
              ) : null}
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-background/40 p-3 text-center">
                <div>
                  <p className="tabular font-display text-xl font-bold text-foreground">{tracks.length}</p>
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted">Tracks</p>
                </div>
                <div>
                  <p className="tabular font-display text-xl font-bold text-foreground">{formatTotalDuration(duration)}</p>
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted">Duration</p>
                </div>
              </div>
              {tracks.length > 0 ? (
                <>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => setDialogOpen(true)} disabled={!spotifyConnected}><Plus className="h-3.5 w-3.5" /> Save as new playlist</Button>
                    <AddToPlaylistMenu tracks={tracks} variant="button" label="Add to existing" className="h-8" />
                    <Button variant="outline" size="sm" onClick={() => exportTracksListCsv(`mixsongs-merged-${new Date().toISOString().slice(0, 10)}.csv`, tracks)}>
                      <FileText className="h-3.5 w-3.5" /> Export CSV
                    </Button>
                  </div>
                  {!spotifyConnected ? <p className="text-xs text-muted">Connect Spotify to save the merged playlist. CSV export still works.</p> : null}
                  <ResultTracks tracks={tracks} />
                </>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>

      <NewPlaylistDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        defaultName={`Merged Mix — ${new Date().toLocaleDateString()}`}
        defaultPublic={preferences.defaultPublic}
        count={tracks.length}
        busy={creating}
        onCreate={createMerged}
      />
    </div>
  );
}

// ── Split tab ──────────────────────────────────────────────────────────────

function SplitTab({ allPlaylists, playlistsLoading, spotifyConnected }: { allPlaylists: PoolPlaylistRef[]; playlistsLoading: boolean; spotifyConnected: boolean }) {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const { success, error: toastError } = useToast();
  const navigate = useNavigate();

  const [sourceId, setSourceId] = useState('');
  const [mode, setMode] = useState<'size' | 'parts'>('size');
  const [sizeValue, setSizeValue] = useState('25');
  const [partsValue, setPartsValue] = useState('4');
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState<{ tracks: Track[]; total: number; truncated: boolean } | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [splitting, setSplitting] = useState(false);

  useEffect(() => {
    setLoaded(null);
    setLoadError(null);
  }, [sourceId]);

  const source = allPlaylists.find((playlist) => playlist.id === sourceId);
  const trackCount = loaded?.tracks.length ?? 0;

  const chunks = useMemo<SplitChunk[]>(() => {
    if (!loaded || !source || loaded.tracks.length === 0) return [];
    const baseName = source.name;
    const suffix = (index: number) => ` — Part ${index + 1}`;
    let size: number;
    if (mode === 'size') {
      const parsed = Number(sizeValue);
      size = Number.isFinite(parsed) ? Math.max(1, Math.min(100, Math.floor(parsed))) : 25;
    } else {
      const parsed = Number(partsValue);
      const parts = Number.isFinite(parsed) ? Math.max(1, Math.min(50, Math.floor(parsed))) : 4;
      size = Math.max(1, Math.ceil(loaded.tracks.length / parts));
    }
    size = Math.max(1, Math.min(100, size));
    const result: SplitChunk[] = [];
    for (let index = 0; index < loaded.tracks.length; index += size) {
      const part = suffix(result.length);
      const maxBase = 100 - part.length;
      result.push({
        name: `${baseName.slice(0, maxBase).trim()}${part}`,
        tracks: loaded.tracks.slice(index, index + size),
      });
    }
    return result;
  }, [loaded, source, mode, sizeValue, partsValue]);

  const load = async () => {
    if (!sourceId) return;
    setLoading(true);
    setLoadError(null);
    setLoaded(null);
    try {
      const page = await fetchAllPlaylistItems(sourceId, 500);
      const tracks = page.items.filter((item) => item.track && !item.track.isUnavailable && !item.track.isLocal && item.track.uri).map((item) => item.track);
      setLoaded({ tracks, total: page.total, truncated: page.truncated });
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  };

  const createAll = async () => {
    if (!uid || !source || chunks.length === 0) return;
    setSplitting(true);
    let created = 0;
    try {
      for (const chunk of chunks) {
        await createSpotifyPlaylist(
          uid,
          {
            name: chunk.name,
            description: `Part ${created + 1} of ${chunks.length}, split from "${source.name}" with MixSongs.`,
            public: false,
            collaborative: false,
          },
          { tracks: chunk.tracks, source: 'split' },
        );
        created += 1;
      }
      await logActivity(uid, {
        action: 'smart.split',
        category: 'smart',
        title: `Split "${source.name}" into ${created} playlists`,
        description: `${loaded?.tracks.length ?? 0} tracks distributed across ${created} new private playlists.`,
        entityType: 'playlist',
        metadata: { parts: created, tracks: (loaded?.tracks.length ?? 0) },
      });
      success('Playlists created', `${created} new private ${created === 1 ? 'playlist was' : 'playlists were'} created in your Spotify account.`);
      navigate('/playlists');
    } catch (error) {
      toastError(created > 0 ? `Stopped after creating ${created} of ${chunks.length} playlists` : 'Could not split the playlist', getErrorMessage(error));
    } finally {
      setSplitting(false);
    }
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[0.85fr_1.15fr]">
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Split a playlist</CardTitle>
            <CardDescription>Distribute a playlist's tracks across several new private playlists. The source playlist is not modified.</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div>
            <label htmlFor="split-source" className="mb-1.5 block text-sm font-semibold text-foreground">Source playlist</label>
            {playlistsLoading ? (
              <Skeleton className="h-10 w-full" />
            ) : (
              <Select id="split-source" value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
                <option value="">Choose a playlist…</option>
                {allPlaylists.map((playlist) => (
                  <option key={playlist.id} value={playlist.id}>{playlist.name}</option>
                ))}
              </Select>
            )}
            <p className="mt-1.5 text-[11px] text-muted">Up to 500 tracks are loaded (100 per request). Local files are skipped.</p>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-semibold text-foreground">How should it be split?</p>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'size', label: 'By tracks per playlist' },
                { value: 'parts', label: 'Into a number of parts' },
              ]}
            />
            <div className="mt-3 flex items-center gap-3">
              {mode === 'size' ? (
                <>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={sizeValue}
                    onChange={(event) => setSizeValue(event.target.value)}
                    className="input-base tabular w-28"
                    aria-label="Tracks per playlist"
                  />
                  <span className="text-sm text-muted">tracks per playlist (max 100 — Spotify's limit per add request)</span>
                </>
              ) : (
                <>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={partsValue}
                    onChange={(event) => setPartsValue(event.target.value)}
                    className="input-base tabular w-28"
                    aria-label="Number of parts"
                  />
                  <span className="text-sm text-muted">playlists (track counts are balanced)</span>
                </>
              )}
            </div>
          </div>

          <Button className="w-full" variant="outline" onClick={() => void load()} loading={loading} disabled={!sourceId}>
            {!loading ? <Scissors className="h-4 w-4" /> : null} {loaded ? 'Reload tracks' : 'Load tracks & preview'}
          </Button>
          {loadError ? <InlineError error={loadError} /> : null}
          {loaded ? (
            <p className="text-xs text-muted">
              Loaded {loaded.tracks.length} of {loaded.total} tracks{loaded.truncated ? ' — the playlist is larger than 500 tracks, so only the first 500 are used.' : '.'}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Split preview</CardTitle>
            <CardDescription>{chunks.length > 0 ? `${chunks.length} new playlists will be created.` : 'Load a playlist to preview the parts.'}</CardDescription>
          </div>
          {chunks.length > 0 ? <Badge tone="green">{chunks.length} parts</Badge> : null}
        </CardHeader>
        <CardContent>
          {!loaded ? (
            <EmptyState icon={Scissors} title="Nothing to preview yet" description="Choose a playlist and load its tracks to see how it will be split." className="border-0 py-14" />
          ) : chunks.length === 0 ? (
            <EmptyState icon={Scissors} title="This playlist has no splittable tracks" description="It is empty, contains only local files, or the tracks are unavailable." className="border-0 py-14" />
          ) : (
            <div className="space-y-4">
              <div className="max-h-[430px] space-y-3 overflow-y-auto pr-1">
                {chunks.map((chunk, index) => (
                  <div key={chunk.name} className="rounded-xl border border-border bg-background/40 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-sm font-semibold text-foreground">{chunk.name}</p>
                      <Badge tone="neutral">{chunk.tracks.length} {chunk.tracks.length === 1 ? 'track' : 'tracks'}</Badge>
                    </div>
                    <p className="mt-1.5 truncate text-xs text-muted">
                      {chunk.tracks.slice(0, 3).map((track) => track.name).join(' · ')}
                      {chunk.tracks.length > 3 ? ` · +${chunk.tracks.length - 3} more` : ''}
                    </p>
                    <p className="mt-1 text-[11px] text-muted/80">Part {index + 1} · {formatTotalDuration(chunk.tracks.reduce((total, track) => total + track.durationMs, 0))}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-xl border border-border bg-elevated/40 p-3 text-xs leading-relaxed text-muted">
                Each part is created as a private playlist in your Spotify account. Creating {chunks.length} {chunks.length === 1 ? 'playlist' : 'playlists'} takes a few seconds and
                adds them to your MixSongs workspace. If one request fails, parts created before the failure remain and the error tells you where it stopped.
              </div>
              <Button onClick={() => void createAll()} loading={splitting} disabled={!spotifyConnected}>
                {!splitting ? <Scissors className="h-4 w-4" /> : null} Create {chunks.length} {chunks.length === 1 ? 'playlist' : 'playlists'}
              </Button>
              {!spotifyConnected ? <p className="text-xs text-muted">Connect Spotify to create the split playlists.</p> : null}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ── Templates tab ──────────────────────────────────────────────────────────

function describeRules(rules: SmartRules): string[] {
  const parts: string[] = [];
  if (rules.sourcePlaylistIds.length) parts.push(`${rules.sourcePlaylistIds.length} playlist${rules.sourcePlaylistIds.length === 1 ? '' : 's'}`);
  if (rules.sourceArtistIds.length) parts.push(`${rules.sourceArtistIds.length} artist${rules.sourceArtistIds.length === 1 ? '' : 's'}`);
  if (rules.includeWorkspaceTracks) parts.push('track library');
  if (rules.manualTracks.length) parts.push(`${rules.manualTracks.length} manual pick${rules.manualTracks.length === 1 ? '' : 's'}`);
  if (rules.genres.length) parts.push(`genres: ${rules.genres.join(', ')}`);
  if (rules.yearFrom !== null || rules.yearTo !== null) parts.push(`years ${rules.yearFrom ?? '…'}–${rules.yearTo ?? '…'}`);
  if (rules.minPopularity !== null || rules.maxPopularity !== null) parts.push(`popularity ${rules.minPopularity ?? 0}–${rules.maxPopularity ?? 100}`);
  if (rules.excludeExplicit) parts.push('no explicit');
  if (rules.addedMonth) parts.push(`added ${rules.addedMonth}`);
  if (rules.limit) parts.push(`limit ${rules.limit}`);
  parts.push(`${SORT_OPTIONS.find((option) => option.value === rules.sortBy)?.label ?? rules.sortBy} ${rules.sortDir}`);
  return parts;
}

function SaveTemplateDialog({
  open,
  onOpenChange,
  currentRules,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentRules: SmartRules;
}) {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const { success, error: toastError } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setDescription('');
      setError(null);
    }
  }, [open]);

  const create = async () => {
    if (!uid) return;
    if (!name.trim()) {
      setError('Give the template a name.');
      return;
    }
    setCreating(true);
    setError(null);
    try {
      await createSmartTemplate(uid, name.trim(), description.trim(), currentRules);
      await logActivity(uid, {
        action: 'smart.template_saved',
        category: 'smart',
        title: `Saved smart template "${name.trim()}"`,
        entityType: 'template',
        metadata: {},
      });
      success('Template saved', 'Find it in the Templates tab on this page.');
      onOpenChange(false);
      setName('');
      setDescription('');
    } catch (err) {
      const message = getErrorMessage(err);
      setError(message);
      toastError('Could not save the template', message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!creating ? onOpenChange(next) : undefined)}>
      <DialogContent title="Save template" description="Saves the rules currently configured in the Build tab. Playlists and artist IDs are stored as references.">
        {error ? <div className="mb-3"><InlineError error={new Error(error)} /></div> : null}
        <div className="space-y-4">
          <div>
            <label htmlFor="template-name" className="mb-1.5 block text-sm font-medium text-foreground">Name</label>
            <input id="template-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} className="input-base" placeholder="e.g. Weekly house refresh" autoFocus />
          </div>
          <div>
            <label htmlFor="template-desc" className="mb-1.5 block text-sm font-medium text-foreground">Description <span className="font-normal text-muted">(optional)</span></label>
            <Textarea id="template-desc" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={500} rows={2} placeholder="What is this rule set for?" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={creating}>Cancel</Button>
          <Button onClick={() => void create()} loading={creating}><Save className="h-4 w-4" /> Save template</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TemplatesTab({
  currentRules,
  onLoad,
  onRulesChange,
  onOpenCreate,
}: {
  currentRules: SmartRules;
  onLoad: (template: SmartTemplate) => void;
  onRulesChange: (template: SmartTemplate, name: string, description: string) => Promise<void>;
  onOpenCreate: () => void;
}) {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const templates = useWorkspaceStore((state) => state.templates);
  const { success, error: toastError } = useToast();
  const [deleteTarget, setDeleteTarget] = useState<SmartTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);

  const overwrite = async (template: SmartTemplate) => {
    setSavingId(template.id);
    try {
      await onRulesChange(template, template.name, template.description);
      success('Template updated', `"${template.name}" now uses the rules from the Build tab.`);
    } catch (err) {
      toastError('Could not update template', getErrorMessage(err));
    } finally {
      setSavingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!uid || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteSmartTemplate(uid, deleteTarget.id);
      success('Template deleted', `"${deleteTarget.name}" was removed.`);
    } catch (err) {
      toastError('Could not delete template', getErrorMessage(err));
    } finally {
      setDeleteTarget(null);
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-display text-base font-semibold text-foreground">Reusable rule sets</p>
          <p className="mt-1 text-sm text-muted">Templates store the rules you configure in the Build tab — sources, filters and sorting. Load one to continue building.</p>
        </div>
        <Button onClick={onOpenCreate}><Plus className="h-4 w-4" /> Save current rules as template</Button>
      </div>

      {!templates.loaded ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1].map((index) => <Skeleton key={index} className="h-40 w-full rounded-2xl" />)}
        </div>
      ) : templates.error ? (
        <InlineError error={new Error(templates.error)} />
      ) : templates.data.length === 0 ? (
        <EmptyState
          icon={Save}
          title="No templates saved yet"
          description="Configure a smart build you like, then save its rules as a template to reuse them later."
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {templates.data.map((template) => (
            <Card key={template.id} className="flex flex-col p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-base font-semibold text-foreground">{template.name}</h3>
                  {template.description ? <p className="mt-1 text-sm text-muted">{template.description}</p> : null}
                </div>
                <Badge tone="purple">Template</Badge>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {describeRules(template.rules).map((part) => (
                  <span key={part} className="rounded-full border border-border bg-background/40 px-2 py-0.5 text-[11px] text-muted">{part}</span>
                ))}
              </div>
              <p className="mt-3 text-[11px] text-muted">
                Updated {template.updatedAt ? template.updatedAt.toLocaleDateString() : '—'}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
                <Button size="sm" onClick={() => onLoad(template)}><Wand2 className="h-3.5 w-3.5" /> Load into builder</Button>
                <Button variant="outline" size="sm" loading={savingId === template.id} onClick={() => void overwrite(template)}>
                  {savingId !== template.id ? <Save className="h-3.5 w-3.5" /> : null} Overwrite with current rules
                </Button>
                <Button variant="ghost" size="sm" className="ml-auto text-destructive hover:text-destructive" onClick={() => setDeleteTarget(template)}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => (!open ? setDeleteTarget(null) : undefined)}
        title={`Delete template "${deleteTarget?.name ?? ''}"?`}
        description="The saved rule set is removed from your workspace. Playlists, artists and tracks are not affected."
        confirmLabel="Delete template"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export function SmartPlaylistPage() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const workspacePlaylists = useWorkspaceStore((state) => state.playlists.data);
  const workspaceLoaded = useWorkspaceStore((state) => state.playlists.loaded);
  const { success } = useToast();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState<TabKey>('build');
  const [templateDialogOpen, setTemplateDialogOpen] = useState(false);
  const [rules, setRules] = useState<SmartRules>(() => {
    const artistParam = searchParams.get('artist');
    return {
      ...DEFAULT_SMART_RULES,
      sourcePlaylistIds: [],
      sourceArtistIds: artistParam ? [artistParam] : [],
      manualTracks: [],
      genres: [],
    };
  });

  // Spotify playlists are loaded for sources not yet synced to the workspace.
  const spotifyQuery = useQuery({
    queryKey: ['spotify', 'myPlaylists', 'smart', uid],
    queryFn: () => fetchMyPlaylists(50, 0),
    enabled: Boolean(uid) && connected,
    staleTime: 60_000,
  });

  const allPlaylists = useMemo<PoolPlaylistRef[]>(() => {
    const map = new Map<string, string>();
    for (const playlist of workspacePlaylists) map.set(playlist.spotifyPlaylistId, playlist.name);
    for (const playlist of spotifyQuery.data?.items ?? []) if (!map.has(playlist.id)) map.set(playlist.id, playlist.name);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [workspacePlaylists, spotifyQuery.data]);

  const playlistsLoading = !workspaceLoaded || (connected && spotifyQuery.isLoading && workspacePlaylists.length === 0);

  const loadTemplate = (template: SmartTemplate) => {
    setRules({ ...DEFAULT_SMART_RULES, ...template.rules });
    setTab('build');
    success('Template loaded', `"${template.name}" is now in the Build tab. Adjust sources if needed and press Build.`);
  };

  const overwriteTemplate = useCallback(
    async (template: SmartTemplate, name: string, description: string) => {
      if (!uid) return;
      await updateSmartTemplate(uid, template.id, name, description, rules);
      await logActivity(uid, {
        action: 'smart.template_updated',
        category: 'smart',
        title: `Updated smart template "${name}"`,
        entityType: 'template',
        metadata: {},
      });
    },
    [uid, rules],
  );

  return (
    <div>
      <PageHeader
        eyebrow="Create & Move"
        title="Smart playlist builder"
        description="Merge playlists, split them into parts, or build a new playlist from your own rules. Everything runs on real Spotify tracks and your workspace data."
      />

      <div className="mb-5 overflow-x-auto pb-1">
        <Segmented<TabKey>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'build', label: <span className="inline-flex items-center gap-1.5"><Sparkles className="h-3.5 w-3.5" /> Build</span> },
            { value: 'merge', label: <span className="inline-flex items-center gap-1.5"><Layers className="h-3.5 w-3.5" /> Merge</span> },
            { value: 'split', label: <span className="inline-flex items-center gap-1.5"><Scissors className="h-3.5 w-3.5" /> Split</span> },
            { value: 'templates', label: <span className="inline-flex items-center gap-1.5"><Save className="h-3.5 w-3.5" /> Templates</span> },
          ]}
        />
      </div>

      {tab === 'build' ? (
        <BuildTab rules={rules} setRules={setRules} allPlaylists={allPlaylists} playlistsLoading={playlistsLoading} spotifyConnected={connected} onSaveTemplate={() => setTemplateDialogOpen(true)} />
      ) : tab === 'merge' ? (
        <MergeTab allPlaylists={allPlaylists} playlistsLoading={playlistsLoading} spotifyConnected={connected} />
      ) : tab === 'split' ? (
        <SplitTab allPlaylists={allPlaylists} playlistsLoading={playlistsLoading} spotifyConnected={connected} />
      ) : (
        <TemplatesTab currentRules={rules} onLoad={loadTemplate} onRulesChange={overwriteTemplate} onOpenCreate={() => setTemplateDialogOpen(true)} />
      )}

      <SaveTemplateDialog open={templateDialogOpen} onOpenChange={setTemplateDialogOpen} currentRules={rules} />
    </div>
  );
}
