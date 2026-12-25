import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  ListMusic,
  Megaphone,
  Music2,
  RefreshCw,
  Sparkles,
  TrendingUp,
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
  EmptyState,
  PageHeader,
  Segmented,
  StatCard,
} from '@/components/ui/primitives';
import { InfoTip } from '@/components/ui/overlays';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { fetchPublicCampaign } from '@/services/campaigns';
import {
  buildActionDailyBuckets,
  buildDailyBuckets,
  countByCategory,
  extractTrackRefs,
  tallyArtists,
  tallyTracks,
} from '@/lib/analytics';
import { ACTIVITY_CATEGORY_LABELS, CHART_COLORS } from '@/lib/constants';
import { formatNumber, relativeTime, toDate, toDateInput } from '@/lib/utils';
import type { ActivityCategory, Campaign } from '@/types/models';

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

function startOfRange(days: number): Date {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - (days - 1));
  return start;
}

export function AnalyticsPage() {
  const playlists = useWorkspaceStore((state) => state.playlists);
  const tracks = useWorkspaceStore((state) => state.tracks);
  const artists = useWorkspaceStore((state) => state.artists);
  const campaigns = useWorkspaceStore((state) => state.campaigns.data);
  const campaignsLoaded = useWorkspaceStore((state) => state.campaigns.loaded);
  const activity = useWorkspaceStore((state) => state.activity);
  const [days, setDays] = useState<RangeDays>(30);

  const events = activity.data;

  // Public campaign mirrors carry the per-day visit counters owned by Cloud Functions.
  const campaignSlugs = useMemo(() => campaigns.map((campaign: Campaign) => campaign.slug).filter(Boolean).sort(), [campaigns]);
  const publicQuery = useQuery({
    queryKey: ['publicCampaigns', 'analytics', campaignSlugs],
    queryFn: async () => {
      const docs = await Promise.all(campaignSlugs.map((slug) => fetchPublicCampaign(slug).catch(() => null)));
      return docs;
    },
    enabled: campaignSlugs.length > 0,
    staleTime: 60_000,
  });

  const rangeStart = useMemo(() => startOfRange(days), [days]);

  const rangeEvents = useMemo(() => {
    const cutoff = rangeStart.getTime();
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return events.filter((event) => {
      const date = toDate(event.timestamp);
      return Boolean(date && date.getTime() >= cutoff && date.getTime() <= end.getTime());
    });
  }, [events, rangeStart]);

  const dailyActivity = useMemo(() => buildDailyBuckets(rangeEvents, days), [rangeEvents, days]);
  const addedSeries = useMemo(() => buildActionDailyBuckets(rangeEvents, 'track.added', days), [rangeEvents, days]);
  const removedSeries = useMemo(() => buildActionDailyBuckets(rangeEvents, 'track.removed', days), [rangeEvents, days]);

  const dailyChart = useMemo(
    () =>
      dailyActivity.map((bucket, index) => ({
        label: bucket.label,
        date: bucket.date,
        events: bucket.count,
        added: addedSeries[index]?.count ?? 0,
        removed: removedSeries[index]?.count ?? 0,
      })),
    [dailyActivity, addedSeries, removedSeries],
  );

  const categoryData = useMemo(
    () =>
      countByCategory(rangeEvents).map((entry) => ({
        category: entry.category,
        label: ACTIVITY_CATEGORY_LABELS[entry.category as ActivityCategory] ?? entry.category,
        count: entry.count,
      })),
    [rangeEvents],
  );

  const topAddedTracks = useMemo(() => tallyTracks(rangeEvents, ['track.added'], 8), [rangeEvents]);
  const topArtists = useMemo(() => tallyArtists(rangeEvents, ['track.added', 'track.removed'], 8), [rangeEvents]);
  const topRemovedTracks = useMemo(() => tallyTracks(rangeEvents, ['track.removed'], 5), [rangeEvents]);

  const uniqueAdded = useMemo(() => {
    const seen = new Set<string>();
    for (const event of rangeEvents) {
      if (event.action !== 'track.added') continue;
      for (const ref of extractTrackRefs(event.metadata)) seen.add(`${ref.id}|${ref.name.toLowerCase()}`);
    }
    return seen.size;
  }, [rangeEvents]);

  const visitSeries = useMemo(() => {
    const publicDocs = (publicQuery.data ?? []).filter(Boolean);
    const map = new Map<string, number>();
    for (const doc of publicDocs) {
      if (!doc) continue;
      for (const [key, value] of Object.entries(doc.dailyVisits ?? {})) {
        map.set(key, (map.get(key) ?? 0) + value);
      }
    }
    const series: Array<{ date: string; label: string; visits: number }> = [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let offset = days - 1; offset >= 0; offset -= 1) {
      const date = new Date(today);
      date.setDate(today.getDate() - offset);
      const key = toDateInput(date);
      series.push({
        date: key,
        label: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date),
        visits: map.get(key) ?? 0,
      });
    }
    return series;
  }, [publicQuery.data, days]);

  const rangeVisits = useMemo(() => visitSeries.reduce((total, point) => total + point.visits, 0), [visitSeries]);
  const totalCampaignVisits = useMemo(() => campaigns.reduce((total, campaign) => total + campaign.visitCount, 0), [campaigns]);
  const activeCampaigns = campaigns.filter((campaign) => campaign.status === 'active').length;
  const publicLoading = campaignSlugs.length > 0 && publicQuery.isLoading;
  const publicError = publicQuery.isError;

  const maxCategory = Math.max(1, ...categoryData.map((entry) => entry.count));

  const dataEmpty =
    playlists.data.length === 0 &&
    tracks.data.length === 0 &&
    artists.data.length === 0 &&
    campaigns.length === 0 &&
    events.length === 0;

  return (
    <div>
      <PageHeader
        eyebrow="Growth"
        title="Workspace analytics"
        description="Real numbers only: what you changed in MixSongs, what is in your workspace, and how many people opened your campaign landing pages."
        actions={
          <>
            <Segmented<RangeDays>
              value={days}
              onChange={setDays}
              options={RANGES.map((value) => ({ value, label: `${value}d` }))}
            />
            {campaignSlugs.length > 0 ? (
              <Button variant="outline" size="sm" onClick={() => void publicQuery.refetch()} loading={publicQuery.isFetching} aria-label="Refresh campaign visit data">
                <RefreshCw className="h-3.5 w-3.5" /> Refresh visits
              </Button>
            ) : null}
          </>
        }
      />

      {dataEmpty && (playlists.loaded || tracks.loaded || activity.loaded) ? (
        <EmptyState
          icon={BarChart3}
          title="No workspace data to analyze yet"
          description="Connect Spotify, sync a playlist, save some tracks or launch a campaign. Analytics fill in automatically from your real activity."
          action={<Link to="/dashboard"><Button>Go to dashboard</Button></Link>}
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card/60 px-4 py-3 text-xs text-muted">
            <InfoTip label="MixSongs-calculated metrics come from your own workspace and activity log (the most recent 500 events). They are not Spotify streams, listeners or follower counts.">
              <span className="inline-flex cursor-help items-center gap-1 font-medium text-foreground">How these numbers are calculated <span className="text-muted">ⓘ</span></span>
            </InfoTip>
            <span className="hidden h-3 w-px bg-border sm:block" />
            <span>Activity log window: last {formatNumber(events.length)} events{activity.data.length > 0 && events[events.length - 1]?.timestamp ? ` · oldest ${relativeTime(events[events.length - 1].timestamp)}` : ''}.</span>
            <span className="hidden h-3 w-px bg-border sm:block" />
            <span>{days}-day range shown: {formatNumber(rangeEvents.length)} events.</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Workspace events"
              value={formatNumber(rangeEvents.length)}
              hint={<span className="inline-flex items-center gap-1.5">Last {days} days · MixSongs-calculated <Badge tone="neutral">Activity log</Badge></span>}
              icon={Activity}
              tone="primary"
            />
            <StatCard
              label="Tracks added"
              value={formatNumber(uniqueAdded)}
              hint={<span><Badge tone="neutral">MixSongs-calculated</Badge> Unique tracks added to playlists</span>}
              icon={TrendingUp}
            />
            <StatCard
              label="Campaign landing visits"
              value={formatNumber(publicError ? totalCampaignVisits : rangeVisits)}
              hint={
                <span>
                  {publicError ? 'All-time visits (per-day data unavailable) · ' : `Last ${days} days across ${campaigns.length} campaign${campaigns.length === 1 ? '' : 's'} · `}
                  <Badge tone="neutral">Landing pages, not streams</Badge>
                </span>
              }
              icon={Megaphone}
            />
            <StatCard
              label="Workspace library"
              value={formatNumber(playlists.data.length + tracks.data.length + artists.data.length)}
              hint={<span><Badge tone="green">Spotify-provided</Badge> {playlists.data.length} playlists · {tracks.data.length} tracks · {artists.data.length} artists</span>}
              icon={ListMusic}
            />
          </div>

          <div className="mt-6 grid gap-5 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader>
                <div>
                  <CardTitle>Workspace activity</CardTitle>
                  <CardDescription>Logged MixSongs events per day over the last {days} days.</CardDescription>
                </div>
                <Badge tone="neutral">MixSongs-calculated</Badge>
              </CardHeader>
              <CardContent>
                {events.length === 0 ? (
                  <p className="py-16 text-center text-sm text-muted">No activity logged yet. Save a playlist or track and it will show up here.</p>
                ) : (
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={dailyChart} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                        <defs>
                          <linearGradient id="activityFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={CHART_COLORS[0]} stopOpacity={0.45} />
                            <stop offset="100%" stopColor={CHART_COLORS[0]} stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border))" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={44} />
                        <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: 'rgb(var(--foreground))', fontWeight: 600 }} itemStyle={{ color: CHART_COLORS[0] }} formatter={(value: number) => [`${value} events`, 'Logged']} />
                        <Area type="monotone" dataKey="events" stroke={CHART_COLORS[0]} strokeWidth={2.5} fill="url(#activityFill)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <p className="mt-3 text-[11px] leading-relaxed text-muted">
                  Only actions performed through MixSongs are logged. Changes made directly in Spotify or another tool are not visible here — Spotify's Web API does not provide a per-playlist change history.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Activity by area</CardTitle>
                  <CardDescription>What your last {days} days of activity were about.</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                {categoryData.length === 0 ? (
                  <p className="py-12 text-center text-sm text-muted">No events in this range.</p>
                ) : (
                  <div className="space-y-3.5">
                    {categoryData.map((entry, index) => (
                      <div key={entry.category}>
                        <div className="mb-1 flex items-center justify-between text-xs">
                          <span className="font-medium text-foreground">{entry.label}</span>
                          <span className="tabular text-muted">{entry.count}</span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                          <div
                            className="h-full rounded-full transition-[width] duration-500"
                            style={{ width: `${(entry.count / maxCategory) * 100}%`, background: CHART_COLORS[index % CHART_COLORS.length] }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="mt-5 grid gap-5 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <CardHeader>
                <div>
                  <CardTitle>Campaign landing-page visits</CardTitle>
                  <CardDescription>
                    Daily views of your public campaign pages over the last {days} days. These are MixSongs page views — not Spotify streams, saves or listeners.
                  </CardDescription>
                </div>
                <Badge tone="neutral">MixSongs-counted</Badge>
              </CardHeader>
              <CardContent>
                {campaigns.length === 0 ? (
                  <EmptyState
                    icon={Megaphone}
                    title="No campaigns yet"
                    description="Create a campaign landing page for a playlist to start seeing real landing-page visits here."
                    action={<Link to="/campaigns/new"><Button size="sm" variant="outline">Create campaign</Button></Link>}
                    className="border-0 py-8"
                  />
                ) : publicLoading ? (
                  <div className="h-56 animate-pulse rounded-xl bg-elevated" />
                ) : (
                  <>
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={visitSeries} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="rgb(var(--border))" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={18} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: 'rgb(var(--muted))' }} tickLine={false} axisLine={false} width={44} />
                          <Tooltip contentStyle={TOOLTIP_STYLE} labelStyle={{ color: 'rgb(var(--foreground))', fontWeight: 600 }} itemStyle={{ color: CHART_COLORS[1] }} formatter={(value: number) => [`${value} visits`, 'Landing page']} cursor={{ fill: 'rgb(var(--elevated))', opacity: 0.4 }} />
                          <Bar dataKey="visits" fill={CHART_COLORS[1]} radius={[5, 5, 0, 0]} maxBarSize={22} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                      <span>{formatNumber(activeCampaigns)} active {activeCampaigns === 1 ? 'campaign' : 'campaigns'} · {formatNumber(totalCampaignVisits)} all-time visits</span>
                      {publicError ? <span className="text-amber-600 dark:text-amber-300">Per-day visit data could not be loaded; showing totals instead.</span> : null}
                    </div>
                    <div className="mt-4 overflow-hidden rounded-xl border border-border">
                      <div className="grid grid-cols-[1fr_auto_auto] gap-3 bg-elevated/40 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                        <span>Campaign</span>
                        <span className="text-right">Visits ({days}d)</span>
                        <span className="w-20 text-right">All time</span>
                      </div>
                      {campaigns.map((campaign) => {
                        const publicDoc = (publicQuery.data ?? []).find((doc) => doc?.slug === campaign.slug);
                        const inRange = visitSeries.reduce((total, point) => total + (publicDoc?.dailyVisits?.[point.date] ?? 0), 0);
                        return (
                          <Link
                            key={campaign.id}
                            to={`/campaigns/${campaign.id}/edit`}
                            className="grid grid-cols-[1fr_auto_auto] items-center gap-3 border-t border-border px-3 py-2.5 text-sm transition hover:bg-elevated/40"
                          >
                            <span className="min-w-0">
                              <span className="block truncate font-medium text-foreground">{campaign.title}</span>
                              <span className="block truncate text-[11px] text-muted">{campaign.playlistName}</span>
                            </span>
                            <span className="tabular text-right font-semibold text-foreground">{formatNumber(inRange)}</span>
                            <span className="tabular w-20 text-right text-muted">{formatNumber(campaign.visitCount)}</span>
                          </Link>
                        );
                      })}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Top added tracks</CardTitle>
                  <CardDescription>Most often added across your playlists in the last {days} days.</CardDescription>
                </div>
                <Music2 className="h-4 w-4 text-primary" aria-hidden />
              </CardHeader>
              <CardContent>
                {topAddedTracks.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">No tracks added in this range. Add tracks to a playlist and they will be ranked here.</p>
                ) : (
                  <ol className="space-y-3">
                    {topAddedTracks.map((track, index) => (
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
          </div>

          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Most active artists</CardTitle>
                  <CardDescription>Artists whose tracks you added or removed most often in this range.</CardDescription>
                </div>
                <Users className="h-4 w-4 text-primary" aria-hidden />
              </CardHeader>
              <CardContent>
                {topArtists.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">No track additions or removals in this range.</p>
                ) : (
                  <div className="space-y-3">
                    {topArtists.map((entry, index) => {
                      const max = Math.max(1, topArtists[0].count);
                      return (
                        <div key={entry.artist}>
                          <div className="mb-1 flex items-center justify-between text-xs">
                            <span className="truncate font-medium text-foreground">{entry.artist}</span>
                            <span className="tabular ml-2 shrink-0 text-muted">{entry.count} {entry.count === 1 ? 'track' : 'tracks'}</span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                            <div className="h-full rounded-full" style={{ width: `${(entry.count / max) * 100}%`, background: CHART_COLORS[index % CHART_COLORS.length] }} />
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
                  <CardTitle>Removed tracks</CardTitle>
                  <CardDescription>What you took out of playlists in the last {days} days.</CardDescription>
                </div>
              </CardHeader>
              <CardContent>
                {topRemovedTracks.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">Nothing removed in this range.</p>
                ) : (
                  <ol className="space-y-3">
                    {topRemovedTracks.map((track, index) => (
                      <li key={`${track.id}-${track.name}`} className="flex items-center gap-3">
                        <span className="tabular flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-elevated text-xs font-bold text-muted">{index + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{track.name}</p>
                          <p className="truncate text-xs text-muted">{track.artist}</p>
                        </div>
                        <Badge tone="red">{track.count}×</Badge>
                      </li>
                    ))}
                  </ol>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="mt-5 rounded-2xl border border-border bg-card/60 p-4 text-xs leading-relaxed text-muted">
            <p className="font-semibold text-foreground">What MixSongs does not show — and why</p>
            <p className="mt-1">
              Spotify's Web API does not expose playlist streams, listener counts, skip rates or follower growth to apps like MixSongs. Rather than estimate them, MixSongs
              only shows data it can verify: your workspace library (Spotify-provided) and your MixSongs activity and landing-page visits (MixSongs-calculated).
              Tracks added or removed directly in Spotify are not in your activity log.
            </p>
          </div>
        </>
      )}
    </div>
  );
}
