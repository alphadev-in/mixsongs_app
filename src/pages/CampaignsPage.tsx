import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarDays,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  Megaphone,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Share2,
  Trash2,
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
  SkeletonCards,
  StatCard,
} from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlays';
import { ShareDialog } from '@/components/campaigns/ShareDialog';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { deleteCampaign, setCampaignStatus } from '@/services/campaigns';
import { deleteCampaignCover } from '@/services/storage';
import { logActivity } from '@/services/activity';
import { CAMPAIGN_STATUSES, CAMPAIGN_STATUS_META } from '@/lib/constants';
import { getErrorMessage } from '@/lib/errors';
import { formatDateInputLabel, formatNumber, relativeTime, todayInput, copyTextToClipboard } from '@/lib/utils';
import type { Campaign, CampaignStatus } from '@/types/models';

type FilterKey = 'all' | CampaignStatus;

function campaignShareUrl(slug: string): string {
  return `${window.location.origin}/c/${slug}`;
}

export function CampaignsPage() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const campaigns = useWorkspaceStore((state) => state.campaigns);
  const { success, error: toastError } = useToast();

  const [filter, setFilter] = useState<FilterKey>('all');
  const [search, setSearch] = useState('');
  const [shareCampaign, setShareCampaign] = useState<Campaign | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusTarget, setStatusTarget] = useState<{ campaign: Campaign; status: CampaignStatus } | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  const today = todayInput();

  const stats = useMemo(() => {
    const active = campaigns.data.filter((campaign) => campaign.status === 'active').length;
    const visits = campaigns.data.reduce((total, campaign) => total + campaign.visitCount, 0);
    const liveNow = campaigns.data.filter((campaign) => campaign.status === 'active' && campaign.startDate <= today && today <= campaign.endDate).length;
    return { active, visits, liveNow };
  }, [campaigns.data, today]);

  const counts = useMemo(() => {
    const map: Record<FilterKey, number> = { all: campaigns.data.length, draft: 0, active: 0, paused: 0, completed: 0 };
    for (const campaign of campaigns.data) map[campaign.status] += 1;
    return map;
  }, [campaigns.data]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return campaigns.data.filter((campaign) => {
      if (filter !== 'all' && campaign.status !== filter) return false;
      if (term && !campaign.title.toLowerCase().includes(term) && !campaign.playlistName.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [campaigns.data, filter, search]);

  const statusLabel = (campaign: Campaign) => {
    if (campaign.status === 'active') {
      if (today < campaign.startDate) return `Starts ${formatDateInputLabel(campaign.startDate)}`;
      if (today > campaign.endDate) return `Ended ${formatDateInputLabel(campaign.endDate)}`;
      return 'Live now';
    }
    return null;
  };

  const changeStatus = async () => {
    if (!uid || !statusTarget) return;
    const { campaign, status } = statusTarget;
    setStatusBusy(true);
    setBusyId(campaign.id);
    try {
      await setCampaignStatus(uid, campaign, status);
      await logActivity(uid, {
        action: 'campaign.status_changed',
        category: 'campaign',
        title: `Campaign "${campaign.title}" set to ${CAMPAIGN_STATUS_META[status].label.toLowerCase()}`,
        description: status === 'active' ? 'Landing-page visits are counted while the campaign is active.' : status === 'paused' ? 'Visits are not counted while paused.' : undefined,
        entityId: campaign.id,
        entityType: 'campaign',
        metadata: { from: campaign.status, to: status },
      });
      success('Campaign updated', `"${campaign.title}" is now ${CAMPAIGN_STATUS_META[status].label.toLowerCase()}.`);
    } catch (err) {
      toastError('Could not update campaign status', getErrorMessage(err));
    } finally {
      setStatusTarget(null);
      setStatusBusy(false);
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!uid || !deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCampaign(uid, deleteTarget.id, deleteTarget.slug);
      await deleteCampaignCover(uid, deleteTarget.coverImageUrl);
      await logActivity(uid, {
        action: 'campaign.deleted',
        category: 'campaign',
        title: `Deleted campaign "${deleteTarget.title}"`,
        description: 'The landing page and its visit counter were removed. Playlists on Spotify were not changed.',
        entityId: deleteTarget.id,
        entityType: 'campaign',
        metadata: {},
      });
      success('Campaign deleted', `"${deleteTarget.title}" and its landing page were removed.`);
    } catch (err) {
      toastError('Could not delete campaign', getErrorMessage(err));
    } finally {
      setDeleteTarget(null);
      setDeleting(false);
    }
  };

  const copyLink = async (campaign: Campaign) => {
    const ok = await copyTextToClipboard(campaignShareUrl(campaign.slug));
    if (ok) {
      success('Link copied', campaignShareUrl(campaign.slug));
    } else {
      setShareCampaign(campaign);
    }
  };

  const shareUrl = shareCampaign ? campaignShareUrl(shareCampaign.slug) : '';

  return (
    <div>
      <PageHeader
        eyebrow="Growth"
        title="Campaign manager"
        description="Give every playlist push its own public landing page with a shareable link and honest MixSongs visit counts. Visits measure page opens — they are not Spotify streams."
        actions={
          <Link to="/campaigns/new">
            <Button><Plus className="h-4 w-4" /> New campaign</Button>
          </Link>
        }
      />

      {!campaigns.loaded ? (
        <SkeletonCards count={3} />
      ) : campaigns.error ? (
        <ErrorState error={new Error(campaigns.error)} />
      ) : campaigns.data.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No campaigns yet"
          description="A campaign is a public MixSongs landing page for one of your playlists. Share it with a link or QR code and see how many people opened it."
          action={
            <Link to="/campaigns/new">
              <Button size="lg"><Plus className="h-4 w-4" /> Create your first campaign</Button>
            </Link>
          }
          className="py-20"
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Campaigns" value={formatNumber(campaigns.data.length)} hint={`${formatNumber(counts.draft)} drafts · ${formatNumber(counts.completed)} completed`} icon={Megaphone} tone="primary" />
            <StatCard label="Active campaigns" value={formatNumber(stats.active)} hint={`${stats.liveNow} inside their date window right now`} icon={Play} />
            <StatCard label="Landing-page visits" value={formatNumber(stats.visits)} hint={<span><Badge tone="neutral">MixSongs-counted</Badge> Not Spotify streams</span>} icon={Eye} />
            <StatCard label="Share-ready links" value={formatNumber(campaigns.data.filter((campaign) => campaign.slug).length)} hint="Public pages at /c/{slug} with QR codes" icon={Share2} />
          </div>

          <div className="mb-5 mt-6 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="overflow-x-auto pb-1">
              <Segmented<FilterKey>
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: `All (${counts.all})` },
                  ...CAMPAIGN_STATUSES.map((status) => ({ value: status, label: `${CAMPAIGN_STATUS_META[status].label} (${counts[status]})` })),
                ]}
              />
            </div>
            <SearchInput value={search} onChange={setSearch} placeholder="Search campaigns or playlists…" className="lg:w-72" />
          </div>

          {visible.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No campaigns match these filters"
              description="Try a different status or clear the search."
              action={<Button variant="outline" onClick={() => { setFilter('all'); setSearch(''); }}>Clear filters</Button>}
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((campaign) => {
                const meta = CAMPAIGN_STATUS_META[campaign.status];
                const liveLabel = statusLabel(campaign);
                const busy = busyId === campaign.id;
                return (
                  <Card key={campaign.id} className="surface-hover flex flex-col overflow-hidden" data-testid="campaign-card">
                    <div className="relative h-32 w-full overflow-hidden bg-elevated">
                      {campaign.coverImageUrl || campaign.playlistImage ? (
                        <img src={campaign.coverImageUrl || campaign.playlistImage || ''} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/25 via-card to-card">
                          <Megaphone className="h-8 w-8 text-primary/70" aria-hidden />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
                      <div className="absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        {liveLabel ? <Badge tone="green" className="bg-black/50 text-white backdrop-blur">{liveLabel}</Badge> : null}
                      </div>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            className="absolute right-2.5 top-2.5 rounded-lg bg-black/40 p-1.5 text-white/90 backdrop-blur transition hover:bg-black/60"
                            aria-label={`More actions for ${campaign.title}`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent>
                          <DropdownMenuItem asChild>
                            <Link to={`/campaigns/${campaign.id}/edit`}><Pencil className="h-4 w-4" /> Edit campaign</Link>
                          </DropdownMenuItem>
                          {campaign.status !== 'active' ? (
                            <DropdownMenuItem disabled={busy} onSelect={() => setStatusTarget({ campaign, status: 'active' })}>
                              <Play className="h-4 w-4" /> Activate
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem disabled={busy} onSelect={() => setStatusTarget({ campaign, status: 'paused' })}>
                              <Pause className="h-4 w-4" /> Pause
                            </DropdownMenuItem>
                          )}
                          {campaign.status !== 'draft' && campaign.status !== 'completed' ? (
                            <DropdownMenuItem disabled={busy} onSelect={() => setStatusTarget({ campaign, status: 'completed' })}>
                              <CheckCircle2 className="h-4 w-4" /> Mark completed
                            </DropdownMenuItem>
                          ) : null}
                          <DropdownMenuItem asChild>
                            <Link to={`/c/${campaign.slug}`} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> Open landing page</Link>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem destructive onSelect={() => setDeleteTarget(campaign)}>
                            <Trash2 className="h-4 w-4" /> Delete campaign
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-end gap-2.5">
                        <Cover src={campaign.playlistImage} name={campaign.playlistName || campaign.title} className="h-11 w-11 rounded-lg border-2 border-white/20" />
                        <div className="min-w-0 flex-1 pb-0.5">
                          <p className="truncate text-[11px] font-medium text-white/80">{campaign.playlistName || 'Playlist'}</p>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col p-4">
                      <Link to={`/campaigns/${campaign.id}/edit`} className="font-display text-base font-semibold text-foreground transition hover:text-primary">
                        {campaign.title}
                      </Link>
                      {campaign.description ? <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted">{campaign.description}</p> : null}

                      <div className="mt-3 flex items-center gap-1.5 text-xs text-muted">
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden />
                        {formatDateInputLabel(campaign.startDate)} – {formatDateInputLabel(campaign.endDate)}
                      </div>

                      <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-border bg-background/40 p-3 text-center">
                        <div>
                          <p className="tabular font-display text-lg font-bold text-foreground">{formatNumber(campaign.visitCount)}</p>
                          <p className="text-[10px] font-medium uppercase tracking-wider text-muted">Page visits</p>
                        </div>
                        <div>
                          <p className="text-sm font-semibold text-foreground">{relativeTime(campaign.updatedAt ?? campaign.createdAt)}</p>
                          <p className="text-[10px] font-medium uppercase tracking-wider text-muted">Updated</p>
                        </div>
                      </div>

                      {campaign.channels.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {campaign.channels.slice(0, 4).map((channel) => (
                            <span key={channel} className="rounded-full border border-border bg-background/40 px-2 py-0.5 text-[10px] font-medium text-muted">{channel}</span>
                          ))}
                          {campaign.channels.length > 4 ? <span className="text-[10px] text-muted">+{campaign.channels.length - 4}</span> : null}
                        </div>
                      ) : null}

                      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3.5">
                        <Button size="sm" variant="primary" onClick={() => setShareCampaign(campaign)}>
                          <Share2 className="h-3.5 w-3.5" /> Share
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => void copyLink(campaign)}>
                          <Copy className="h-3.5 w-3.5" /> Copy link
                        </Button>
                        <Link to={`/campaigns/${campaign.id}/edit`} className="ml-auto">
                          <Button size="sm" variant="outline"><Pencil className="h-3.5 w-3.5" /> Edit</Button>
                        </Link>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      <ShareDialog
        open={Boolean(shareCampaign)}
        onOpenChange={(open) => (!open ? setShareCampaign(null) : undefined)}
        url={shareUrl}
        title={shareCampaign ? `Share "${shareCampaign.title}"` : 'Share campaign'}
        description="Anyone with this link can open the public landing page. The visit counter increases only while the campaign is active."
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => (!open ? setDeleteTarget(null) : undefined)}
        title={`Delete campaign "${deleteTarget?.title ?? ''}"?`}
        description={
          <div className="space-y-2">
            <p>The public landing page, its share link and its visit history will be permanently deleted. This cannot be undone.</p>
            <p className="text-xs">Your playlist on Spotify and your workspace playlist entry are not changed.</p>
          </div>
        }
        confirmLabel="Delete campaign"
        destructive
        loading={deleting}
        onConfirm={confirmDelete}
      />

      <ConfirmDialog
        open={Boolean(statusTarget)}
        onOpenChange={(open) => (!statusBusy && !open ? setStatusTarget(null) : undefined)}
        title={
          statusTarget?.status === 'active'
            ? `Activate "${statusTarget?.campaign.title}"?`
            : statusTarget?.status === 'paused'
              ? `Pause "${statusTarget?.campaign.title}"?`
              : `Mark "${statusTarget?.campaign.title}" as completed?`
        }
        description={
          statusTarget?.status === 'active'
            ? statusTarget.campaign.startDate > today
              ? `The campaign is active, but visits are only counted from its start date (${formatDateInputLabel(statusTarget.campaign.startDate)}) onward and until ${formatDateInputLabel(statusTarget.campaign.endDate)}.`
              : today > statusTarget.campaign.endDate
                ? `The end date (${formatDateInputLabel(statusTarget.campaign.endDate)}) has already passed, so the landing page will show as finished and visits will not be counted. Edit the dates first to keep it live.`
                : 'The landing page will be live and visit counting is enabled until the end date.'
            : statusTarget?.status === 'paused'
              ? 'The landing page stays online but shows as paused, and new visits are not counted while paused.'
              : 'The landing page stays online but shows as finished, and new visits are not counted.'
        }
        confirmLabel={statusTarget?.status === 'active' ? 'Activate campaign' : statusTarget?.status === 'paused' ? 'Pause campaign' : 'Mark completed'}
        destructive={statusTarget?.status === 'paused'}
        loading={statusBusy}
        onConfirm={changeStatus}
      />
    </div>
  );
}
