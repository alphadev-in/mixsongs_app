import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { Logo } from '@/components/common/icons';
import { isFirebaseConfigured } from '@/firebase/config';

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
          <div className="w-full max-w-md animate-fade-up">
            <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">{title}</h1>
            {subtitle ? <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p> : null}
            {!isFirebaseConfigured ? (
              <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-sm text-amber-700 dark:text-amber-200">
                <p className="font-semibold">Firebase is not configured yet</p>
                <p className="mt-1 text-[13px] leading-relaxed">
                  Copy <code className="rounded bg-black/10 px-1 dark:bg-white/10">.env.example</code> to{' '}
                  <code className="rounded bg-black/10 px-1 dark:bg-white/10">.env.local</code>, fill in your{' '}
                  <code className="rounded bg-black/10 px-1 dark:bg-white/10">VITE_FIREBASE_*</code> values (or set{' '}
                  <code className="rounded bg-black/10 px-1 dark:bg-white/10">VITE_USE_FIREBASE_EMULATORS=true</code>) and restart the dev server.
                </p>
              </div>
            ) : null}
            <div className="mt-7">{children}</div>
            {footer ? <div className="mt-6 text-center text-sm text-muted">{footer}</div> : null}
          </div>
        </main>
        <footer className="px-5 py-6 text-center text-xs text-muted sm:px-10 sm:text-left">
          <Link to="/" className="underline-offset-2 hover:text-foreground hover:underline">← Back to home</Link>
        </footer>
      </div>

      <aside className="relative hidden overflow-hidden border-l border-border bg-sidebar lg:flex lg:w-[46%] lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute inset-0 bg-dots opacity-40" aria-hidden />
        <div className="pointer-events-none absolute -right-24 top-1/4 h-96 w-96 rounded-full bg-primary/20 blur-[110px]" aria-hidden />
        <div className="relative p-12">
          <span className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary">
            Playlist control for music teams
          </span>
          <h2 className="mt-6 max-w-md font-display text-4xl font-bold leading-tight tracking-tight text-foreground">
            Everything your playlists need, <span className="text-gradient">under one roof.</span>
          </h2>
          <ul className="mt-8 space-y-4 text-sm text-muted">
            {[
              'Organize Spotify playlists, artists and tracks in a private workspace.',
              'Build smart playlists from the music you already curate.',
              'Promote playlists with landing pages and honest visit counts.',
              'Keep Spotify tokens on the server — never in the browser.',
            ].map((item) => (
              <li key={item} className="flex items-start gap-3">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="relative m-12 rounded-2xl border border-border bg-card/80 p-5 backdrop-blur">
          <div className="flex h-10 items-end gap-1" aria-hidden>
            {[30, 55, 42, 70, 88, 64, 92, 76, 100, 68, 84, 58].map((height, index) => (
              <span key={index} className="flex-1 rounded-t bg-gradient-to-t from-primary/30 to-primary" style={{ height: `${height}%` }} />
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-muted">
            MixSongs shows analytics calculated from your own activity log and Spotify data. No fabricated streams, listeners or
            follower growth.
          </p>
        </div>
      </aside>
    </div>
  );
}
