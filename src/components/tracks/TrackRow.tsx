import type { ReactNode } from 'react';
import { Music2 } from 'lucide-react';
import { Cover } from '@/components/ui/primitives';
import { useAuthStore } from '@/store/authStore';
import { cn, formatDuration } from '@/lib/utils';
import type { PlaylistItem, Track } from '@/types/spotify';

export function ExplicitBadge() {
  return (
    <span
      className="inline-flex h-4 shrink-0 items-center rounded-[3px] bg-muted/25 px-1 text-[9px] font-bold leading-none text-muted"
      title="Explicit content"
      aria-label="Explicit"
    >
      E
    </span>
  );
}

/** Single row in a playlist track table (drag handle, selection, actions are slots). */
export function PlaylistTrackRow({
  item,
  compact: compactProp,
  selectable,
  selected,
  onToggle,
  leading,
  actions,
  showAlbum = true,
  showAddedAt = false,
  className,
}: {
  item: PlaylistItem;
  compact?: boolean;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  leading?: ReactNode;
  actions?: ReactNode;
  showAlbum?: boolean;
  showAddedAt?: boolean;
  className?: string;
}) {
  const { track, position } = item;
  const compactPref = useAuthStore((state) => state.preferences.compactRows);
  const compact = compactProp ?? compactPref;
  const unavailable = track.isUnavailable;
  return (
    <div
      className={cn(
        'group flex items-center gap-3 border-b border-border/60 px-3 transition-colors last:border-b-0 sm:px-4',
        compact ? 'py-2' : 'py-2.5',
        selected ? 'bg-primary/[0.07]' : 'hover:bg-elevated/40',
        unavailable && 'opacity-55',
        className,
      )}
      data-testid="track-row"
    >
      {leading}
      {selectable ? (
        <input
          type="checkbox"
          checked={Boolean(selected)}
          onChange={onToggle}
          disabled={unavailable}
          aria-label={`Select ${track.name}`}
          className="h-4 w-4 shrink-0 cursor-pointer rounded border-input accent-[rgb(var(--primary))] disabled:cursor-not-allowed"
        />
      ) : null}
      {!compact ? <span className="tabular hidden w-6 shrink-0 text-right text-xs text-muted sm:block">{position + 1}</span> : null}
      <Cover
        src={track.album.image}
        name={track.album.name || track.name}
        rounded="rounded-lg"
        className={compact ? 'h-9 w-9' : 'h-11 w-11'}
        icon={<Music2 className="h-4 w-4" aria-hidden />}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className={cn('truncate font-medium text-foreground', compact ? 'text-[13px]' : 'text-sm')}>{track.name}</p>
          {track.explicit ? <ExplicitBadge /> : null}
          {track.isLocal ? (
            <span className="shrink-0 rounded border border-border px-1 text-[9px] font-semibold uppercase text-muted">Local</span>
          ) : null}
        </div>
        <p className="truncate text-xs text-muted">
          {track.artistNames}
          {showAlbum && track.album.name ? <span className="hidden sm:inline"> · {track.album.name}</span> : null}
          {showAddedAt && item.addedAt ? (
            <span className="hidden md:inline"> · Added {new Date(item.addedAt).toLocaleDateString()}</span>
          ) : null}
        </p>
      </div>
      <span className="tabular w-11 shrink-0 text-right text-xs text-muted">{track.durationMs ? formatDuration(track.durationMs) : '—'}</span>
      {actions ? <div className="flex shrink-0 items-center gap-0.5">{actions}</div> : null}
    </div>
  );
}

/** Single row for a plain Track list (search results, smart builder, library). */
export function TrackRow({
  track,
  index,
  leading,
  actions,
  meta,
  compact: compactProp,
  selected,
  onToggle,
  className,
}: {
  track: Track;
  index?: number;
  leading?: ReactNode;
  actions?: ReactNode;
  meta?: ReactNode;
  compact?: boolean;
  selected?: boolean;
  onToggle?: () => void;
  className?: string;
}) {
  const compactPref = useAuthStore((state) => state.preferences.compactRows);
  const compact = compactProp ?? compactPref;
  return (
    <div
      className={cn(
        'flex items-center gap-3 border-b border-border/60 px-3 py-2.5 transition-colors last:border-b-0 sm:px-4',
        selected ? 'bg-primary/[0.07]' : 'hover:bg-elevated/40',
        className,
      )}
      data-testid="track-row"
    >
      {leading}
      {onToggle ? (
        <input
          type="checkbox"
          checked={Boolean(selected)}
          onChange={onToggle}
          aria-label={`Select ${track.name}`}
          className="h-4 w-4 shrink-0 cursor-pointer rounded border-input accent-[rgb(var(--primary))]"
        />
      ) : null}
      {typeof index === 'number' ? (
        <span className="tabular hidden w-6 shrink-0 text-right text-xs text-muted sm:block">{index + 1}</span>
      ) : null}
      <Cover
        src={track.album.image}
        name={track.album.name || track.name}
        rounded="rounded-lg"
        className={compact ? 'h-9 w-9' : 'h-11 w-11'}
        icon={<Music2 className="h-4 w-4" aria-hidden />}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className={cn('truncate font-medium text-foreground', compact ? 'text-[13px]' : 'text-sm')}>{track.name}</p>
          {track.explicit ? <ExplicitBadge /> : null}
          {track.isLocal ? (
            <span className="shrink-0 rounded border border-border px-1 text-[9px] font-semibold uppercase text-muted">Local</span>
          ) : null}
        </div>
        <p className="truncate text-xs text-muted">
          {track.artistNames}
          {track.album.name ? <span className="hidden sm:inline"> · {track.album.name}</span> : null}
          {track.album.releaseYear ? <span className="hidden md:inline"> · {track.album.releaseYear}</span> : null}
        </p>
        {meta ? <div className="mt-1 text-[11px] text-muted">{meta}</div> : null}
      </div>
      <span className="tabular w-11 shrink-0 text-right text-xs text-muted">{track.durationMs ? formatDuration(track.durationMs) : '—'}</span>
      {actions ? <div className="flex shrink-0 items-center gap-0.5">{actions}</div> : null}
    </div>
  );
}

export function TrackRowsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="surface overflow-hidden">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 border-b border-border/60 p-4 last:border-b-0">
          <div className="skeleton h-11 w-11 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-3.5 w-1/3" />
            <div className="skeleton h-3 w-1/4" />
          </div>
          <div className="skeleton h-3 w-10" />
        </div>
      ))}
    </div>
  );
}
