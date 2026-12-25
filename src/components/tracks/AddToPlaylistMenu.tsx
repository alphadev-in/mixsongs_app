import { useState } from 'react';
import { Check, ListPlus, Loader2 } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlays';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { addTracksToSpotifyPlaylist, playlistRef } from '@/services/spotifyOps';
import { getErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import type { Track } from '@/types/spotify';

/**
 * "Add to playlist" menu listing owned playlists tracked in the workspace.
 * Disabled with a hint when no owned playlist has been synced yet.
 */
export function AddToPlaylistMenu({
  tracks,
  onAdded,
  className,
  label,
  variant = 'icon',
}: {
  tracks: Track[];
  onAdded?: (playlistId: string, playlistName: string, count: number) => void;
  className?: string;
  label?: string;
  variant?: 'icon' | 'button';
}) {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const playlists = useWorkspaceStore((state) => state.playlists.data);
  const { success, error } = useToast();
  const [open, setOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const owned = playlists.filter((playlist) => playlist.isOwned);

  const add = async (playlistId: string, name: string) => {
    if (!uid) return;
    const playlist = owned.find((item) => item.spotifyPlaylistId === playlistId);
    if (!playlist) return;
    setOpen(false);
    setBusyId(playlistId);
    try {
      const count = await addTracksToSpotifyPlaylist(uid, playlistRef(playlist), tracks);
      success(`Added to "${name}"`, `${count} ${count === 1 ? 'track' : 'tracks'} added on Spotify.`);
      onAdded?.(playlistId, name, count);
    } catch (err) {
      error('Could not add tracks', getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        {variant === 'icon' ? (
          <button
            type="button"
            className={cn('focus-ring rounded-lg p-1.5 text-muted transition hover:bg-elevated hover:text-primary', className)}
            aria-label="Add to playlist"
            title="Add to playlist"
          >
            <ListPlus className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="button"
            className={cn(
              'focus-ring inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground transition hover:border-primary/40 hover:bg-primary/5 disabled:opacity-50',
              className,
            )}
            disabled={tracks.length === 0}
          >
            <ListPlus className="h-4 w-4" /> {label ?? 'Add to playlist'}
          </button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-64 overflow-y-auto">
        <DropdownMenuLabel>Add to an owned playlist</DropdownMenuLabel>
        {owned.length === 0 ? (
          <>
            <div className="px-2.5 pb-1.5 text-xs leading-relaxed text-muted">
              Sync or create an owned playlist first — it will appear here.
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <a href="/playlists">Go to My Playlists</a>
            </DropdownMenuItem>
          </>
        ) : (
          owned.map((playlist) => (
            <DropdownMenuItem
              key={playlist.id}
              disabled={busyId !== null}
              onSelect={() => {
                void add(playlist.spotifyPlaylistId, playlist.name);
              }}
            >
              {busyId === playlist.spotifyPlaylistId ? (
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              ) : (
                <Check className="h-4 w-4 text-muted opacity-0" />
              )}
              <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
              <span className="tabular text-[11px] text-muted">{playlist.trackCount}</span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
