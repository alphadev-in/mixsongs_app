import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  ExternalLink,
  Eye,
  Megaphone,
  Music2,
  PauseCircle,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Logo } from '@/components/common/icons';
import { Badge, Button, Cover, Spinner } from '@/components/ui/primitives';
import { subscribePublicCampaign } from '@/services/campaigns';
import { trackCampaignVisit } from '@/spotify/api';
import { useUiStore } from '@/store/uiStore';
import { formatDateInputLabel, formatNumber, todayInput } from '@/lib/utils';
import { getErrorMessage } from '@/lib/errors';
import type { PublicCampaign } from '@/types/models';

type LiveState = 'live' | 'upcoming' | 'ended' | 'draft' | 'paused' | 'completed' | 'missing';

function campaignLiveState(campaign: PublicCampaign, today: string): LiveState {
  if (campaign.status === 'draft') return 'draft';
  if (campaign.status === 'paused') return 'paused';
  if (campaign.status === 'completed') return 'completed';
  if (campaign.startDate && today < campaign.startDate) return 'upcoming';
  if (campaign.endDate && today > campaign.endDate) return 'ended';
  return 'live';
}

function playlistLink(campaign: PublicCampaign): string {
  return campaign.playlistUrl || `https://open.spotify.com/playlist/${campaign.playlistId}`;
}

export function PublicCampaignPage() {
  const { slug = '' } = useParams();
  const pushToast = useUiStore((state) => state.pushToast);
  const [campaign, setCampaign] = useState<PublicCampaign | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [visitCount, setVisitCount] = useState<number | null>(null);
  const [counting, setCounting] = useState(false);
  const countedFor = useRef<string | null>(null);
  const [today, setToday] = useState(todayInput());

  // Re-render the live/ended label when the local date rolls over.
  useEffect(() => {
    const interval = window.setInterval(() => setToday(todayInput()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!slug) {
      setCampaign(null);
      setLoaded(true);
      return;
    }
    setLoaded(false);
    setError(null);
    setCampaign(null);
    countedFor.current = null;
    setVisitCount(null);
    const unsubscribe = subscribePublicCampaign(
      slug,
      (next) => {
        setCampaign(next);
        setLoaded(true);
        if (next) setVisitCount((current) => (current === null ? next.visitCount : Math.max(current, next.visitCount)));
      },
      (err) => {
        setError(getErrorMessage(err));
        setLoaded(true);
      },
    );
    return unsubscribe;
  }, [slug]);

  // Count one landing-page view per page load. The Cloud Function decides
  // whether it counts (active campaign, inside its date window, not throttled).
  useEffect(() => {
    if (!campaign || !slug) return;
    if (countedFor.current === slug) return;
    if (campaign.status !== 'active') return;
    countedFor.current = slug;
    setCounting(true);
    trackCampaignVisit(slug)
      .then((result) => {
        if (result.counted) setVisitCount((current) => Math.max(current ?? 0, result.visitCount));
      })
      .catch(() => {
        // Visit tracking is best-effort and must never break the landing page.
      })
      .finally(() => setCounting(false));
  }, [campaign, slug]);

  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: campaign?.title ?? 'MixSongs campaign', url });
        return;
      }
      await navigator.clipboard.writeText(url);
      pushToast({ title: 'Link copied', description: url, variant: 'success' });
    } catch {
      // User cancelled the share sheet, or clipboard access was denied.
    }
  };

  if (!loaded) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Spinner label="Loading campaign…" />
      </div>
    );
  }

  if (error && !campaign) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <PublicHeader />
        <main className="flex flex-1 items-center justify-center px-5 py-16">
          <div className="w-full max-w-md rounded-3xl border border-destructive/25 bg-destructive/5 p-8 text-center">
            <Megaphone className="mx-auto h-8 w-8 text-destructive" aria-hidden />
            <h1 className="mt-4 font-display text-2xl font-bold text-foreground">This campaign could not be loaded</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{error}</p>
            <Button variant="outline" className="mt-6" onClick={() => window.location.reload()}>
              <RefreshCw className="h-4 w-4" /> Try again
            </Button>
          </div>
        </main>
        <PublicFooter />
      </div>
    );
  }

  if (!campaign) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <PublicHeader />
        <main className="flex flex-1 items-center justify-center px-5 py-16">
          <div className="w-full max-w-md text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-elevated text-muted">
              <Music2 className="h-7 w-7" aria-hidden />
            </div>
            <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">404 · Campaign not found</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground">This link isn't live</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              The campaign may have been removed, or the link was mistyped. Check the address with whoever shared it with you.
            </p>
            <Link to="/" className="mt-7 inline-flex">
              <Button variant="outline"><ArrowRight className="h-4 w-4 rotate-180" /> Go to MixSongs</Button>
            </Link>
          </div>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const state = campaignLiveState(campaign, today);
  const art = campaign.coverImageUrl || campaign.playlistImage || null;
  const link = playlistLink(campaign);

  // Drafts are never publicly promoted: no playlist link, no visit counter.
  if (state === 'draft') {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <PublicHeader />
        <main className="flex flex-1 items-center justify-center px-5 py-16">
          <div className="w-full max-w-lg text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500 dark:text-amber-300">
              <Sparkles className="h-7 w-7" aria-hidden />
            </div>
            <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Campaign preview</p>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground">This campaign isn't live yet</h1>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              The organizer is still preparing <span className="font-medium text-foreground">“{campaign.title}”</span>. Check back soon, or ask them to share the link once the campaign is active.
            </p>
            <Link to="/" className="mt-7 inline-flex">
              <Button variant="outline">Explore MixSongs <ArrowRight className="h-4 w-4" /></Button>
            </Link>
          </div>
        </main>
        <PublicFooter />
      </div>
    );
  }

  const badge =
    state === 'live' ? (
      <Badge tone="green" className="bg-primary/15"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-primary" /> Live now</Badge>
    ) : state === 'upcoming' ? (
      <Badge tone="blue"><CalendarDays className="h-3 w-3" /> Starts {formatDateInputLabel(campaign.startDate)}</Badge>
    ) : state === 'ended' ? (
      <Badge tone="neutral"><CalendarDays className="h-3 w-3" /> Finished {formatDateInputLabel(campaign.endDate)}</Badge>
    ) : state === 'paused' ? (
      <Badge tone="amber"><PauseCircle className="h-3 w-3" /> Paused</Badge>
    ) : (
      <Badge tone="blue"><Sparkles className="h-3 w-3" /> Completed</Badge>
    );

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <PublicHeader />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border">
          <div className="pointer-events-none absolute inset-0" aria-hidden>
            {art ? (
              <img src={art} alt="" className="h-full w-full scale-110 object-cover opacity-25 blur-2xl" referrerPolicy="no-referrer" />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-primary/25 via-background to-background" />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-background/40 via-background/70 to-background" />
          </div>
          <div className="container relative py-12 sm:py-16 lg:py-20">
            <div className="grid items-center gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
                    <Radio className="h-3 w-3" /> Playlist campaign
                  </span>
                  {badge}
                </div>
                <h1 className="mt-5 font-display text-4xl font-bold leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
                  {campaign.title}
                </h1>
                {campaign.description ? (
                  <p className="mt-5 max-w-xl whitespace-pre-line text-base leading-relaxed text-muted sm:text-lg">{campaign.description}</p>
                ) : (
                  <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                    A hand-picked playlist shared by {campaign.ownerName || 'a MixSongs curator'}. Press play on Spotify and follow along.
                  </p>
                )}

                <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <a href={link} target="_blank" rel="noreferrer" className="inline-flex">
                    <Button size="lg" className="w-full bg-[#1DB954] text-black hover:bg-[#1ed760] sm:w-auto">
                      <Music2 className="h-5 w-5" /> Open playlist on Spotify <ExternalLink className="h-4 w-4" />
                    </Button>
                  </a>
                  {typeof navigator !== 'undefined' && 'share' in navigator ? (
                    <Button variant="outline" size="lg" onClick={() => void share()}>
                      Share this page
                    </Button>
                  ) : null}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted">
                  {campaign.ownerName ? (
                    <span>
                      Curated by <span className="font-semibold text-foreground">{campaign.ownerName}</span>
                    </span>
                  ) : null}
                  {campaign.startDate || campaign.endDate ? (
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {formatDateInputLabel(campaign.startDate)} – {formatDateInputLabel(campaign.endDate)}
                    </span>
                  ) : null}
                </div>
              </div>

              {/* Playlist card */}
              <div className="relative mx-auto w-full max-w-md">
                <div className="absolute -inset-4 rounded-[2rem] bg-primary/10 blur-2xl" aria-hidden />
                <div className="surface relative overflow-hidden rounded-3xl p-5 shadow-lift sm:p-6">
                  <div className="relative overflow-hidden rounded-2xl">
                    {art ? (
                      <img src={art} alt={`${campaign.playlistName || campaign.title} artwork`} className="aspect-square w-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <Cover src={null} name={campaign.playlistName || campaign.title} rounded="rounded-none" className="aspect-square w-full text-4xl" />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent" />
                    <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
                      <span className="rounded-full bg-black/55 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur">Spotify playlist</span>
                      <span className="rounded-full bg-[#1DB954] px-3 py-1 text-[11px] font-bold text-black">Playlist</span>
                    </div>
                  </div>
                  <div className="mt-4">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">Now playing</p>
                    <h2 className="mt-1 truncate font-display text-xl font-bold text-foreground">{campaign.playlistName || 'Featured playlist'}</h2>
                  </div>
                  <a href={link} target="_blank" rel="noreferrer" className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#1DB954] text-sm font-bold text-black transition hover:bg-[#1ed760]">
                    <Music2 className="h-4 w-4" /> Listen on Spotify <ExternalLink className="h-4 w-4" />
                  </a>
                  <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-4 text-xs text-muted">
                    <span className="inline-flex items-center gap-1.5">
                      <Eye className="h-3.5 w-3.5" />
                      {counting ? 'Counting visit…' : `${formatNumber(visitCount ?? campaign.visitCount)} landing-page ${(visitCount ?? campaign.visitCount) === 1 ? 'view' : 'views'}`}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[11px]">
                      <ShieldCheck className="h-3.5 w-3.5 text-primary" /> Counted by MixSongs
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Status notice when not currently live */}
        {state !== 'live' ? (
          <section className="container -mt-2 pt-8">
            <div className="flex flex-col items-start gap-3 rounded-2xl border border-border bg-card p-5 sm:flex-row sm:items-center">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-elevated text-primary">
                {state === 'upcoming' ? <CalendarDays className="h-5 w-5" /> : state === 'paused' ? <PauseCircle className="h-5 w-5" /> : <Sparkles className="h-5 w-5" />}
              </div>
              <div className="flex-1">
                <p className="font-display text-base font-semibold text-foreground">
                  {state === 'upcoming'
                    ? `This campaign starts on ${formatDateInputLabel(campaign.startDate)}`
                    : state === 'ended'
                      ? `This campaign ended on ${formatDateInputLabel(campaign.endDate)}`
                      : state === 'paused'
                        ? 'This campaign is taking a short break'
                        : 'This campaign has wrapped up'}
                </p>
                <p className="mt-0.5 text-sm text-muted">
                  The playlist is still available on Spotify. {state === 'upcoming' ? 'Check back when the campaign goes live.' : 'Thanks for stopping by.'}
                </p>
              </div>
              <a href={link} target="_blank" rel="noreferrer" className="inline-flex">
                <Button variant="outline" size="sm">Open playlist <ExternalLink className="h-3.5 w-3.5" /></Button>
              </a>
            </div>
          </section>
        ) : null}

        {/* How it works / honesty note */}
        <section className="container py-12 sm:py-16">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="surface p-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><Music2 className="h-4 w-4" /></div>
              <h3 className="mt-3 font-display text-base font-semibold text-foreground">Listen on Spotify</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Press play on the playlist above. You'll be taken straight to Spotify to listen, follow or share it from your own account.
              </p>
            </div>
            <div className="surface p-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-4 w-4" /></div>
              <h3 className="mt-3 font-display text-base font-semibold text-foreground">Honest numbers</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                Views shown here count opens of this MixSongs landing page while the campaign is active. They are not Spotify streams, listeners or follows — MixSongs never estimates those.
              </p>
            </div>
            <div className="surface p-5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary"><Megaphone className="h-4 w-4" /></div>
              <h3 className="mt-3 font-display text-base font-semibold text-foreground">Made with MixSongs</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">
                This page was published by a MixSongs user to promote their playlist. MixSongs is an independent tool and is not affiliated with or endorsed by Spotify.
              </p>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}

function PublicHeader() {
  return (
    <header className="border-b border-border/70">
      <div className="container flex h-16 items-center justify-between gap-3">
        <Link to="/" className="focus-ring rounded-lg" aria-label="MixSongs home">
          <Logo />
        </Link>
        <div className="flex items-center gap-2">
          <Link to="/login" className="hidden sm:inline-flex">
            <Button variant="ghost" size="sm">Sign in</Button>
          </Link>
          <Link to="/register">
            <Button size="sm">Create your workspace</Button>
          </Link>
        </div>
      </div>
    </header>
  );
}

function PublicFooter() {
  return (
    <footer className="border-t border-border py-8">
      <div className="container flex flex-col items-center justify-between gap-3 text-center text-xs text-muted sm:flex-row sm:text-left">
        <p>MixSongs · Playlist campaigns for artists, DJs, labels and managers.</p>
        <p>Not affiliated with or endorsed by Spotify. Spotify is a trademark of Spotify AB.</p>
      </div>
    </footer>
  );
}
