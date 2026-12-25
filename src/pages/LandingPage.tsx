import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  History,
  ListMusic,
  Megaphone,
  Music2,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Wand2,
} from 'lucide-react';
import { Logo } from '@/components/common/icons';
import { Button } from '@/components/ui/primitives';
import { useAuthStore } from '@/store/authStore';
import { APP_TAGLINE } from '@/lib/constants';

const FEATURES = [
  {
    icon: ListMusic,
    title: 'Playlist operations',
    description: 'Browse, create, edit, reorder, dedupe and sync your Spotify playlists. Drag to reorder, search inside tracks, and clean duplicates in one pass.',
  },
  {
    icon: Users,
    title: 'Artist manager',
    description: 'Track the artists you work with, link them to playlists, and explore their releases straight from Spotify.',
  },
  {
    icon: Music2,
    title: 'Track library',
    description: 'Save tracks from any playlist or Spotify search into your own workspace library, then push them into playlists when the moment is right.',
  },
  {
    icon: Wand2,
    title: 'Smart playlist builder',
    description: 'Blend playlists, artists and saved tracks with filters for year, genre, popularity and more. Merge, split and save reusable templates.',
  },
  {
    icon: Megaphone,
    title: 'Campaign landing pages',
    description: 'Give every playlist push its own public landing page with a shareable link, QR code and honest landing-page visit counts.',
  },
  {
    icon: BarChart3,
    title: 'Workspace analytics',
    description: 'See what you added, removed and promoted over time. Every figure is computed from your own workspace data — never invented.',
  },
  {
    icon: Upload,
    title: 'Import & export',
    description: 'Import a playlist by link, resolve CSV or JSON track lists, and export playlists, tracks, artists and workspace data anytime.',
  },
  {
    icon: History,
    title: 'Activity history',
    description: 'A chronological, filterable log of everything that happened in your workspace, with CSV export.',
  },
  {
    icon: ShieldCheck,
    title: 'Server-side Spotify tokens',
    description: 'OAuth runs with PKCE in your browser, then tokens are exchanged and refreshed inside Cloud Functions. The browser never holds a refresh token.',
  },
];

const STEPS = [
  {
    step: '01',
    title: 'Create your workspace',
    description: 'Sign up with email or Google. Your MixSongs workspace is private to your account by default.',
  },
  {
    step: '02',
    title: 'Connect Spotify securely',
    description: 'Authorize the exact scopes MixSongs needs. Tokens are exchanged and refreshed server-side, never in the browser.',
  },
  {
    step: '03',
    title: 'Manage, build and promote',
    description: 'Organize playlists, manage artists, build smart playlists and share campaign landing pages — with real data at every step.',
  },
];

export function LandingPage() {
  const user = useAuthStore((state) => state.user);
  const initializing = useAuthStore((state) => state.initializing);

  return (
    <div className="min-h-screen overflow-x-hidden bg-background">
      <header className="glass sticky top-0 z-40 border-b border-border/60">
        <div className="container flex h-16 items-center justify-between">
          <Link to="/" aria-label="MixSongs home" className="focus-ring rounded-lg">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted md:flex" aria-label="Landing navigation">
            <a href="#features" className="transition hover:text-foreground">Features</a>
            <a href="#how-it-works" className="transition hover:text-foreground">How it works</a>
            <a href="#spotify-notes" className="transition hover:text-foreground">Spotify API notes</a>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <Link to="/dashboard">
                <Button size="sm">Open dashboard <ArrowRight className="h-4 w-4" /></Button>
              </Link>
            ) : (
              <>
                <Link to="/login" className="hidden sm:block">
                  <Button variant="ghost" size="sm">Sign in</Button>
                </Link>
                <Link to="/register">
                  <Button size="sm">Get started free</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div className="pointer-events-none absolute inset-0 bg-grid [mask-image:radial-gradient(ellipse_at_top,black,transparent_72%)]" aria-hidden />
          <div className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[820px] -translate-x-1/2 rounded-full bg-primary/20 blur-[140px]" aria-hidden />
          <div className="container relative grid items-center gap-14 py-16 lg:grid-cols-[1.05fr_0.95fr] lg:py-24">
            <div className="animate-fade-up">
              <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary">
                <span className="flex h-4 items-end gap-[3px]" aria-hidden>
                  <span className="w-[3px] rounded-full bg-primary animate-eq-bar [animation-delay:0ms]" style={{ height: '100%' }} />
                  <span className="w-[3px] rounded-full bg-primary animate-eq-bar [animation-delay:150ms]" style={{ height: '100%' }} />
                  <span className="w-[3px] rounded-full bg-primary animate-eq-bar [animation-delay:300ms]" style={{ height: '100%' }} />
                </span>
                Spotify playlist operations for music teams
              </span>
              <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-foreground sm:text-5xl lg:text-6xl">
                Your music.<br />
                Your playlists.<br />
                <span className="text-gradient">Your control.</span>
              </h1>
              <p className="mt-6 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                MixSongs is the playlist workspace for artists, DJs, producers, labels and managers. Organize Spotify playlists,
                manage artists, build smart playlists and run campaign landing pages — without spreadsheets or guesswork.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to={user ? '/dashboard' : '/register'}>
                  <Button size="lg" className="shadow-glow">
                    {user ? 'Open your dashboard' : 'Start free'} <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <a href="#how-it-works">
                  <Button variant="outline" size="lg">See how it works</Button>
                </a>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
                {['No Spotify password access', 'Tokens stored server-side', 'Honest, workspace-based analytics'].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden /> {item}
                  </li>
                ))}
              </ul>
            </div>

            {/* Product preview illustration */}
            <div className="relative animate-fade-up [animation-delay:120ms]" aria-label="Illustrative product preview">
              <div className="absolute -inset-6 rounded-[2.5rem] bg-gradient-to-tr from-primary/20 via-transparent to-sky-400/10 blur-2xl" aria-hidden />
              <div className="surface relative overflow-hidden p-4 sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-destructive/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
                    <span className="h-2.5 w-2.5 rounded-full bg-primary/70" />
                  </div>
                  <span className="rounded-full border border-border bg-elevated px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                    Illustrative preview
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-3">
                  {[
                    { label: 'Workspace playlists', value: '12', icon: ListMusic },
                    { label: 'Managed artists', value: '8', icon: Users },
                    { label: 'Campaign visits', value: '1,284', icon: Megaphone },
                  ].map((item) => (
                    <div key={item.label} className="rounded-xl border border-border bg-elevated/60 p-3">
                      <item.icon className="h-4 w-4 text-primary" aria-hidden />
                      <p className="tabular mt-2 font-display text-xl font-bold text-foreground">{item.value}</p>
                      <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted">{item.label}</p>
                    </div>
                  ))}
                </div>

                <div className="mt-4 rounded-xl border border-border bg-background/60 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-semibold text-foreground">Activity — last 14 days</p>
                    <span className="text-[10px] text-muted">Sample data</span>
                  </div>
                  <div className="mt-4 flex h-24 items-end gap-1.5" aria-hidden>
                    {[35, 52, 44, 68, 58, 80, 62, 74, 90, 66, 84, 72, 95, 78].map((height, index) => (
                      <div
                        key={index}
                        className="flex-1 rounded-t-md bg-gradient-to-t from-primary/30 to-primary"
                        style={{ height: `${height}%` }}
                      />
                    ))}
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  {[
                    { name: 'Midnight Drive', meta: '48 tracks · Owned', tone: 'bg-primary/15 text-primary', label: 'Synced' },
                    { name: 'Label Priority — Q1', meta: '31 tracks · Collaborative', tone: 'bg-sky-500/15 text-sky-500 dark:text-sky-300', label: 'Campaign live' },
                    { name: 'Festival Warm-ups', meta: '76 tracks · Owned', tone: 'bg-violet-500/15 text-violet-500 dark:text-violet-300', label: 'Smart build' },
                  ].map((row, index) => (
                    <div key={row.name} className="flex items-center gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
                      <div className={`flex h-9 w-9 items-center justify-center rounded-lg ${index === 0 ? 'bg-gradient-to-br from-emerald-500 to-teal-800' : index === 1 ? 'bg-gradient-to-br from-sky-500 to-indigo-900' : 'bg-gradient-to-br from-violet-500 to-fuchsia-900'}`}>
                        <Music2 className="h-4 w-4 text-white/80" aria-hidden />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{row.name}</p>
                        <p className="truncate text-[11px] text-muted">{row.meta}</p>
                      </div>
                      <span className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline ${row.tone}`}>{row.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="border-t border-border/60 py-20">
          <div className="container">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Everything in one workspace</p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Built for the way music teams actually work
              </h2>
              <p className="mt-4 text-muted">
                Every feature maps to real Spotify Web API capabilities and real data in your MixSongs workspace. No fake
                dashboards, no placeholder buttons.
              </p>
            </div>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div key={feature.title} className="surface surface-hover p-5">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <feature.icon className="h-5 w-5" aria-hidden />
                  </div>
                  <h3 className="mt-4 font-display text-base font-semibold text-foreground">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{feature.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section id="how-it-works" className="border-t border-border/60 bg-card/30 py-20">
          <div className="container">
            <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">How it works</p>
                <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                  From sign-up to your first smart playlist in minutes
                </h2>
                <p className="mt-4 text-muted">
                  MixSongs keeps your Spotify credentials on the server, stores your workspace in your own Firebase project, and
                  computes analytics only from data it can actually see.
                </p>
                <div className="mt-6 rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm text-muted">
                  <Sparkles className="mb-2 h-4 w-4 text-primary" aria-hidden />
                  <p>
                    <span className="font-semibold text-foreground">{APP_TAGLINE}</span> — that is the whole idea. Your workspace,
                    your data, your playlists.
                  </p>
                </div>
              </div>
              <ol className="space-y-4">
                {STEPS.map((item) => (
                  <li key={item.step} className="surface flex gap-4 p-5">
                    <span className="font-display text-2xl font-bold text-primary/70">{item.step}</span>
                    <div>
                      <h3 className="font-display text-base font-semibold text-foreground">{item.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-muted">{item.description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* Honest Spotify notes */}
        <section id="spotify-notes" className="border-t border-border/60 py-20">
          <div className="container">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Straight talk</p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">What Spotify's API does — and doesn't — allow</h2>
              <p className="mt-4 text-muted">
                We would rather tell you the limits up front than show you numbers that are not real. Here is exactly how MixSongs
                works within Spotify's current Web API rules.
              </p>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {[
                {
                  title: 'Some artist data may be missing',
                  body: 'Spotify restricts follower counts, popularity, genres and some profile fields for newer apps. MixSongs shows those fields only when Spotify provides them and says "Not provided by Spotify" when it does not.',
                },
                {
                  title: 'Playlists cannot be deleted via the API',
                  body: 'Spotify has no delete-playlist endpoint. MixSongs can remove a playlist from your library (unfollow) or from your MixSongs workspace, and the confirmation dialogs explain exactly what will happen.',
                },
                {
                  title: 'Visits are not streams',
                  body: 'Campaign counters measure views of your MixSongs landing page. They are not Spotify streams, listeners or saves, and MixSongs never presents them as such. Spotify stream stats are not available through the Web API.',
                },
              ].map((note) => (
                <div key={note.title} className="surface p-5">
                  <h3 className="font-display text-base font-semibold text-foreground">{note.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted">{note.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="border-t border-border/60 py-20">
          <div className="container">
            <div className="relative overflow-hidden rounded-4xl border border-primary/25 bg-gradient-to-br from-primary/15 via-card to-card px-6 py-14 text-center sm:px-12">
              <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-primary/25 blur-3xl" aria-hidden />
              <div className="pointer-events-none absolute -bottom-24 -left-16 h-72 w-72 rounded-full bg-sky-500/15 blur-3xl" aria-hidden />
              <div className="relative mx-auto max-w-2xl">
                <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Ready to take control of your playlists?</h2>
                <p className="mt-4 text-muted">Create your workspace, connect Spotify, and bring every playlist, artist and campaign under one roof.</p>
                <div className="mt-8 flex flex-wrap justify-center gap-3">
                  <Link to={user ? '/dashboard' : '/register'}>
                    <Button size="lg" className="shadow-glow">{user ? 'Open dashboard' : 'Create your workspace'} <ArrowRight className="h-4 w-4" /></Button>
                  </Link>
                  {!initializing && !user ? (
                    <Link to="/login">
                      <Button variant="outline" size="lg">I already have an account</Button>
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border/60 py-10">
        <div className="container flex flex-col items-center justify-between gap-4 text-sm text-muted sm:flex-row">
          <Logo />
          <p className="text-center text-xs text-muted sm:text-right">
            MixSongs is not affiliated with or endorsed by Spotify. Spotify is a trademark of Spotify AB.
            <br className="hidden sm:block" /> Landing-page visits are counted by MixSongs, not by Spotify.
          </p>
        </div>
      </footer>
    </div>
  );
}
