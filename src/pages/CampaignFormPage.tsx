import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  Megaphone,
  Save,
  Share2,
  Trash2,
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
  Cover,
  EmptyState,
  ErrorState,
  Field,
  InlineError,
  Input,
  PageHeader,
  Select,
  Skeleton,
  Textarea,
} from '@/components/ui/primitives';
import { ShareDialog } from '@/components/campaigns/ShareDialog';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { createCampaign, updateCampaign, type CampaignDraft } from '@/services/campaigns';
import { uploadCampaignCover, deleteCampaignCover } from '@/services/storage';
import { fetchMyPlaylists } from '@/services/spotifyOps';
import { logActivity } from '@/services/activity';
import { CAMPAIGN_STATUSES, CAMPAIGN_STATUS_META } from '@/lib/constants';
import { getErrorMessage } from '@/lib/errors';
import { addDaysInput, cn, formatDateInputLabel, todayInput, copyTextToClipboard } from '@/lib/utils';
import type { CampaignStatus } from '@/types/models';

interface PlaylistOption {
  id: string;
  name: string;
  image: string | null;
  url: string;
  owned: boolean;
  inWorkspace: boolean;
}

const CHANNEL_PRESETS = ['Instagram', 'TikTok', 'X / Twitter', 'YouTube', 'Email newsletter', 'Discord', 'WhatsApp', 'Press / Blog', 'Radio', 'In-person event'];

export function CampaignFormPage() {
  const { campaignId } = useParams();
  const isEdit = Boolean(campaignId);
  const navigate = useNavigate();
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const profile = useAuthStore((state) => state.profile);
  const connected = useAuthStore((state) => state.connection.connected);
  const workspacePlaylists = useWorkspaceStore((state) => state.playlists.data);
  const campaigns = useWorkspaceStore((state) => state.campaigns);
  const { success, error: toastError } = useToast();

  const existing = isEdit ? campaigns.data.find((campaign) => campaign.id === campaignId) : undefined;

  const spotifyQuery = useQuery({
    queryKey: ['spotify', 'myPlaylists', 'campaign', uid],
    queryFn: () => fetchMyPlaylists(50, 0),
    enabled: Boolean(uid) && connected && !isEdit,
    staleTime: 60_000,
  });

  const options = useMemo<PlaylistOption[]>(() => {
    const map = new Map<string, PlaylistOption>();
    for (const playlist of workspacePlaylists) {
      map.set(playlist.spotifyPlaylistId, {
        id: playlist.spotifyPlaylistId,
        name: playlist.name,
        image: playlist.coverImage,
        url: `https://open.spotify.com/playlist/${playlist.spotifyPlaylistId}`,
        owned: playlist.isOwned,
        inWorkspace: true,
      });
    }
    for (const playlist of spotifyQuery.data?.items ?? []) {
      if (map.has(playlist.id)) continue;
      map.set(playlist.id, {
        id: playlist.id,
        name: playlist.name,
        image: playlist.coverImage,
        url: playlist.externalUrl,
        owned: playlist.isOwned,
        inWorkspace: false,
      });
    }
    if (existing && existing.playlistId && !map.has(existing.playlistId)) {
      map.set(existing.playlistId, {
        id: existing.playlistId,
        name: existing.playlistName || 'Current playlist',
        image: existing.playlistImage,
        url: existing.playlistUrl ?? `https://open.spotify.com/playlist/${existing.playlistId}`,
        owned: false,
        inWorkspace: false,
      });
    }
    return [...map.values()];
  }, [workspacePlaylists, spotifyQuery.data, existing]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [playlistId, setPlaylistId] = useState('');
  const [startDate, setStartDate] = useState(todayInput());
  const [endDate, setEndDate] = useState(addDaysInput(14));
  const [status, setStatus] = useState<CampaignStatus>('draft');
  const [channels, setChannels] = useState<string[]>([]);
  const [channelInput, setChannelInput] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const storageKey = useRef<string>(campaignId ?? (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `new-${Date.now()}`));

  useEffect(() => {
    if (!isEdit || !existing || initialized) return;
    setTitle(existing.title);
    setDescription(existing.description);
    setPlaylistId(existing.playlistId);
    setStartDate(existing.startDate);
    setEndDate(existing.endDate);
    setStatus(existing.status);
    setChannels(existing.channels);
    setCoverImageUrl(existing.coverImageUrl);
    setInitialized(true);
  }, [isEdit, existing, initialized]);

  const selectedOption = options.find((option) => option.id === playlistId) ?? null;

  const toggleChannel = (channel: string) => {
    setChannels((current) => (current.includes(channel) ? current.filter((item) => item !== channel) : current.length >= 10 ? current : [...current, channel]));
  };

  const addCustomChannel = () => {
    const value = channelInput.trim();
    if (!value) return;
    if (!channels.includes(value) && channels.length < 10) setChannels((current) => [...current, value]);
    setChannelInput('');
  };

  const onPickCover = async (file: File | null | undefined) => {
    if (!file || !uid) return;
    setUploading(true);
    setFormError(null);
    try {
      const previous = coverImageUrl;
      const url = await uploadCampaignCover(uid, storageKey.current, file);
      setCoverImageUrl(url);
      if (previous && previous !== url) void deleteCampaignCover(uid, previous);
      success('Cover uploaded', 'Save the campaign to publish it.');
    } catch (err) {
      toastError('Could not upload cover', getErrorMessage(err));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!uid) return;
    setFormError(null);
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Give the campaign a title.');
      return;
    }
    if (trimmedTitle.length > 140) {
      setFormError('Campaign titles can be up to 140 characters.');
      return;
    }
    if (!playlistId) {
      setFormError('Choose the playlist this campaign promotes.');
      return;
    }
    if (!startDate || !endDate) {
      setFormError('Choose a start and end date.');
      return;
    }
    if (startDate > endDate) {
      setFormError('The end date must be on or after the start date.');
      return;
    }
    if (description.length > 2000) {
      setFormError('Descriptions can be up to 2,000 characters.');
      return;
    }

    const option = selectedOption ?? options.find((item) => item.id === playlistId);
    const draft: CampaignDraft = {
      title: trimmedTitle,
      description: description.trim(),
      playlistId,
      playlistName: option?.name ?? existing?.playlistName ?? '',
      playlistImage: option?.image ?? existing?.playlistImage ?? null,
      playlistUrl: option?.url ?? existing?.playlistUrl ?? `https://open.spotify.com/playlist/${playlistId}`,
      coverImageUrl,
      status,
      startDate,
      endDate,
      channels: channels.slice(0, 10),
    };

    setSaving(true);
    try {
      if (isEdit && existing) {
        await updateCampaign(uid, existing.id, { ...draft, slug: existing.slug });
        await logActivity(uid, {
          action: 'campaign.updated',
          category: 'campaign',
          title: `Updated campaign "${trimmedTitle}"`,
          description: `Status: ${CAMPAIGN_STATUS_META[status].label.toLowerCase()} · ${formatDateInputLabel(startDate)} – ${formatDateInputLabel(endDate)}.`,
          entityId: existing.id,
          entityType: 'campaign',
          metadata: { status },
        });
        success('Campaign updated', `"${trimmedTitle}" was saved.`);
        navigate('/campaigns');
      } else {
        const ownerName = profile?.name || profile?.email || 'MixSongs user';
        const created = await createCampaign(uid, ownerName, draft);
        await logActivity(uid, {
          action: 'campaign.created',
          category: 'campaign',
          title: `Created campaign "${trimmedTitle}"`,
          description: `Landing page at /c/${created.slug} · status ${CAMPAIGN_STATUS_META[status].label.toLowerCase()}.`,
          entityId: created.id,
          entityType: 'campaign',
          metadata: { slug: created.slug, status },
        });
        success('Campaign created', status === 'active' ? 'Your landing page is active and ready to share.' : 'Your landing page is saved. Activate the campaign to start counting visits.');
        navigate('/campaigns');
      }
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (isEdit && campaigns.loaded && !existing) {
    return (
      <div className="mx-auto max-w-3xl">
        <Link to="/campaigns" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to campaigns
        </Link>
        <EmptyState
          icon={Megaphone}
          title="Campaign not found"
          description="This campaign does not exist in your workspace, or it was deleted."
          action={<Link to="/campaigns"><Button>Back to campaigns</Button></Link>}
        />
      </div>
    );
  }

  if (isEdit && !campaigns.loaded) {
    return (
      <div className="mx-auto max-w-3xl">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="mt-4 h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (isEdit && campaigns.error) {
    return <ErrorState error={new Error(campaigns.error)} />;
  }

  const shareUrl = existing ? `${window.location.origin}/c/${existing.slug}` : '';

  const copyShare = async () => {
    if (!shareUrl) return;
    const ok = await copyTextToClipboard(shareUrl);
    if (!ok) {
      setShareOpen(true);
      return;
    }
    setCopied(true);
    success('Link copied', shareUrl);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="mx-auto max-w-5xl">
      <Link to="/campaigns" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to campaigns
      </Link>
      <PageHeader
        eyebrow="Campaigns"
        title={isEdit ? 'Edit campaign' : 'New campaign'}
        description={
          isEdit
            ? 'Update the landing page content, dates and status. Visit counts are managed automatically by MixSongs while the campaign is active.'
            : 'Create a public landing page for a playlist. Share the link or QR code and count real landing-page visits — not Spotify streams.'
        }
      />

      <form onSubmit={onSubmit} noValidate className="grid gap-5 xl:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Landing page content</CardTitle>
                <CardDescription>What visitors see on the public campaign page.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {formError ? <InlineError error={new Error(formError)} /> : null}
              <Field label="Campaign title" htmlFor="campaign-title" required hint={`${title.length}/140 characters`}>
                <Input id="campaign-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={140} placeholder="e.g. Midnight Drive — Out Now" autoFocus={!isEdit} />
              </Field>
              <Field label="Description" htmlFor="campaign-description" hint={`${description.length}/2,000 characters · optional`}>
                <Textarea
                  id="campaign-description"
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={2000}
                  rows={5}
                  placeholder="Tell listeners what this playlist is about and why they should press play."
                />
              </Field>
              <Field
                label="Promoted playlist"
                htmlFor="campaign-playlist"
                required
                hint={
                  isEdit
                    ? 'The linked playlist. Changing it updates the button on the landing page.'
                    : workspacePlaylists.length === 0
                      ? 'No playlists synced to your workspace yet — sync one from My Playlists first, or choose a Spotify playlist below when connected.'
                      : 'Pick from your workspace playlists (and your Spotify library when connected).'
                }
              >
                {options.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-background/30 p-3 text-xs leading-relaxed text-muted">
                    No playlists available.{' '}
                    <Link to="/playlists" className="font-medium text-primary hover:underline">Sync a playlist to your workspace</Link>{' '}
                    first so it can be linked to a campaign.
                  </div>
                ) : (
                  <Select id="campaign-playlist" value={playlistId} onChange={(event) => setPlaylistId(event.target.value)}>
                    <option value="">Choose a playlist…</option>
                    {options.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}{option.owned ? ' (owned)' : ''}{option.inWorkspace ? ' · workspace' : ''}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Schedule & status</CardTitle>
                <CardDescription>Visits are counted only while the campaign is active and today is inside the date window.</CardDescription>
              </div>
              <CalendarDays className="h-4 w-4 text-muted" aria-hidden />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Start date" htmlFor="campaign-start" required>
                  <Input id="campaign-start" type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
                </Field>
                <Field label="End date" htmlFor="campaign-end" required>
                  <Input id="campaign-end" type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} min={startDate || undefined} />
                </Field>
              </div>
              {startDate && endDate && startDate > endDate ? (
                <p className="text-xs font-medium text-destructive">The end date must be on or after the start date.</p>
              ) : null}
              <Field label="Status" htmlFor="campaign-status" hint={
                status === 'active'
                  ? 'Active: the landing page is live and visits are counted inside the date window.'
                  : status === 'draft'
                    ? 'Draft: the landing page tells visitors the campaign is not live yet, and visits are not counted.'
                    : status === 'paused'
                      ? 'Paused: the page stays online but shows as paused; visits are not counted.'
                      : 'Completed: the page stays online and shows as finished; visits are not counted.'
              }>
                <Select id="campaign-status" value={status} onChange={(event) => setStatus(event.target.value as CampaignStatus)}>
                  {CAMPAIGN_STATUSES.map((value) => (
                    <option key={value} value={value}>{CAMPAIGN_STATUS_META[value].label}</option>
                  ))}
                </Select>
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Promotion channels</CardTitle>
                <CardDescription>Optional notes for your team about where this campaign runs (up to 10).</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {CHANNEL_PRESETS.map((channel) => {
                  const active = channels.includes(channel);
                  return (
                    <button
                      key={channel}
                      type="button"
                      onClick={() => toggleChannel(channel)}
                      aria-pressed={active}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition',
                        active ? 'border-primary/40 bg-primary/15 text-primary' : 'border-border bg-background/40 text-muted hover:border-primary/30 hover:text-foreground',
                      )}
                    >
                      {active ? <Check className="h-3 w-3" /> : null} {channel}
                    </button>
                  );
                })}
              </div>
              {channels.filter((channel) => !CHANNEL_PRESETS.includes(channel)).length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {channels.filter((channel) => !CHANNEL_PRESETS.includes(channel)).map((channel) => (
                    <span key={channel} className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 py-1 pl-2.5 pr-1 text-xs font-medium text-primary">
                      {channel}
                      <button type="button" onClick={() => toggleChannel(channel)} className="rounded-full p-0.5 hover:bg-primary/20" aria-label={`Remove ${channel}`}>
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : null}
              <div className="flex gap-2">
                <Input
                  value={channelInput}
                  onChange={(event) => setChannelInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault();
                      addCustomChannel();
                    }
                  }}
                  maxLength={40}
                  placeholder="Add a custom channel…"
                  aria-label="Custom channel"
                />
                <Button variant="outline" size="sm" onClick={addCustomChannel} disabled={!channelInput.trim() || channels.length >= 10}>Add</Button>
              </div>
              <p className="text-[11px] text-muted">{channels.length}/10 channels selected. Channels are for your own reference; MixSongs does not post to them.</p>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Cover image</CardTitle>
                <CardDescription>Optional banner for the landing page and share cards.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <div className="relative overflow-hidden rounded-2xl border border-border bg-background/40">
                {coverImageUrl ? (
                  <img src={coverImageUrl} alt="Campaign cover preview" className="aspect-[16/9] w-full object-cover" />
                ) : selectedOption?.image ? (
                  <>
                    <img src={selectedOption.image} alt="Playlist cover preview" className="aspect-[16/9] w-full object-cover opacity-70" />
                    <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-white">
                      Playlist art preview
                    </span>
                  </>
                ) : (
                  <div className="flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-primary/20 via-card to-card text-muted">
                    <ImagePlus className="h-7 w-7" aria-hidden />
                    <span className="text-xs">No cover image yet</span>
                  </div>
                )}
                {uploading ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-black/60 text-white">
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Uploading cover…
                  </div>
                ) : null}
              </div>
              <input
                ref={fileInputRef}
                id="campaign-cover-file"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                onChange={(event) => void onPickCover(event.target.files?.[0])}
              />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" loading={uploading} onClick={() => fileInputRef.current?.click()} disabled={!uid}>
                  {!uploading ? <ImagePlus className="h-3.5 w-3.5" /> : null} {coverImageUrl ? 'Replace cover' : 'Upload cover'}
                </Button>
                {coverImageUrl ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => setCoverImageUrl(null)}>
                    <Trash2 className="h-3.5 w-3.5" /> Remove cover
                  </Button>
                ) : null}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-muted">
                JPEG, PNG or WebP up to 2 MB. If no custom cover is set, the landing page uses the playlist's Spotify artwork. Removing a cover keeps the previously uploaded file in storage unless you save.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Landing page preview</CardTitle>
                <CardDescription>The public page is published at /c/&#123;slug&#125;.</CardDescription>
              </div>
              <Badge tone={CAMPAIGN_STATUS_META[status].tone}>{CAMPAIGN_STATUS_META[status].label}</Badge>
            </CardHeader>
            <CardContent>
              <div className="overflow-hidden rounded-2xl border border-border bg-background">
                <div className="relative h-28 w-full">
                  {coverImageUrl || selectedOption?.image ? (
                    <img src={coverImageUrl || selectedOption?.image || ''} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="h-full w-full bg-gradient-to-br from-primary/30 via-card to-card" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" />
                </div>
                <div className="px-4 pb-4">
                  <div className="-mt-8 flex items-end gap-3">
                    <Cover src={selectedOption?.image} name={selectedOption?.name || 'Playlist'} className="h-16 w-16 rounded-xl border-2 border-background" />
                    <Badge tone="green" className="mb-1">MixSongs campaign</Badge>
                  </div>
                  <h3 className="mt-3 font-display text-lg font-bold leading-snug text-foreground">{title.trim() || 'Your campaign title'}</h3>
                  <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-muted">
                    {description.trim() || 'Your campaign description will appear here. Tell listeners what makes this playlist special and invite them to press play.'}
                  </p>
                  <div className="mt-3 rounded-xl border border-border bg-card/70 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Promoting playlist</p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-foreground">{selectedOption?.name ?? 'Choose a playlist'}</p>
                  </div>
                  <div className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-xl bg-[#1DB954] text-sm font-semibold text-black">
                    Open playlist on Spotify
                  </div>
                  <p className="mt-2 text-center text-[10px] text-muted">Landing-page views are counted by MixSongs, not Spotify</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {isEdit && existing ? (
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Share this campaign</CardTitle>
                  <CardDescription>The link stays the same when you edit the campaign.</CardDescription>
                </div>
                <Share2 className="h-4 w-4 text-primary" aria-hidden />
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center gap-2 rounded-xl border border-border bg-background/40 p-1.5 pl-3">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground/90">{shareUrl}</span>
                  <Button type="button" size="sm" variant={copied ? 'outline' : 'primary'} onClick={() => void copyShare()}>
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" onClick={() => setShareOpen(true)}><Share2 className="h-3.5 w-3.5" /> QR code & share</Button>
                  <Link to={`/c/${existing.slug}`} target="_blank" rel="noreferrer">
                    <Button type="button" variant="ghost" size="sm"><ExternalLink className="h-3.5 w-3.5" /> Open landing page</Button>
                  </Link>
                </div>
                <p className="text-xs text-muted">
                  <span className="font-semibold text-foreground">{existing.visitCount}</span> landing-page {existing.visitCount === 1 ? 'visit' : 'visits'} so far. These are page views counted by MixSongs while the campaign is active — not Spotify streams.
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="rounded-2xl border border-border bg-card/60 p-4 text-xs leading-relaxed text-muted">
              <p className="font-semibold text-foreground">How visit counting works</p>
              <p className="mt-1">
                After saving, your campaign gets a unique public link like <span className="font-mono text-foreground/80">/c/your-title-ab12c</span> and a QR code. MixSongs increments the visit counter once per visitor every 15 minutes while the campaign is active and today is between the start and end dates. Drafts, paused and completed campaigns never count visits.
              </p>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link to="/campaigns"><Button type="button" variant="outline" className="w-full sm:w-auto">Cancel</Button></Link>
            <Button type="submit" loading={saving} disabled={uploading} className="w-full sm:w-auto">
              {!saving ? (isEdit ? <Save className="h-4 w-4" /> : <Megaphone className="h-4 w-4" />) : null}
              {isEdit ? 'Save changes' : 'Create campaign'}
            </Button>
          </div>
        </div>
      </form>

      {existing ? (
        <ShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          url={shareUrl}
          title={`Share "${existing.title}"`}
          description="Anyone with this link or QR code can open the public landing page."
        />
      ) : null}
    </div>
  );
}
