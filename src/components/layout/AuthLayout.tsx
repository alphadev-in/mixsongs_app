import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, ListMusic, Megaphone, Users } from 'lucide-react';
import { Logo } from '@/components/common/icons';

export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <div className="flex min-h-screen bg-background">
      <div className="flex w-full flex-col lg:w-[54%]">
        <header className="flex h-16 items-center px-5 sm:px-10">
          <Link to="/" className="focus-ring rounded-lg" aria-label="MixSongs home">
            <Logo />
          </Link>
        </header>
        <main className="flex flex-1 items-center justify-center px-5 py-8 sm:px-10">
          <div className="w-full max-w-md">
            <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">{title}</h1>
            {subtitle ? <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p> : null}
            <div className="mt-7">{children}</div>
            {footer ? <div className="mt-6 text-center text-sm text-muted">{footer}</div> : null}
          </div>
        </main>
        <footer className="flex flex-col gap-2 px-5 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-10">
          <Link to="/" className="hover:text-foreground">← Back to home</Link>
          <div className="flex gap-4">
            <Link to="/privacy" className="hover:text-foreground">Privacy Policy</Link>
            <Link to="/terms" className="hover:text-foreground">Terms &amp; Conditions</Link>
          </div>
        </footer>
      </div>

      <aside className="hidden border-l border-border bg-sidebar lg:flex lg:w-[46%] lg:flex-col lg:justify-between">
        <div className="p-12">
          <p className="text-sm font-semibold text-primary">MixSongs for music teams</p>
          <h2 className="mt-4 max-w-md font-display text-4xl font-semibold leading-tight tracking-tight text-foreground">
            Playlists, artists and campaigns in one place.
          </h2>
          <ul className="mt-8 space-y-4 text-sm text-muted">
            {[
              'Organise Spotify playlists, artists and tracks in one account.',
              'Build new playlists from the music you already curate.',
              'Share campaign landing pages and see how many people opened them.',
              'Connect Spotify securely and disconnect whenever you like.',
            ].map((item) => (
              <li key={item} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="m-12 rounded-xl border border-border bg-card p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Built for</p>
          <div className="mt-4 space-y-3">
            {[
              { icon: ListMusic, label: 'Curators and playlist managers' },
              { icon: Users, label: 'Artists, DJs and producers' },
              { icon: Megaphone, label: 'Labels and marketing teams' },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-3 text-sm text-foreground">
                <item.icon className="h-4 w-4 text-muted" aria-hidden />
                {item.label}
              </div>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}
