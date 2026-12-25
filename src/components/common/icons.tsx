import { cn } from '@/lib/utils';

export function SpotifyIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={cn('h-4 w-4', className)} aria-hidden>
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
    </svg>
  );
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn('h-9 w-9', className)} aria-hidden>
      <defs>
        <linearGradient id="ms-logo-bg" x1="0" y1="0" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1ED760" />
          <stop offset="1" stopColor="#0E9F4F" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill="url(#ms-logo-bg)" />
      <g fill="#04140B">
        <rect x="8" y="17" width="3.2" height="9" rx="1.6" />
        <rect x="13.2" y="11" width="3.2" height="21" rx="1.6" />
        <rect x="18.4" y="7" width="3.2" height="26" rx="1.6" />
        <rect x="23.6" y="13" width="3.2" height="17" rx="1.6" />
        <rect x="28.8" y="18" width="3.2" height="7" rx="1.6" />
      </g>
    </svg>
  );
}

export function Logo({ compact, className }: { compact?: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      {!compact ? (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[19px] font-bold tracking-tight text-foreground">MixSongs</span>
          <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">Playlist control</span>
        </span>
      ) : null}
    </span>
  );
}
