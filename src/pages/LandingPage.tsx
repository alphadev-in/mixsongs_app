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
  Upload,
  Users,
  Layers,
} from 'lucide-react';
import { Logo } from '@/components/common/icons';
import { Button } from '@/components/ui/primitives';
import { useAuthStore } from '@/store/authStore';
import { COMPANY_ADDRESS, COMPANY_NAME } from '@/lib/constants';

const FEATURES = [
  {
    icon: ListMusic,
    title: 'Playlist management',
    description: 'Browse, create, edit, reorder and clean up your Spotify playlists from one place.',
  },
  {
    icon: Users,
    title: 'Artist manager',
    description: 'Keep a clear view of the artists you work with and connect them to your playlists.',
  },
  {
    icon: Music2,
    title: 'Track library',
    description: 'Save tracks from playlists or search, then add them to any playlist when you need them.',
  },
  {
    icon: Layers,
    title: 'Smart playlist builder',
    description: 'Combine playlists, artists and saved tracks with filters, then save reusable templates.',
  },
  {
    icon: Megaphone,
    title: 'Campaign pages',
    description: 'Publish a landing page for any playlist with a shareable link, QR code and visit count.',
  },
  {
    icon: Upload,
    title: 'Import and export',
    description: 'Bring in playlists and track lists from links, CSV or JSON, and export your data anytime.',
  },
  {
    icon: BarChart3,
    title: 'Reporting',
    description: 'See what you have added, removed and promoted, with simple reports built from your own activity.',
  },
  {
    icon: History,
    title: 'Activity history',
    description: 'Review a chronological log of changes in your account and filter it by type.',
  },
  {
    icon: ShieldCheck,
    title: 'Spotify connection',
    description: 'Connect your Spotify account and disconnect whenever you like. Your Spotify password is never shared with us.',
  },
];

const STEPS = [
  {
    step: '1',
    title: 'Create your account',
    description: 'Sign up with email or Google. Your playlists and saved items stay private to your account.',
  },
  {
    step: '2',
    title: 'Connect Spotify',
    description: 'Approve the permissions MixSongs needs. You can review or revoke access at any time.',
  },
  {
    step: '3',
    title: 'Get to work',
    description: 'Manage playlists and artists, build new playlists and share campaign pages with your audience.',
  },
];

export function LandingPage() {
  const user = useAuthStore((state) => state.user);
  const initializing = useAuthStore((state) => state.initializing);

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/95 backdrop-blur">
        <div className="container flex h-16 items-center justify-between">
          <Link to="/" aria-label="MixSongs home" className="focus-ring rounded-lg">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-muted md:flex" aria-label="Landing navigation">
            <a href="#features" className="transition hover:text-foreground">Features</a>
            <a href="#how-it-works" className="transition hover:text-foreground">How it works</a>
            <a href="#privacy" className="transition hover:text-foreground">Privacy</a>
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
                  <Button size="sm">Get started</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="border-b border-border">
          <div className="container grid items-center gap-12 py-16 lg:grid-cols-[1fr_1fr] lg:py-24">
            <div>
              <p className="text-sm font-semibold text-primary">Playlist management for music teams</p>
              <h1 className="mt-3 font-display text-4xl font-bold leading-[1.1] tracking-tight text-foreground sm:text-5xl">
                Manage your Spotify playlists, artists and campaigns in one place.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                MixSongs gives artists, DJs, producers, labels and managers a straightforward workspace for the playlists they
                curate and the audiences they promote them to.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to={user ? '/dashboard' : '/register'}>
                  <Button size="lg">
                    {user ? 'Open your dashboard' : 'Start free'} <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <a href="#how-it-works">
                  <Button variant="outline" size="lg">See how it works</Button>
                </a>
              </div>
              <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
                {['Free to start', 'No Spotify password access', 'Disconnect at any time'].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden /> {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 shadow-card sm:p-5" aria-label="MixSongs product preview">
              <div className="flex items-center justify-between border-b border-border pb-4">
                <div>
                  <p className="text-xs font-medium text-muted">Dashboard</p>
                  <p className="mt-0.5 font-display text-base font-semibold text-foreground">Good afternoon, Alex</p>
                </div>
                <span className="rounded-md bg-primary px-2.5 py-1.5 text-[11px] font-semibold text-primary-foreground">New playlist</span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-3">
                {[
                  { label: 'Playlists', value: '12', icon: ListMusic },
                  { label: 'Artists', value: '8', icon: Users },
                  { label: 'Campaigns', value: '3', icon: Megaphone },
                ].map((item) => (
                  <div key={item.label} className="rounded-lg border border-border bg-background p-3">
                    <item.icon className="h-4 w-4 text-muted" aria-hidden />
                    <p className="tabular mt-3 font-display text-xl font-semibold text-foreground">{item.value}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{item.label}</p>
                  </div>
                ))}
              </div>

              <div className="mt-4 rounded-lg border border-border">
                <div className="flex items-center justify-between border-b border-border px-3 py-2.5">
                  <p className="text-xs font-semibold text-foreground">Recent playlists</p>
                  <span className="text-[11px] text-muted">View all</span>
                </div>
                <div className="divide-y divide-border">
                  {[
                    { name: 'Midnight Drive', meta: '48 tracks · Owned', status: 'Synced' },
                    { name: 'Label Priority', meta: '31 tracks · Collaborative', status: 'Campaign live' },
                    { name: 'Festival Warm-ups', meta: '76 tracks · Owned', status: 'Smart build' },
                  ].map((row) => (
                    <div key={row.name} className="flex items-center gap-3 px-3 py-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-elevated text-muted">
                        <Music2 className="h-4 w-4" aria-hidden />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{row.name}</p>
                        <p className="truncate text-[11px] text-muted">{row.meta}</p>
                      </div>
                      <span className="hidden rounded-md border border-border px-2 py-0.5 text-[10px] font-medium text-muted sm:inline">
                        {row.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="features" className="border-b border-border py-20">
          <div className="container">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-primary">Features</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Everything you need to run your playlists
              </h2>
              <p className="mt-4 text-muted">
                Practical tools for the day-to-day work of curating, organising and promoting playlists on Spotify.
              </p>
            </div>
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => (
                <div key={feature.title} className="rounded-xl border border-border bg-card p-5">
                  <feature.icon className="h-5 w-5 text-primary" aria-hidden />
                  <h3 className="mt-4 font-display text-base font-semibold text-foreground">{feature.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{feature.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="border-b border-border bg-card/40 py-20">
          <div className="container">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-primary">How it works</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Set up in a few minutes
              </h2>
            </div>
            <ol className="mt-10 grid gap-4 md:grid-cols-3">
              {STEPS.map((item) => (
                <li key={item.step} className="rounded-xl border border-border bg-card p-5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-elevated text-sm font-semibold text-foreground">
                    {item.step}
                  </span>
                  <h3 className="mt-4 font-display text-base font-semibold text-foreground">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{item.description}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="privacy" className="border-b border-border py-20">
          <div className="container">
            <div className="max-w-2xl">
              <p className="text-sm font-semibold text-primary">Privacy and data</p>
              <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Your account, your playlists
              </h2>
              <p className="mt-4 text-muted">
                We collect only the information needed to run MixSongs and keep your Spotify connection secure.
              </p>
            </div>
            <div className="mt-10 grid gap-4 md:grid-cols-3">
              {[
                {
                  title: 'You control the connection',
                  body: 'You choose what to connect and can disconnect Spotify at any time. Disconnecting removes the Spotify access we store.',
                },
                {
                  title: 'Clear reporting',
                  body: 'Reports are built from your own activity and Spotify data. Campaign views count opens of your MixSongs landing page, not Spotify streams or listeners.',
                },
                {
                  title: 'Questions about your data',
                  body: `Read our Privacy Policy for details on what we collect, how we use it and your rights, or contact ${COMPANY_NAME}.`,
                },
              ].map((item) => (
                <div key={item.title} className="rounded-xl border border-border bg-card p-5">
                  <h3 className="font-display text-base font-semibold text-foreground">{item.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted">{item.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="py-20">
          <div className="container">
            <div className="mx-auto max-w-2xl rounded-xl border border-border bg-card px-6 py-12 text-center sm:px-12">
              <h2 className="font-display text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
                Ready to organise your playlists?
              </h2>
              <p className="mt-3 text-muted">
                Create an account, connect Spotify and bring your playlists, artists and campaigns together.
              </p>
              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <Link to={user ? '/dashboard' : '/register'}>
                  <Button size="lg">{user ? 'Open dashboard' : 'Create your account'} <ArrowRight className="h-4 w-4" /></Button>
                </Link>
                {!initializing && !user ? (
                  <Link to="/login">
                    <Button variant="outline" size="lg">Sign in</Button>
                  </Link>
                ) : null}
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border py-10">
        <div className="container flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-3 text-sm leading-relaxed text-muted">
              Playlist management, artist tracking and campaign pages for music teams.
            </p>
          </div>
          <div className="flex flex-col gap-3 text-sm sm:items-end">
            <nav className="flex flex-wrap gap-x-5 gap-y-2 text-muted" aria-label="Footer navigation">
              <a href="#features" className="hover:text-foreground">Features</a>
              <a href="#how-it-works" className="hover:text-foreground">How it works</a>
              <Link to="/privacy" className="hover:text-foreground">Privacy Policy</Link>
              <Link to="/terms" className="hover:text-foreground">Terms &amp; Conditions</Link>
            </nav>
            <div className="text-xs leading-relaxed text-muted sm:text-right">
              <p>© {new Date().getFullYear()} {COMPANY_NAME}. {COMPANY_ADDRESS}.</p>
              <p className="mt-1">MixSongs is not affiliated with or endorsed by Spotify. Spotify is a trademark of Spotify AB.</p>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
