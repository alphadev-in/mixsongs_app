import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  Activity,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  BarChart3,
  Info,
  ListMusic,
  Music2,
  RefreshCw,
  Sparkles,
  Users,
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
  PageHeader,
  Segmented,
  Skeleton,
  StatCard,
} from '@/components/ui/primitives';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { fetchPlaylistDetails, syncPlaylistToWorkspace } from '@/services/spotifyOps';
import { CHART_COLORS, ACTIVITY_CATEGORY_LABELS } from '@/lib/constants';
import {
  buildPlaylistDailyBuckets,
  filterEventsForPlaylist,
  summarizePlaylistActivity,
  tallyArtists,
  tallyTracks,
} from '@/lib/analytics';
import { dayKey, formatDateInputLabel, formatNumber, relativeTime } from '@/lib/utils';
import { useToast } from '@/store/uiStore';
import { getErrorMessage } from '@/lib/errors';

const RANGES = [7, 14, 30, 90] as const;
type RangeDays = (typeof RANGES)[number];

const TOOLTIP_STYLE = {
  background: 'rgb(var(--card))',
  border: '1px solid rgb(var(--border))',
  borderRadius: 12,
  color: 'rgb(var(--foreground))',
  fontSize: 12,
  boxShadow: '0 12px 32px -12px rgba(0,0,0,0.5)',
};

export function PlaylistAnalyticsPage() {
  const { playlistId = '' } = useParams();
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const activity = useWorkspaceStore((state) => state.activity.data);
  const workspacePlaylist = useWorkspaceStore((state) => state.playlists.data.find((playlist) => playlist.spotifyPlaylistId === playlistId));
  const { success, error: toastError } = useToast();
  const [days, setDays] = useState<RangeDays>(30);
  const [syncing, setSyncing] = useState(false);

  const detailsQuery = useQuery({
    queryKey: ['spotify', 'playlist', playlistId],
    queryFn: () => fetchPlaylistDetails(playlistId),
    enabled: Boolean(uid) && connected && Boolean(playlistId),
    staleTime: 60_000,
    retry: 1,
  });
  const details = detailsQuery.data;

  const playlistEvents = useMemo(() => filterEventsForPlaylist(activity, playlistId), [activity, playlistId]);
  const playlistActivity = useMemo(() => activity.filter((item) => item.playlistId === playlistId), [activity, playlistId]);
  const summary = useMemo(() => summarizePlaylistActivity(activity, playlistId), [activity, playlistId]);
  const daily = useMemo(() => buildPlaylistDailyBuckets(activity, playlistId, days), [activity, playlistId, days]);
  const dailyChart = daily.map((bucket) => ({
    label: bucket.label,
    events: bucket.count,
    added: playlistActivity.filter((event) => event.action === 'track.added' && event.timestamp && dayKey(event.timestamp) === bucket.date).length,
    removed: playlistActivity.filter((event) => event.action === 'track.removed' && event.timestamp && dayKey(event.timestamp) === bucket.date).length,
  }));

  const topTracks = useMemo(() => tallyTracks(playlistEvents, ['track.added'], 8), [playlistEvents]);
  const topArtists = useMemo(() => tallyArtists(playlistEvents, ['track.added', 'track.removed'], 6), [playlistEvents]);
  const timeline = playlistActivity.slice(0, 25);

  const name = details?.name ?? workspacePlaylist?.name ?? 'Playlist';
  const cover = details?.coverImage ?? workspacePlaylist?.coverImage ?? null;
  const trackCount = details?.trackCount ?? workspacePlaylist?.trackCount ?? 0;
  const isOwned = details?.isOwned ?? workspacePlaylist?.isOwned ?? false;

  if (!playlistId || (!detailsQuery.isLoading && !details && !workspacePlaylist && detailsQuery.isError)) {
    return (
      <div>
        <Link to="/playlists" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to playlists
        </Link>
        <ErrorState error={detailsQuery.error ?? new Error('This playlist is not available in your workspace or Spotify account.')} onRetry={connected ? () => void detailsQuery.refetch() : undefined} />
      </div>
    );
  }

  const handleSync = async () => {
    if (!uid) return;
    setSyncing(true);
    try {
      await syncPlaylistToWorkspace(uid, playlistId, { silent: true });
      success('Playlist synced', 'Workspace metadata is up to date.');
    } catch (err) {
      toastError('Could not sync playlist', getErrorMessage(err));
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div>
      <Link to={`/playlists/${playlistId}`} className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to playlist
      </Link>

      <div className="surface relative mb-6 overflow-hidden p-5">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-primary/10 to-transparent" aria-hidden />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
          <Cover src={cover} name={name} className="h-20 w-20 rounded-2xl" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Playlist analytics</p>
            <h1 className="mt-1 truncate font-display text-2xl font-bold tracking-tight text-foreground">{name}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
              <span>{formatNumber(trackCount)} {trackCount === 1 ? 'track' : 'tracks'}</span>
              <span>·</span>
              <span>{isOwned ? 'Owned by you' : details?.ownerName ? `By ${details.ownerName}` : 'Followed playlist'}</span>
              <Badge tone="green">Spotify-provided metadata</Badge>
              {workspacePlaylist ? <Badge tone="neutral">In workspace</Badge> : null}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {workspacePlaylist ? (
              <Button variant="outline" size="sm" loading={syncing} onClick={() => void handleSync()}>
                {!syncing ? <RefreshCw className="h-3.5 w-3.5" /> : null} Re-sync metadata
              </Button>
            ) : connected ? (
              <Button variant="outline" size="sm" loading={syncing} onClick={() => void handleSync()}>
                {!syncing ? <RefreshCw className="h-3.5 w-3.5" /> : null} Sync to workspace
              </Button>
            ) : null}
            <Link to="/analytics"><Button variant="ghost" size="sm"><BarChart3 className="h-3.5 w-3.5" /> All analytics</Button></Link>
          </div>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="flex max-w-2xl items-start gap-2 text-xs leading-relaxed text-muted">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
          Activity is tracked only for changes made through MixSongs (adds, removes, reorders, syncs, edits). Edits made directly in Spotify are not recorded here.
        </p>
        <Segmented<RangeDays>
          value={days}
          onChange={setDays}
          options={RANGES.map((value) => ({ value, label: `${value}d` }))}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Add events"
          value={formatNumber(summary.added)}
          hint={<span><Badge tone="neutral">MixSongs-calculated</Badge> {summary.uniqueAdded} unique {summary.uniqueAdded === 1 ? 'track' : 'tracks'} added</span>}
          icon={ArrowUpFromLine}
          tone="primary"
        />
        <StatCard
          label="Remove events"
          value={formatNumber(summary.removed)}
          hint={<span><Badge tone="neutral">MixSongs-calculated</Badge> {summary.uniqueRemoved} unique {summary.uniqueRemoved === 1 ? 'track' : 'tracks'} removed</span>}
          icon={ArrowDownToLine}
        />
        <StatCard
          label="Logged events"
          value={formatNumber(summary.events)}
          hint="All activity recorded for this playlist (loaded window)"
          icon={Activity}
        />
        <StatCard
          label="Last activity"
          value={summary.lastActivity ? relativeTime(summary.lastActivity) : '—'}
          hint={summary.lastActivity ? new Date(summary.lastActivity).toLocaleString() : 'No timestamped events yet'}
          icon={ListMusic}
        />
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Activity over time</CardTitle>
              <CardDescription>MixSongs events for this playlist in the last {days} days.</CardDescription>
            </div>
            <Badge tone="neutral">MixSongs-calculated</Badge>
          </CardHeader>
          <CardContent>
            {daily.every((bucket) => bucket.count === 0) ? (
              <p className="py-16 text-center text-sm text-muted">No activity for this playlist in the selected range.</p>
            ) : (
              <>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyChart} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border))" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={44} />
                      <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: 'rgb(var(--foreground))', fontWeight: 600 }} cursor={{ fill: 'rgb(var(--elevated))', opacity: 0.4 }} />
                      <Bar dataKey="events" name="Events" fill={CHART_COLORS[0]} radius={[5, 5, 0, 0]} maxBarSize={22} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-muted">
                  <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: CHART_COLORS[0] }} /> All logged events</span>
                  <span>{formatNumber(daily.reduce((total, bucket) => total + bucket.count, 0))} events in the last {days} days</span>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Playlist details</CardTitle>
              <CardDescription>Metadata as provided by Spotify (refreshed when synced).</CardDescription>
            </div>
            <Badge tone="green">Spotify-provided</Badge>
          </CardHeader>
          <CardContent>
            {detailsQuery.isLoading && connected ? (
              <div className="space-y-3">
                {[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-8 w-full" />)}
              </div>
            ) : (
              <dl className="space-y-3 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Owner</dt>
                  <dd className="text-right font-medium text-foreground">{details?.isOwned ? 'You' : details?.ownerName ?? workspacePlaylist?.ownerName ?? '—'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Visibility</dt>
                  <dd className="text-right font-medium text-foreground">
                    {(details?.public ?? workspacePlaylist?.public) === true ? 'Public' : (details?.public ?? workspacePlaylist?.public) === false ? 'Private' : '—'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Collaborative</dt>
                  <dd className="text-right font-medium text-foreground">{(details?.collaborative ?? workspacePlaylist?.collaborative) ? 'Yes' : 'No'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Followers</dt>
                  <dd className="text-right font-medium text-foreground">
                    {!connected && !details ? 'Connect Spotify to load' : details?.followers !== null && details?.followers !== undefined ? formatNumber(details.followers) : 'Not provided by Spotify'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Last synced</dt>
                  <dd className="text-right font-medium text-foreground">
                    {workspacePlaylist?.lastSyncedAt ? `${formatDateInputLabel(workspacePlaylist.lastSyncedAt.toISOString().slice(0, 10))} (${relativeTime(workspacePlaylist.lastSyncedAt)})` : 'Not synced yet'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-muted">Workspace source</dt>
                  <dd className="text-right font-medium text-foreground">{workspacePlaylist?.source ?? '—'}</dd>
                </div>
              </dl>
            )}
            <p className="mt-4 rounded-xl bg-elevated/60 p-3 text-[11px] leading-relaxed text-muted">
              Spotify does not provide streams, listeners, saves or skip counts for playlists through the Web API, so none are shown.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Top added tracks</CardTitle>
              <CardDescription>Most frequently added to this playlist via MixSongs.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            {topTracks.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">No track additions recorded for this playlist yet.</p>
            ) : (
              <ol className="space-y-3">
                {topTracks.map((track, index) => (
                  <li key={`${track.id}-${track.name}`} className="flex items-center gap-3">
                    <span className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-elevated text-xs font-bold text-muted">{index + 1}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{track.name}</p>
                      <p className="truncate text-xs text-muted">{track.artist}</p>
                    </div>
                    <Badge tone="green">{track.count}×</Badge>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Artists in your changes</CardTitle>
              <CardDescription>Artists whose tracks you added or removed here.</CardDescription>
            </div>
            <Users className="h-4 w-4 text-primary" aria-hidden />
          </CardHeader>
          <CardContent>
            {topArtists.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted">Add or remove tracks to see artist activity.</p>
            ) : (
              <div className="space-y-3">
                {topArtists.map((entry, index) => {
                  const max = Math.max(1, topArtists[0].count);
                  return (
                    <div key={entry.artist}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="truncate font-medium text-foreground">{entry.artist}</span>
                        <span className="tabular ml-2 shrink-0 text-muted">{entry.count}</span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                        <div className="h-full rounded-full" style={{ width: `${(entry.count / max) * 100}%`, background: CHART_COLORS[(index + 1) % CHART_COLORS.length] }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Next moves</CardTitle>
              <CardDescription>Use this playlist as the source for something new.</CardDescription>
            </div>
            <Sparkles className="h-4 w-4 text-primary" aria-hidden />
          </CardHeader>
          <CardContent className="space-y-2.5">
            <Link to="/smart-playlist" className="flex items-center gap-3 rounded-xl border border-border bg-background/40 p-3 text-sm transition hover:border-primary/35 hover:bg-primary/5">
              <Sparkles className="h-4 w-4 text-primary" aria-hidden />
              <span className="flex-1"><span className="block font-medium text-foreground">Open Smart Builder</span><span className="block text-xs text-muted">Merge, split or filter this playlist.</span></span>
            </Link>
            <Link to="/campaigns/new" className="flex items-center gap-3 rounded-xl border border-border bg-background/40 p-3 text-sm transition hover:border-primary/35 hover:bg-primary/5">
              <Music2 className="h-4 w-4 text-primary" aria-hidden />
              <span className="flex-1"><span className="block font-medium text-foreground">Create a campaign</span><span className="block text-xs text-muted">Give this playlist a public landing page.</span></span>
            </Link>
            <Link to={`/playlists/${playlistId}`} className="flex items-center gap-3 rounded-xl border border-border bg-background/40 p-3 text-sm transition hover:border-primary/35 hover:bg-primary/5">
              <ListMusic className="h-4 w-4 text-primary" aria-hidden />
              <span className="flex-1"><span className="block font-medium text-foreground">Open playlist</span><span className="block text-xs text-muted">Manage tracks, order and duplicates.</span></span>
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-5">
        <CardHeader>
          <div>
            <CardTitle>Playlist activity log</CardTitle>
            <CardDescription>The latest {timeline.length} events recorded for this playlist.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {timeline.length === 0 ? (
            <EmptyState icon={Activity} title="No activity recorded yet" description="Sync this playlist to the workspace or make changes through MixSongs and they will appear here." className="border-0 py-8" />
          ) : (
            <ul className="divide-y divide-border">
              {timeline.map((item) => (
                <li key={item.id} className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-4">
                  <span className="w-36 shrink-0 text-xs text-muted">{item.timestamp ? new Date(item.timestamp).toLocaleString() : '—'}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-foreground">{item.title}</p>
                    {item.description ? <p className="mt-0.5 text-xs text-muted">{item.description}</p> : null}
                  </div>
                  <Badge tone="neutral" className="shrink-0 self-start">{ACTIVITY_CATEGORY_LABELS[item.category] ?? item.category}</Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
