import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, LayoutDashboard, Music2, SearchX } from 'lucide-react';
import { Logo } from '@/components/common/icons';
import { Button } from '@/components/ui/primitives';
import { useAuthStore } from '@/store/authStore';
import { COMPANY_ADDRESS, COMPANY_NAME } from '@/lib/constants';

export function NotFoundPage() {
  const user = useAuthStore((state) => state.user);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b border-border">
        <div className="container flex h-16 items-center justify-between">
          <Link to={user ? '/dashboard' : '/'} className="focus-ring rounded-lg" aria-label="MixSongs home">
            <Logo />
          </Link>
          <Link to={user ? '/dashboard' : '/'}>
            <Button variant="ghost" size="sm">{user ? 'Dashboard' : 'Home'}</Button>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-5 py-16">
        <div className="w-full max-w-lg text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-card text-muted">
            <SearchX className="h-6 w-6" aria-hidden />
          </div>
          <p className="mt-6 font-display text-6xl font-bold leading-none tracking-tight text-foreground">404</p>
          <h1 className="mt-3 font-display text-2xl font-semibold tracking-tight text-foreground">Page not found</h1>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted">
            The page you were looking for doesn&rsquo;t exist, has moved, or the link was mistyped.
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
              <ArrowLeft className="h-3.5 w-3.5" /> Home
            </Link>
            <Link to="/privacy" className="transition hover:text-foreground">Privacy Policy</Link>
            <Link to="/terms" className="transition hover:text-foreground">Terms &amp; Conditions</Link>
          </div>
        </div>
      </main>

      <footer className="border-t border-border py-6">
        <div className="container text-center text-xs text-muted">
          © {new Date().getFullYear()} {COMPANY_NAME}. {COMPANY_ADDRESS}.
        </div>
      </footer>
    </div>
  );
}
