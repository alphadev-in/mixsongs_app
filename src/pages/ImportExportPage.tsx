import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownUp,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  FileJson,
  FileSpreadsheet,
  FileText,
  FileUp,
  Link2,
  ListPlus,
  Loader2,
  Music2,
  RefreshCw,
  Sparkles,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Cover,
  EmptyState,
  ErrorState,
  InlineError,
  Input,
  PageHeader,
  Select,
  Skeleton,
  StatCard,
} from '@/components/ui/primitives';
import { ConnectSpotifyButton } from '@/components/common/ConnectSpotifyButton';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { fetchMyPlaylists, fetchPlaylistDetails, searchTracks, syncPlaylistToWorkspace, addTracksToSpotifyPlaylist } from '@/services/spotifyOps';
import {
  buildWorkspaceExport,
  exportActivityCsv,
  exportArtistsCsv,
  exportCampaignsCsv,
  exportPlaylistsCsv,
  exportTracksCsv,
  exportTracksListCsv,
  downloadWorkspaceJson,
} from '@/services/exports';
import { logActivity, toActivityTrackRefs } from '@/services/activity';
import { getErrorMessage } from '@/lib/errors';
import { MAX_IMPORT_ROWS, parseSpotifyPlaylistRef, parseTrackList, type ImportedTrackRow } from '@/lib/importers';
import { normalizeText } from '@/lib/utils';
import type { Track } from '@/types/spotify';
import type { PlaylistDetails } from '@/types/spotify';

// ── Playlist import card ───────────────────────────────────────────────────

function ImportPlaylistCard() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const connectionLoaded = useAuthStore((state) => state.connectionLoaded);
  const { success, error: toastError } = useToast();

  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState<PlaylistDetails | null>(null);

  const importPlaylist = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!uid) return;
    setError(null);
    setDetails(null);
    const playlistId = parseSpotifyPlaylistRef(value);
    if (!playlistId) {
      setError('That does not look like a Spotify playlist link, URI or ID. Example: https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M');
      return;
    }
    setLoading(true);
    try {
      const result = await syncPlaylistToWorkspace(uid, playlistId, { source: 'import' });
      setDetails(result);
      await logActivity(uid, {
        action: 'import.playlist',
        category: 'import_export',
        title: `Imported playlist "${result.name}" into the workspace`,
        description: `${result.trackCount} tracks · ${result.isOwned ? 'owned by you' : `owned by ${result.ownerName}`}`,
        playlistId: result.id,
        playlistName: result.name,
        entityId: result.id,
        entityType: 'playlist',
        metadata: { trackCount: result.trackCount, source: 'playlist_link' },
      });
      success('Playlist added to workspace', `"${result.name}" is now available in My Playlists, the Smart Builder and campaigns.`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2"><Link2 className="h-4 w-4 text-primary" /> Import a playlist</CardTitle>
          <CardDescription>
            Paste any Spotify playlist link, URI or ID. MixSongs reads its metadata from Spotify and adds it to your workspace — the playlist itself is not modified.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {connectionLoaded && !connected ? (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">Connect Spotify to import playlists. You can keep exporting your workspace data without a connection.</p>
            <ConnectSpotifyButton returnTo="/import-export" size="sm" />
          </div>
        ) : null}
        <form onSubmit={importPlaylist} className="flex flex-col gap-2 sm:flex-row" noValidate>
          <Input
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="https://open.spotify.com/playlist/… or spotify:playlist:…"
            aria-label="Spotify playlist link, URI or ID"
            disabled={!connected || loading}
            className="font-mono text-[13px]"
          />
          <Button type="submit" loading={loading} disabled={!connected || !value.trim()} className="sm:w-auto">
            {!loading ? <Upload className="h-4 w-4" /> : null} Import playlist
          </Button>
        </form>
        {error ? <InlineError error={new Error(error)} /> : null}
        {details ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4 sm:flex-row sm:items-center">
            <Cover src={details.coverImage} name={details.name} className="h-16 w-16" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Imported</Badge>
                <Badge tone="neutral">{details.trackCount} {details.trackCount === 1 ? 'track' : 'tracks'}</Badge>
                <Badge tone="neutral">{details.isOwned ? 'Owned by you' : `By ${details.ownerName}`}</Badge>
              </div>
              <p className="mt-1.5 truncate font-display text-base font-semibold text-foreground">{details.name}</p>
              {details.description ? <p className="mt-0.5 line-clamp-2 text-xs text-muted">{details.description}</p> : null}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Link to={`/playlists/${details.id}`}><Button size="sm" variant="outline">Open playlist <ArrowRight className="h-3.5 w-3.5" /></Button></Link>
              <Link to={`/playlists/${details.id}/edit`}><Button size="sm" variant="outline">Edit details</Button></Link>
              <Link to="/playlists"><Button size="sm" variant="ghost">My playlists</Button></Link>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ── Track list import card ─────────────────────────────────────────────────

type RowStatus = 'pending' | 'resolving' | 'resolved' | 'unresolved' | 'error';

interface ResolvedRow {
  row: ImportedTrackRow;
  status: RowStatus;
  track?: Track;
  message?: string;
}

function pickBestMatch(row: ImportedTrackRow, candidates: Track[]): Track | null {
  const wantedTitle = normalizeText(row.title);
  const wantedArtist = normalizeText(row.artist);
  let best: Track | null = null;
  let bestScore = -1;
  for (const track of candidates) {
    if (!track.id || !track.uri || track.isLocal || track.isUnavailable) continue;
    const title = normalizeText(track.name);
    const artists = normalizeText(track.artistNames);
    let score = 0;
    if (title === wantedTitle) score += 6;
    else if (title.includes(wantedTitle) || wantedTitle.includes(title)) score += 3;
    else if (wantedTitle.split(' ').filter((word) => word && title.includes(word)).length >= Math.max(1, Math.ceil(wantedTitle.split(' ').length / 2))) score += 1;

    if (artists === wantedArtist) score += 6;
    else if (artists.includes(wantedArtist) || wantedArtist.split(' ').some((word) => word.length > 1 && artists.includes(word))) score += 3;
    else if (wantedArtist.split(' ').filter((word) => word.length > 1 && artists.includes(word)).length > 0) score += 2;

    if (row.album) {
      const album = normalizeText(track.album.name);
      const wantedAlbum = normalizeText(row.album);
      if (album && wantedAlbum && (album === wantedAlbum || album.includes(wantedAlbum) || wantedAlbum.includes(album))) score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = track;
    }
  }
  // Require a plausible match: exact title, or both a partial title and artist hit.
  return best && bestScore >= 5 ? best : null;
}

function ImportTrackListCard() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const connectionLoaded = useAuthStore((state) => state.connectionLoaded);
  const workspacePlaylists = useWorkspaceStore((state) => state.playlists.data);
  const { success, error: toastError, info } = useToast();

  const [text, setText] = useState('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [parseNote, setParseNote] = useState<string | null>(null);
  const [rows, setRows] = useState<ResolvedRow[] | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolvedCount, setResolvedCount] = useState(0);
  const [targetId, setTargetId] = useState('');
  const [adding, setAdding] = useState(false);
  const [addedCount, setAddedCount] = useState<number | null>(null);
  const cancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const spotifyQuery = useQuery({
    queryKey: ['spotify', 'myPlaylists', 'import', uid],
    queryFn: () => fetchMyPlaylists(50, 0),
    enabled: Boolean(uid) && connected,
    staleTime: 60_000,
  });

  const ownedOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; inWorkspace: boolean }>();
    for (const playlist of workspacePlaylists) {
      if (playlist.isOwned) map.set(playlist.spotifyPlaylistId, { id: playlist.spotifyPlaylistId, name: playlist.name, inWorkspace: true });
    }
    for (const playlist of spotifyQuery.data?.items ?? []) {
      if (!playlist.isOwned || map.has(playlist.id)) continue;
      map.set(playlist.id, { id: playlist.id, name: playlist.name, inWorkspace: false });
    }
    return [...map.values()];
  }, [workspacePlaylists, spotifyQuery.data]);

  useEffect(() => {
    if (!targetId && ownedOptions.length > 0) setTargetId(ownedOptions[0].id);
  }, [ownedOptions, targetId]);

  useEffect(() => {
    return () => {
      cancelRef.current = true;
    };
  }, []);

  const parse = () => {
    setParseError(null);
    setParseNote(null);
    setRows(null);
    setAddedCount(null);
    setResolvedCount(0);
    try {
      const parsed = parseTrackList(text, MAX_IMPORT_ROWS);
      setRows(parsed.rows.map((row) => ({ row, status: 'pending' as RowStatus })));
      const notes: string[] = [];
      notes.push(`${parsed.totalRows} ${parsed.totalRows === 1 ? 'track' : 'tracks'} found (${parsed.format.toUpperCase()}).`);
      if (parsed.truncated) notes.push(`Only the first ${MAX_IMPORT_ROWS} rows are imported per batch.`);
      if (parsed.skipped > 0) notes.push(`${parsed.skipped} ${parsed.skipped === 1 ? 'row was' : 'rows were'} skipped because they had no title and artist.`);
      setParseNote(notes.join(' '));
    } catch (err) {
      setParseError(getErrorMessage(err));
      setRows(null);
    }
  };

  const resolveAll = async () => {
    if (!rows || rows.length === 0) return;
    cancelRef.current = false;
    setResolving(true);
    setAddedCount(null);
    let resolved = 0;
    const working: ResolvedRow[] = rows.map((entry) => ({ row: entry.row, status: 'pending' as RowStatus }));
    setRows([...working]);

    for (let index = 0; index < working.length; index += 1) {
      if (cancelRef.current) break;
      if (!connected) {
        working[index] = { ...working[index], status: 'error', message: 'Spotify is not connected.' };
        setRows([...working]);
        continue;
      }
      working[index] = { ...working[index], status: 'resolving' };
      setRows([...working]);
      const { row } = working[index];
      try {
        const query = `${row.title.replace(/"/g, '')} ${row.artist.replace(/"/g, '')}`.trim();
        const candidates = await searchTracks(query, 5);
        const match = pickBestMatch(row, candidates);
        if (match) {
          working[index] = { ...working[index], status: 'resolved', track: match };
          resolved += 1;
          setResolvedCount(resolved);
        } else {
          working[index] = { ...working[index], status: 'unresolved', message: candidates.length === 0 ? 'No Spotify match found.' : 'No close enough match — check the spelling.' };
        }
      } catch (err) {
        working[index] = { ...working[index], status: 'error', message: getErrorMessage(err) };
      }
      setRows([...working]);
      // Small pause to stay friendly to the Spotify rate limit.
      await new Promise((resolve) => window.setTimeout(resolve, 90));
    }
    setResolving(false);
  };

  const resolvedRows = (rows ?? []).filter((entry) => entry.status === 'resolved' && entry.track);
  const resolvedTracks = resolvedRows.map((entry) => entry.track as Track);

  const addToPlaylist = async () => {
    if (!uid || !targetId) return;
    const option = ownedOptions.find((item) => item.id === targetId);
    if (!option) {
      toastError('Choose a playlist', 'Only playlists you own can receive imported tracks.');
      return;
    }
    if (resolvedTracks.length === 0) return;
    setAdding(true);
    try {
      const count = await addTracksToSpotifyPlaylist(uid, { id: option.id, name: option.name }, resolvedTracks);
      await logActivity(uid, {
        action: 'import.tracks_added',
        category: 'import_export',
        title: `Imported ${count} ${count === 1 ? 'track' : 'tracks'} into "${option.name}"`,
        description: 'Unresolved rows were skipped.',
        playlistId: option.id,
        playlistName: option.name,
        entityId: option.id,
        entityType: 'playlist',
        metadata: { count, tracks: toActivityTrackRefs(resolvedTracks) },
      });
      success('Tracks added', `${count} ${count === 1 ? 'track was' : 'tracks were'} added to "${option.name}".`);
      setAddedCount(count);
    } catch (err) {
      toastError('Could not add tracks', getErrorMessage(err));
    } finally {
      setAdding(false);
    }
  };

  const onFile = async (file: File | null | undefined) => {
    if (!file) return;
    setParseError(null);
    if (file.size > 1024 * 1024) {
      setParseError('That file is larger than 1 MB. Import up to 50 tracks per batch instead.');
      return;
    }
    try {
      const content = await file.text();
      setText(content);
      setParseNote(`Loaded ${file.name}. Press “Preview track list” to parse it.`);
    } catch {
      setParseError('The file could not be read. Copy its contents and paste them instead.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const pendingCount = (rows ?? []).filter((entry) => entry.status === 'pending').length;
  const unresolvedCount = (rows ?? []).filter((entry) => entry.status === 'unresolved' || entry.status === 'error').length;
  const showTable = rows && rows.length > 0;

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2"><FileUp className="h-4 w-4 text-primary" /> Import a track list</CardTitle>
          <CardDescription>
            Paste or upload CSV, JSON or plain “Artist - Title” lines (up to {MAX_IMPORT_ROWS} tracks per batch). Each row is matched against Spotify search, then added to a playlist you own.
          </CardDescription>
        </div>
        {rows ? <Badge tone="neutral">{rows.length} {rows.length === 1 ? 'row' : 'rows'}</Badge> : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {connectionLoaded && !connected ? (
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted">Connect Spotify to resolve tracks and add them to a playlist.</p>
            <ConnectSpotifyButton returnTo="/import-export" size="sm" />
          </div>
        ) : null}

        <div>
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={7}
            spellCheck={false}
            placeholder={'Artist - Title\nDaft Punk - One More Time\nDisclosure - Latch\n\n…or paste CSV: title,artist,album\n…or a JSON array from a MixSongs export: [{"title":"…","artist":"…"}]\n{"tracks":[{"title":"…","artist":"…"}]}  ← MixSongs JSON exports are also accepted'}
            aria-label="Track list to import"
            className="input-base min-h-[168px] resize-y font-mono text-[12.5px] leading-relaxed"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={parse} disabled={!text.trim() || resolving}>
              <ListPlus className="h-3.5 w-3.5" /> Preview track list
            </Button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.json,.txt,text/csv,application/json,text/plain"
              className="sr-only"
              id="track-list-file"
              onChange={(event) => void onFile(event.target.files?.[0])}
            />
            <Button variant="ghost" size="sm" onClick={() => fileInputRef.current?.click()} disabled={resolving}>
              <FileText className="h-3.5 w-3.5" /> Upload .csv / .json / .txt
            </Button>
            {text ? <Button variant="ghost" size="sm" onClick={() => { setText(''); setRows(null); setParseNote(null); setParseError(null); setAddedCount(null); }} disabled={resolving}>Clear</Button> : null}
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            Accepted formats: <span className="font-medium text-foreground/80">Artist - Title</span> per line, CSV/TSV with title and artist columns (comma, semicolon or tab separated), a JSON array of objects with title/name and artist fields, or a MixSongs track export JSON (<code className="rounded bg-elevated px-1">tracks</code> array with title and artist).
          </p>
        </div>

        {parseError ? <InlineError error={new Error(parseError)} /> : null}
        {parseNote ? <p className="rounded-xl border border-border bg-background/40 px-3 py-2 text-xs text-muted" role="status">{parseNote}</p> : null}

        {showTable ? (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-background/40 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-muted">
                {resolving ? (
                  <span className="inline-flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> Resolving rows against Spotify… {resolvedCount}/{rows.length} matched</span>
                ) : (
                  <>
                    <span className="font-semibold text-foreground">{resolvedTracks.length}</span> matched ·{' '}
                    <span className="font-semibold text-foreground">{unresolvedCount}</span> unmatched ·{' '}
                    <span className="font-semibold text-foreground">{pendingCount}</span> not checked yet
                  </>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {resolving ? (
                  <Button variant="outline" size="sm" onClick={() => { cancelRef.current = true; }}>Stop</Button>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => void resolveAll()} disabled={!connected || rows.length === 0}>
                    <Sparkles className="h-3.5 w-3.5" /> {pendingCount === rows.length ? 'Match with Spotify' : 'Re-run matching'}
                  </Button>
                )}
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-border">
              <div className="hidden grid-cols-[28px_1fr_1fr_auto] gap-3 bg-elevated/40 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted sm:grid">
                <span>#</span>
                <span>Input row</span>
                <span>Spotify match</span>
                <span className="text-right">Status</span>
              </div>
              <div className="max-h-[420px] divide-y divide-border overflow-y-auto">
                {rows.map((entry, index) => (
                  <div key={`${entry.row.title}-${entry.row.artist}-${index}`} className="grid grid-cols-[28px_1fr_auto] items-center gap-3 px-3 py-2.5 text-sm sm:grid-cols-[28px_1fr_1fr_auto]">
                    <span className="tabular text-xs text-muted">{index + 1}</span>
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{entry.row.title}</p>
                      <p className="truncate text-xs text-muted">{entry.row.artist}{entry.row.album ? ` · ${entry.row.album}` : ''}</p>
                    </div>
                    <div className="hidden min-w-0 sm:block">
                      {entry.track ? (
                        <>
                          <p className="truncate font-medium text-foreground">{entry.track.name}</p>
                          <p className="truncate text-xs text-muted">{entry.track.artistNames}</p>
                        </>
                      ) : (
                        <p className="truncate text-xs text-muted">{entry.message ?? '—'}</p>
                      )}
                    </div>
                    <div className="flex justify-end">
                      {entry.status === 'resolved' ? (
                        <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Matched</Badge>
                      ) : entry.status === 'resolving' ? (
                        <Badge tone="neutral"><Loader2 className="h-3 w-3 animate-spin" /> Checking</Badge>
                      ) : entry.status === 'unresolved' ? (
                        <Badge tone="amber"><AlertTriangle className="h-3 w-3" /> No match</Badge>
                      ) : entry.status === 'error' ? (
                        <Badge tone="red"><XCircle className="h-3 w-3" /> Error</Badge>
                      ) : (
                        <Badge tone="neutral">Pending</Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {resolvedTracks.length > 0 ? (
              <div className="flex flex-col gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
                  <div className="min-w-0 flex-1">
                    <label htmlFor="import-target" className="mb-1.5 block text-sm font-medium text-foreground">Add matched tracks to</label>
                    {spotifyQuery.isLoading && ownedOptions.length === 0 ? (
                      <Skeleton className="h-10 w-full" />
                    ) : ownedOptions.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-border bg-background/40 p-3 text-xs text-muted">
                        You don't have any playlists you own in the workspace yet.{' '}
                        <Link to="/playlists/new" className="font-medium text-primary hover:underline">Create a playlist first</Link>, or sync one from My Playlists.
                      </p>
                    ) : (
                      <Select id="import-target" value={targetId} onChange={(event) => setTargetId(event.target.value)} disabled={adding}>
                        {ownedOptions.map((option) => (
                          <option key={option.id} value={option.id}>{option.name}{option.inWorkspace ? '' : ' (Spotify)'}</option>
                        ))}
                      </Select>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => void addToPlaylist()} loading={adding} disabled={!connected || !targetId || resolvedTracks.length === 0}>
                      {!adding ? <Download className="h-4 w-4" /> : null} Add {resolvedTracks.length} to playlist
                    </Button>
                    <Button variant="outline" onClick={() => exportTracksListCsv(`mixsongs-import-resolved-${new Date().toISOString().slice(0, 10)}.csv`, resolvedTracks)}>
                      <FileSpreadsheet className="h-4 w-4" /> Export matched CSV
                    </Button>
                  </div>
                </div>
                {addedCount !== null ? (
                  <p className="flex items-center gap-2 text-xs font-medium text-primary" role="status">
                    <CheckCircle2 className="h-4 w-4" /> Added {addedCount} {addedCount === 1 ? 'track' : 'tracks'} to the selected playlist.
                  </p>
                ) : null}
                <p className="text-[11px] leading-relaxed text-muted">
                  Adding uses Spotify's playlist items endpoint and appends tracks in the order shown. Rows without a match are skipped — correct the title or artist and re-run matching if needed. Exporting the matched CSV does not change Spotify.
                </p>
              </div>
            ) : null}

            {rows.every((entry) => entry.status === 'unresolved' || entry.status === 'error') && rows.length > 0 ? (
              <div className="flex flex-col gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
                <p>None of the rows matched a Spotify track. Check the spelling of titles and artists, or try a simpler “Artist - Title” format.</p>
                <Button size="sm" variant="outline" onClick={() => void resolveAll()} disabled={!connected}><RefreshCw className="h-3.5 w-3.5" /> Try again</Button>
              </div>
            ) : null}
          </div>
        ) : null}

        {!rows && !parseError && !parseNote ? (
          <p className="text-xs leading-relaxed text-muted">
            Tip: playlists imported above can be exported from the Export section below, or opened in My Playlists to save their tracks to your library.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

// ── Export card ────────────────────────────────────────────────────────────

function ExportCard() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const profile = useAuthStore((state) => state.profile);
  const user = useAuthStore((state) => state.user);
  const playlists = useWorkspaceStore((state) => state.playlists.data);
  const tracks = useWorkspaceStore((state) => state.tracks.data);
  const artists = useWorkspaceStore((state) => state.artists.data);
  const campaigns = useWorkspaceStore((state) => state.campaigns.data);
  const templates = useWorkspaceStore((state) => state.templates.data);
  const activity = useWorkspaceStore((state) => state.activity.data);
  const { success } = useToast();

  const trackExport = async (what: string, detail: string) => {
    if (!uid) return;
    await logActivity(uid, {
      action: 'export.downloaded',
      category: 'import_export',
      title: `Exported ${what}`,
      description: detail,
      metadata: {},
    });
    success('Export ready', detail);
  };

  const exportJson = () => {
    downloadWorkspaceJson({
      exportedAt: new Date(),
      profile: profile ? { uid: profile.uid, name: profile.name, email: profile.email } : user ? { uid: user.uid, name: user.displayName ?? '', email: user.email ?? '' } : null,
      playlists,
      tracks,
      artists,
      campaigns,
      templates,
      activity,
    });
    void trackExport('workspace JSON', `${playlists.length} playlists, ${tracks.length} tracks, ${artists.length} artists, ${campaigns.length} campaigns and ${activity.length} activity events.`);
  };

  const items: Array<{ key: string; title: string; description: string; count: number; icon: typeof FileText; action: () => void; disabled: boolean }> = [
    {
      key: 'playlists',
      title: 'Playlists CSV',
      description: 'Workspace playlist metadata: names, owners, track counts, visibility and Spotify links.',
      count: playlists.length,
      icon: FileSpreadsheet,
      action: () => { exportPlaylistsCsv(playlists); void trackExport('playlists CSV', `${playlists.length} workspace playlists exported.`); },
      disabled: playlists.length === 0,
    },
    {
      key: 'tracks',
      title: 'Track library CSV',
      description: 'Saved tracks with title, artists, album, release date, duration, popularity and Spotify links.',
      count: tracks.length,
      icon: Music2,
      action: () => { exportTracksCsv(tracks); void trackExport('track library CSV', `${tracks.length} saved tracks exported.`); },
      disabled: tracks.length === 0,
    },
    {
      key: 'artists',
      title: 'Artists CSV',
      description: 'Managed artists with genres and the metadata Spotify provides for them.',
      count: artists.length,
      icon: FileText,
      action: () => { exportArtistsCsv(artists); void trackExport('artists CSV', `${artists.length} managed artists exported.`); },
      disabled: artists.length === 0,
    },
    {
      key: 'campaigns',
      title: 'Campaigns CSV',
      description: 'Campaign titles, statuses, dates, channels and landing-page visit counts.',
      count: campaigns.length,
      icon: FileSpreadsheet,
      action: () => { exportCampaignsCsv(campaigns); void trackExport('campaigns CSV', `${campaigns.length} campaigns exported.`); },
      disabled: campaigns.length === 0,
    },
    {
      key: 'activity',
      title: 'Activity CSV',
      description: 'The activity log currently loaded in the workspace (the most recent 500 events).',
      count: activity.length,
      icon: FileText,
      action: () => { exportActivityCsv(activity); void trackExport('activity CSV', `${activity.length} activity events exported.`); },
      disabled: activity.length === 0,
    },
  ];

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2"><ArrowDownUp className="h-4 w-4 text-primary" /> Export your workspace</CardTitle>
          <CardDescription>
            Download your MixSongs workspace data as spreadsheet-friendly CSV files or a complete JSON backup. Exports never include Spotify tokens or secrets.
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Workspace playlists" value={playlists.length} hint="Synced or created with MixSongs" />
          <StatCard label="Saved tracks" value={tracks.length} hint="In your track library" />
          <StatCard label="Managed artists" value={artists.length} hint="In your artist manager" />
          <StatCard label="Campaigns" value={campaigns.length} hint={`${activity.length} activity events loaded`} />
        </div>

        <div className="grid gap-3 md:grid-cols-2">
          {items.map((item) => (
            <div key={item.key} className="flex items-start gap-3 rounded-2xl border border-border bg-background/40 p-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <item.icon className="h-5 w-5" aria-hidden />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-sm font-semibold text-foreground">{item.title}</h3>
                  <Badge tone={item.count > 0 ? 'green' : 'neutral'}>{item.count}</Badge>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">{item.description}</p>
                <Button variant="outline" size="sm" className="mt-3" disabled={item.disabled} onClick={item.action}>
                  <Download className="h-3.5 w-3.5" /> Download CSV
                </Button>
              </div>
            </div>
          ))}
          <div className="flex items-start gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-4 md:col-span-2">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <FileJson className="h-5 w-5" aria-hidden />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-sm font-semibold text-foreground">Complete workspace backup (JSON)</h3>
                <Badge tone="green">Everything</Badge>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                One JSON file with your profile basics, playlists, saved tracks, artists, campaigns, smart templates and activity log (format version 1). Useful for backups and for re-importing track lists above.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" onClick={exportJson}>
                  <Download className="h-3.5 w-3.5" /> Download workspace JSON
                </Button>
                <Link to="/activity"><Button size="sm" variant="ghost">View activity <ArrowRight className="h-3.5 w-3.5" /></Button></Link>
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-border bg-background/40 p-3 text-[11px] leading-relaxed text-muted">
          <span className="font-semibold text-foreground">What is not included:</span> Spotify access or refresh tokens (they never reach your browser), playlist track caches (open a playlist and export its tracks there), and anything Spotify does not provide to MixSongs. Campaign visits are landing-page views counted by MixSongs, not Spotify streams.
        </div>
      </CardContent>
    </Card>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export function ImportExportPage() {
  const playlists = useWorkspaceStore((state) => state.playlists);
  const tracks = useWorkspaceStore((state) => state.tracks);
  const artists = useWorkspaceStore((state) => state.artists);
  const campaigns = useWorkspaceStore((state) => state.campaigns);
  const activity = useWorkspaceStore((state) => state.activity);
  const anyError = playlists.error || tracks.error || artists.error || campaigns.error || activity.error;

  return (
    <div>
      <PageHeader
        eyebrow="Create & Move"
        title="Import & export"
        description="Bring playlists and track lists into MixSongs, and take your workspace data with you in CSV or JSON. Imports are matched against real Spotify data — nothing is invented."
      />

      {anyError ? (
        <div className="mb-5">
          <ErrorState error={new Error(anyError)} compact />
        </div>
      ) : null}

      <div className="space-y-5">
        <div className="grid gap-5 xl:grid-cols-2">
          <ImportPlaylistCard />
          <Card className="flex flex-col">
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><Database className="h-4 w-4 text-primary" /> What can be imported?</CardTitle>
                <CardDescription>A quick map of every import and export path in MixSongs.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="flex-1 space-y-3">
              {[
                { icon: Link2, title: 'Spotify playlist links', text: 'Any public, private or collaborative playlist your Spotify account can access. Added to your workspace with live metadata.' },
                { icon: ListPlus, title: 'Track lists (CSV, JSON, plain text)', text: `Up to ${MAX_IMPORT_ROWS} rows per batch. Each row is matched via Spotify search and can be appended to a playlist you own.` },
                { icon: ArrowDownUp, title: 'Exports', text: 'Playlists, saved tracks, artists, campaigns, activity and a full JSON backup — generated in your browser from your workspace data.' },
              ].map((item) => (
                <div key={item.title} className="flex gap-3 rounded-xl border border-border bg-background/40 p-3">
                  <item.icon className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                  <div>
                    <p className="text-sm font-semibold text-foreground">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.text}</p>
                  </div>
                </div>
              ))}
              <p className="pt-1 text-[11px] leading-relaxed text-muted">
                Importing a playlist only adds a reference and metadata cache to your workspace. To copy its tracks into a new playlist, open it and use “Save to library” or the Smart Builder's copy tools. Spotify does not allow deleting playlists through its API, so MixSongs can only unfollow them.
              </p>
            </CardContent>
          </Card>
        </div>

        <ImportTrackListCard />
        <ExportCard />
      </div>
    </div>
  );
}

export { ExternalLink };
