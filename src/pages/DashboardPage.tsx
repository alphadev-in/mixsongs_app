import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  CheckCircle2,
  Circle,
  ListMusic,
  Megaphone,
  Music2,
  Plus,
  Sparkles,
  Upload,
  Users,
} from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Cover, EmptyState, PageHeader, SkeletonCards, StatCard } from '@/components/ui/primitives';
import { ConnectSpotifyButton } from '@/components/common/ConnectSpotifyButton';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { ACTIVITY_CATEGORY_LABELS, CAMPAIGN_STATUS_META, CHART_COLORS } from '@/lib/constants';
import { formatDateInputLabel, formatNumber, relativeTime } from '@/lib/utils';
import { buildDailyBuckets } from '@/lib/analytics';

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export function DashboardPage() {
  const profile = useAuthStore((state) => state.profile);
  const connection = useAuthStore((state) => state.connection);
  const connectionLoaded = useAuthStore((state) => state.connectionLoaded);
  const playlists = useWorkspaceStore((state) => state.playlists);
  const tracks = useWorkspaceStore((state) => state.tracks);
  const artists = useWorkspaceStore((state) => state.artists);
  const campaigns = useWorkspaceStore((state) => state.campaigns);
  const activity = useWorkspaceStore((state) => state.activity);

  const firstName = (profile?.name || 'there').split(' ')[0];
  const loading = !playlists.loaded || !tracks.loaded || !artists.loaded || !campaigns.loaded;

  const activeCampaigns = campaigns.data.filter((campaign) => campaign.status === 'active');
  const totalVisits = campaigns.data.reduce((total, campaign) => total + campaign.visitCount, 0);
  const recentPlaylists = playlists.data.slice(0, 4);
  const recentActivity = activity.data.slice(0, 6);
  const topCampaigns = [...campaigns.data].sort((a, b) => b.visitCount - a.visitCount).slice(0, 3);
  const daily = buildDailyBuckets(activity.data.slice(0, 300), 14);
  const maxDaily = Math.max(1, ...daily.map((bucket) => bucket.count));

  const checklist = [
    { done: connection.connected, label: 'Connect your Spotify account', to: '/spotify', cta: 'Connect' },
    { done: playlists.data.length > 0, label: 'Sync or create your first playlist', to: '/playlists', cta: 'Playlists' },
    { done: artists.data.length > 0, label: 'Add an artist you work with', to: '/artists', cta: 'Artists' },
    { done: tracks.data.length > 0, label: 'Save a track to your library', to: '/tracks', cta: 'Tracks' },
    { done: campaigns.data.length > 0, label: 'Launch a campaign landing page', to: '/campaigns/new', cta: 'Campaigns' },
  ];
  const completedSteps = checklist.filter((item) => item.done).length;

  return (
    <div>
      <PageHeader
        eyebrow={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        title={`${greeting()}, ${firstName}`}
        description="Here is what is happening across your MixSongs workspace."
        actions={
          <>
            <Link to="/playlists/new">
              <Button variant="outline"><Plus className="h-4 w-4" /> New playlist</Button>
            </Link>
            <Link to="/smart-playlist">
              <Button><Sparkles className="h-4 w-4" /> Smart builder</Button>
            </Link>
          </>
        }
      />

      {connectionLoaded && !connection.connected ? (
        <div className="mb-6 flex flex-col gap-4 rounded-2xl border border-primary/25 bg-gradient-to-r from-primary/10 via-card to-card p-5 sm:flex-row sm:items-center">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <Music2 className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-semibold text-foreground">
              {connection.needsReauth ? 'Reconnect Spotify to keep going' : 'Connect Spotify to unlock your playlists'}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {connection.needsReauth
                ? 'Your authorization expired or was revoked. Workspace data is intact — reconnect to manage playlists again.'
                : 'MixSongs needs your permission to read and manage playlists. Tokens stay on the server, never in your browser.'}
            </p>
          </div>
          <ConnectSpotifyButton returnTo="/dashboard" label={connection.needsReauth ? 'Reconnect Spotify' : 'Connect Spotify'} />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {loading ? (
          <div className="sm:col-span-2 xl:col-span-4"><SkeletonCards count={4} className="xl:grid-cols-4" /></div>
        ) : (
          <>
            <StatCard label="Workspace playlists" value={formatNumber(playlists.data.length)} hint={`${playlists.data.filter((p) => p.isOwned).length} owned by you`} icon={ListMusic} tone="primary" />
            <StatCard label="Saved tracks" value={formatNumber(tracks.data.length)} hint="In your MixSongs track library" icon={Music2} />
            <StatCard label="Managed artists" value={formatNumber(artists.data.length)} hint="Tracked in your workspace" icon={Users} />
            <StatCard label="Campaign visits" value={formatNumber(totalVisits)} hint={`${activeCampaigns.length} active ${activeCampaigns.length === 1 ? 'campaign' : 'campaigns'} · landing-page views`} icon={Megaphone} />
          </>
        )}
      </div>

      <div className="mt-6 grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          {/* Recent playlists */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Recent playlists</CardTitle>
                <p className="mt-1 text-sm text-muted">Playlists synced to your MixSongs workspace.</p>
              </div>
              <Link to="/playlists" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                View all <ArrowRight className="h-4 w-4" />
              </Link>
            </CardHeader>
            <CardContent>
              {!playlists.loaded ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  {[0, 1, 2, 3].map((index) => <div key={index} className="h-[74px] animate-pulse rounded-xl bg-elevated" />)}
                </div>
              ) : recentPlaylists.length === 0 ? (
                <EmptyState
                  icon={ListMusic}
                  title="No playlists in your workspace yet"
                  description="Open My Playlists to browse your Spotify library and sync the ones you want to manage."
                  action={
                    <Link to="/playlists"><Button size="sm">Browse Spotify playlists</Button></Link>
                  }
                  className="py-10"
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {recentPlaylists.map((playlist) => (
                    <Link
                      key={playlist.id}
                      to={`/playlists/${playlist.spotifyPlaylistId}`}
                      className="group flex items-center gap-3 rounded-xl border border-border bg-background/40 p-3 transition hover:border-primary/35 hover:bg-elevated/50"
                    >
                      <Cover src={playlist.coverImage} name={playlist.name} className="h-14 w-14" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">{playlist.name}</p>
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {playlist.trackCount} {playlist.trackCount === 1 ? 'track' : 'tracks'} · {playlist.isOwned ? 'Owned' : playlist.ownerName || 'Spotify'}
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted/80">Synced {relativeTime(playlist.lastSyncedAt ?? playlist.updatedAt)}</p>
                      </div>
                      <ArrowUpRight className="h-4 w-4 shrink-0 text-muted transition group-hover:text-primary" aria-hidden />
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Activity chart + recent activity */}
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Workspace activity</CardTitle>
                  <p className="mt-1 text-sm text-muted">Logged events, last 14 days.</p>
                </div>
                <Badge tone="neutral">MixSongs-calculated</Badge>
              </CardHeader>
              <CardContent>
                {activity.data.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">Activity will appear here once you start making changes.</p>
                ) : (
                  <>
                    <div className="flex h-32 items-end gap-1.5" aria-hidden>
                      {daily.map((bucket) => (
                        <div key={bucket.date} className="group relative flex h-full flex-1 items-end" title={`${bucket.label}: ${bucket.count} events`}>
                          <div
                            className="w-full rounded-t-md bg-gradient-to-t from-primary/25 to-primary transition-all"
                            style={{ height: `${Math.max(4, (bucket.count / maxDaily) * 100)}%`, opacity: bucket.count === 0 ? 0.3 : 1 }}
                          />
                        </div>
                      ))}
                    </div>
                    <div className="mt-2 flex justify-between text-[10px] text-muted">
                      <span>{daily[0]?.label}</span>
                      <span>{daily[daily.length - 1]?.label}</span>
                    </div>
                    <div className="mt-4 flex items-center justify-between text-sm">
                      <span className="text-muted">Events in this window</span>
                      <span className="tabular font-semibold text-foreground">{daily.reduce((total, bucket) => total + bucket.count, 0)}</span>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Latest activity</CardTitle>
                  <p className="mt-1 text-sm text-muted">Your most recent workspace actions.</p>
                </div>
                <Link to="/activity" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                  History <ArrowRight className="h-4 w-4" />
                </Link>
              </CardHeader>
              <CardContent>
                {!activity.loaded ? (
                  <div className="space-y-3">
                    {[0, 1, 2].map((index) => <div key={index} className="h-10 animate-pulse rounded-lg bg-elevated" />)}
                  </div>
                ) : recentActivity.length === 0 ? (
                  <p className="py-8 text-center text-sm text-muted">No activity logged yet.</p>
                ) : (
                  <ul className="space-y-3">
                    {recentActivity.map((item) => (
                      <li key={item.id} className="flex items-start gap-3">
                        <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: CHART_COLORS[item.category.length % CHART_COLORS.length] }} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                          <p className="text-[11px] text-muted">
                            {ACTIVITY_CATEGORY_LABELS[item.category]} · {relativeTime(item.timestamp)}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Right column */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Quick actions</CardTitle>
                <p className="mt-1 text-sm text-muted">Jump straight into a workflow.</p>
              </div>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2.5">
              {[
                { to: '/playlists/new', label: 'New playlist', icon: Plus },
                { to: '/smart-playlist', label: 'Smart builder', icon: Sparkles },
                { to: '/artists', label: 'Find artists', icon: Users },
                { to: '/tracks', label: 'Track library', icon: Music2 },
                { to: '/campaigns/new', label: 'New campaign', icon: Megaphone },
                { to: '/analytics', label: 'Analytics', icon: BarChart3 },
                { to: '/import-export', label: 'Import / Export', icon: Upload },
                { to: '/activity', label: 'Activity log', icon: ListMusic },
              ].map((action) => (
                <Link
                  key={action.to}
                  to={action.to}
                  className="flex flex-col gap-2 rounded-xl border border-border bg-background/40 p-3 text-sm font-medium text-foreground transition hover:border-primary/35 hover:bg-primary/5"
                >
                  <action.icon className="h-4 w-4 text-primary" aria-hidden />
                  {action.label}
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Campaign snapshot</CardTitle>
                <p className="mt-1 text-sm text-muted">Landing-page visits, not Spotify streams.</p>
              </div>
              <Link to="/campaigns" className="text-sm font-medium text-primary hover:underline">All</Link>
            </CardHeader>
            <CardContent>
              {topCampaigns.length === 0 ? (
                <div className="text-sm text-muted">
                  <p>No campaigns yet. Promote a playlist with its own landing page.</p>
                  <Link to="/campaigns/new" className="mt-3 inline-block"><Button size="sm" variant="outline">Create campaign</Button></Link>
                </div>
              ) : (
                <ul className="space-y-3">
                  {topCampaigns.map((campaign) => (
                    <li key={campaign.id} className="flex items-center gap-3">
                      <Cover src={campaign.coverImageUrl || campaign.playlistImage} name={campaign.title} className="h-10 w-10 rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{campaign.title}</p>
                        <p className="text-[11px] text-muted">
                          {formatDateInputLabel(campaign.startDate)} – {formatDateInputLabel(campaign.endDate)}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="tabular text-sm font-semibold text-foreground">{formatNumber(campaign.visitCount)}</p>
                        <Badge tone={CAMPAIGN_STATUS_META[campaign.status].tone} className="mt-0.5">{CAMPAIGN_STATUS_META[campaign.status].label}</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Workspace setup</CardTitle>
                <p className="mt-1 text-sm text-muted">{completedSteps} of {checklist.length} steps complete.</p>
              </div>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2.5">
                {checklist.map((item) => (
                  <li key={item.label} className="flex items-center gap-2.5 text-sm">
                    {item.done ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden />
                    ) : (
                      <Circle className="h-4 w-4 shrink-0 text-muted/50" aria-hidden />
                    )}
                    <span className={item.done ? 'flex-1 text-muted line-through' : 'flex-1 text-foreground'}>{item.label}</span>
                    {!item.done ? (
                      <Link to={item.to} className="text-xs font-semibold text-primary hover:underline">{item.cta}</Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
