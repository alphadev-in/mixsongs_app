import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, LayoutDashboard, Music2, SearchX } from 'lucide-react';
import { Logo } from '@/components/common/icons';
import { Button } from '@/components/ui/primitives';
import { useAuthStore } from '@/store/authStore';

export function NotFoundPage() {
  const user = useAuthStore((state) => state.user);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border/70">
        <div className="container flex h-16 items-center justify-between">
          <Link to={user ? '/dashboard' : '/'} className="focus-ring rounded-lg" aria-label="MixSongs home">
            <Logo />
          </Link>
          <Link to={user ? '/dashboard' : '/'}>
            <Button variant="ghost" size="sm">{user ? 'Dashboard' : 'Home'}</Button>
          </Link>
        </div>
      </header>

      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-5 py-16">
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          <div className="absolute left-1/2 top-1/3 h-[420px] w-[620px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/10 blur-3xl" />
        </div>
        <div className="relative w-full max-w-lg text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-border bg-card text-primary shadow-lift">
            <SearchX className="h-7 w-7" aria-hidden />
          </div>
          <p className="mt-6 font-display text-7xl font-bold leading-none tracking-tight text-foreground sm:text-8xl">
            4<span className="text-primary">0</span>4
          </p>
          <h1 className="mt-4 font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">This track skipped</h1>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-muted">
            The page you were looking for doesn't exist, moved, or the link was mistyped. Nothing in your workspace was changed.
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-2 sm:flex-row">
            {user ? (
              <Link to="/dashboard">
                <Button size="lg"><LayoutDashboard className="h-4 w-4" /> Back to dashboard</Button>
              </Link>
            ) : (
              <Link to="/">
                <Button size="lg"><Compass className="h-4 w-4" /> Back to home</Button>
              </Link>
            )}
            <Link to="/playlists">
              <Button variant="outline" size="lg"><Music2 className="h-4 w-4" /> My playlists</Button>
            </Link>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted">
            <Link to="/" className="inline-flex items-center gap-1.5 transition hover:text-foreground">
              <ArrowLeft className="h-3.5 w-3.5" /> Landing page
            </Link>
            <Link to="/tracks" className="transition hover:text-foreground">Track library</Link>
            <Link to="/smart-playlist" className="transition hover:text-foreground">Smart builder</Link>
            <Link to="/campaigns" className="transition hover:text-foreground">Campaigns</Link>
          </div>
        </div>
      </main>

      <footer className="border-t border-border py-6">
        <div className="container text-center text-xs text-muted">
          MixSongs · Not affiliated with or endorsed by Spotify.
        </div>
      </footer>
    </div>
  );
}
