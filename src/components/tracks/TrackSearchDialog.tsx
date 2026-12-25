import { useEffect, useState } from 'react';
import { Music2, Search, X } from 'lucide-react';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { Button, ErrorState, SearchInput, Spinner } from '@/components/ui/primitives';
import { TrackRow } from '@/components/tracks/TrackRow';
import { searchTracks } from '@/services/spotifyOps';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { getErrorMessage } from '@/lib/errors';
import type { Track } from '@/types/spotify';

/**
 * Spotify track search dialog used for "Add tracks" and manual picks.
 * Returns the chosen tracks through `onSelect`; the caller performs the action.
 */
export function TrackSearchDialog({
  open,
  onOpenChange,
  title = 'Add tracks from Spotify',
  description = 'Search Spotify and select the tracks you want to use.',
  onSelect,
  actionLabel = 'Add selected',
  busy = false,
  multi = true,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description?: string;
  onSelect: (tracks: Track[]) => void | Promise<void>;
  actionLabel?: string;
  busy?: boolean;
  multi?: boolean;
}) {
  const [query, setQuery] = useState('');
  const debounced = useDebouncedValue(query, 400);
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [selected, setSelected] = useState<Record<string, Track>>({});
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setSelected({});
      setError(null);
      setSearched(false);
      setLoading(false);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = debounced.trim();
    if (term.length < 2) {
      setResults([]);
      setSearched(false);
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    searchTracks(term, 10)
      .then((tracks) => {
        if (cancelled) return;
        setResults(tracks.filter((track) => track.id && !track.isLocal));
        setSearched(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err);
        setResults([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced, open]);

  const toggle = (track: Track) => {
    if (!track.id) return;
    setSelected((current) => {
      if (multi) {
        const next = { ...current };
        if (next[track.id!]) delete next[track.id!];
        else next[track.id!] = track;
        return next;
      }
      return { [track.id!]: track };
    });
  };

  const chosen = Object.values(selected);

  const submit = async () => {
    if (chosen.length === 0) return;
    await onSelect(chosen);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => (!busy ? onOpenChange(next) : undefined)}>
      <DialogContent title={title} description={description} className="max-w-2xl">
        <SearchInput value={query} onChange={setQuery} placeholder="Search songs or artists…" autoFocus />
        <div className="mt-4 max-h-[46vh] min-h-[220px] overflow-y-auto rounded-xl border border-border bg-background/40">
          {loading ? (
            <div className="flex h-[220px] items-center justify-center">
              <Spinner label="Searching Spotify…" />
            </div>
          ) : error ? (
            <ErrorState error={error} compact className="m-3 border-0 bg-transparent" />
          ) : !searched ? (
            <div className="flex h-[220px] flex-col items-center justify-center px-6 text-center text-sm text-muted">
              <Search className="mb-2 h-5 w-5 text-muted/70" aria-hidden />
              {query.trim().length >= 2 ? 'Searching…' : 'Type at least 2 characters to search Spotify.'}
            </div>
          ) : results.length === 0 ? (
            <div className="flex h-[220px] flex-col items-center justify-center px-6 text-center text-sm text-muted">
              <Music2 className="mb-2 h-5 w-5 text-muted/70" aria-hidden />
              No tracks matched “{debounced.trim()}”. Try a different spelling or artist name.
            </div>
          ) : (
            <div>
              {results.map((track) => {
                const isSelected = Boolean(track.id && selected[track.id]);
                return (
                  <TrackRow
                    key={track.id ?? track.uri}
                    track={track}
                    compact
                    selected={isSelected}
                    onToggle={() => toggle(track)}
                    actions={
                      multi ? (
                        isSelected ? (
                          <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">Selected</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => toggle(track)}
                            className="rounded-lg px-2 py-1 text-xs font-semibold text-primary transition hover:bg-primary/10"
                          >
                            Select
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            toggle(track);
                            void onSelect([track]);
                          }}
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-primary transition hover:bg-primary/10 disabled:opacity-50"
                        >
                          Add
                        </button>
                      )
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
        <p className="mt-2 text-[11px] text-muted">Spotify returns up to 10 results per search. Refine your query to find more.</p>
        {multi ? (
          <DialogFooter>
            {chosen.length > 0 ? (
              <Button variant="ghost" size="sm" onClick={() => setSelected({})} disabled={busy}>
                <X className="h-3.5 w-3.5" /> Clear ({chosen.length})
              </Button>
            ) : null}
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void submit()} loading={busy} disabled={chosen.length === 0}>
              {actionLabel}{chosen.length > 0 ? ` (${chosen.length})` : ''}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export { getErrorMessage };
