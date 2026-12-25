import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity as ActivityIcon,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  History,
  Info,
  ListMusic,
  Search,
  X,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  SearchInput,
  Select,
  SkeletonRows,
} from '@/components/ui/primitives';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { exportActivityCsv } from '@/services/exports';
import { logActivity } from '@/services/activity';
import { ACTIVITY_CATEGORY_LABELS, ACTIVITY_CATEGORY_OPTIONS, ACTIVITY_PAGE_SIZE } from '@/lib/constants';
import { cn, dayKey, formatDate, formatDateTime, formatNumber, relativeTime, toDate as toDateValue } from '@/lib/utils';
import type { ActivityCategory, ActivityItem } from '@/types/models';

type CategoryFilter = ActivityCategory | 'all';

const CATEGORY_TONE: Record<ActivityCategory, 'neutral' | 'green' | 'amber' | 'blue' | 'red' | 'purple'> = {
  playlist: 'green',
  track: 'blue',
  artist: 'purple',
  campaign: 'amber',
  import_export: 'neutral',
  spotify: 'green',
  smart: 'purple',
};

function eventDetail(item: ActivityItem): string | null {
  if (item.description) return item.description;
  const metadata = item.metadata as Record<string, unknown>;
  if (Array.isArray(metadata.tracks)) {
    const names = metadata.tracks
      .slice(0, 3)
      .map((entry) => (entry && typeof entry === 'object' && typeof (entry as { name?: unknown }).name === 'string' ? (entry as { name: string }).name : null))
      .filter((name): name is string => Boolean(name));
    if (names.length > 0) {
      const count = metadata.tracks.length;
      return `${names.join(', ')}${count > 3 ? ` and ${count - 3} more` : ''}`;
    }
  }
  return null;
}

function groupByDay(items: ActivityItem[]): Array<{ key: string; label: string; items: ActivityItem[] }> {
  const groups: Array<{ key: string; label: string; items: ActivityItem[] }> = [];
  const map = new Map<string, { key: string; label: string; items: ActivityItem[] }>();
  const todayKey = dayKey(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = dayKey(yesterday);
  for (const item of items) {
    const date = item.timestamp;
    const key = date ? dayKey(date) : 'unknown';
    let group = map.get(key);
    if (!group) {
      const label = key === 'unknown' ? 'Earlier' : key === todayKey ? 'Today' : key === yesterdayKey ? 'Yesterday' : formatDate(date as Date, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
      group = { key, label, items: [] };
      map.set(key, group);
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

export function ActivityPage() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const preferences = useAuthStore((state) => state.preferences);
  const activity = useWorkspaceStore((state) => state.activity);
  const { success } = useToast();

  const [category, setCategory] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');
  const [playlistId, setPlaylistId] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [category, search, playlistId, fromDate, toDate]);

  // Keep the selected playlist filter valid if its events age out of the window.
  useEffect(() => {
    if (playlistId !== 'all' && !activity.data.some((item) => item.playlistId === playlistId)) {
      setPlaylistId('all');
    }
  }, [activity.data, playlistId]);

  const playlistOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of activity.data) {
      if (item.playlistId && !map.has(item.playlistId)) map.set(item.playlistId, item.playlistName || item.playlistId);
    }
    return [...map.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [activity.data]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return activity.data.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (playlistId !== 'all' && item.playlistId !== playlistId) return false;
      if (term) {
        const haystack = `${item.title} ${item.description ?? ''} ${item.playlistName ?? ''} ${ACTIVITY_CATEGORY_LABELS[item.category] ?? item.category}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      if (fromDate || toDate) {
        const date = toDateValue(item.timestamp);
        if (!date) return false;
        const key = dayKey(date);
        if (fromDate && key < fromDate) return false;
        if (toDate && key > toDate) return false;
      }
      return true;
    });
  }, [activity.data, category, search, playlistId, fromDate, toDate]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ACTIVITY_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * ACTIVITY_PAGE_SIZE, safePage * ACTIVITY_PAGE_SIZE);
  const grouped = useMemo(() => groupByDay(pageItems), [pageItems]);

  const hasFilters = category !== 'all' || search.trim() !== '' || playlistId !== 'all' || Boolean(fromDate) || Boolean(toDate);
  const clearFilters = () => {
    setCategory('all');
    setSearch('');
    setPlaylistId('all');
    setFromDate('');
    setToDate('');
  };

  const downloadCsv = async () => {
    exportActivityCsv(filtered);
    if (uid) {
      await logActivity(uid, {
        action: 'export.activity',
        category: 'import_export',
        title: 'Exported activity CSV',
        description: `${filtered.length} events exported${hasFilters ? ' (filtered)' : ''}.`,
        metadata: { count: filtered.length, filtered: hasFilters },
      });
    }
    success('Activity exported', `${filtered.length} ${filtered.length === 1 ? 'event' : 'events'} written to CSV.`);
  };

  return (
    <div>
      <PageHeader
        eyebrow="Workspace"
        title="Activity history"
        description="A chronological log of what you and your team did in MixSongs: playlists, tracks, artists, smart builds, campaigns and imports. Changes made directly in Spotify are not recorded here."
        actions={
          <Button variant="outline" onClick={() => void downloadCsv()} disabled={filtered.length === 0}>
            <Download className="h-4 w-4" /> Export CSV ({filtered.length})
          </Button>
        }
      />

      {!preferences.activityLogging ? (
        <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            <div>
              <p className="font-semibold">Activity logging is turned off</p>
              <p className="mt-0.5 text-[13px] leading-relaxed">New actions are not being recorded, so this list will not grow. Existing events remain visible and exportable. You can re-enable logging in Settings.</p>
            </div>
          </div>
          <Link to="/settings" className="shrink-0"><Button variant="outline" size="sm">Open settings</Button></Link>
        </div>
      ) : null}

      <Card className="mb-5 p-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
          <div className="min-w-0 flex-1">
            <label htmlFor="activity-search-label" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">Search</label>
            <SearchInput value={search} onChange={setSearch} placeholder="Search activity…" />
          </div>
          <div className="w-full xl:w-44">
            <label htmlFor="activity-category" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">Area</label>
            <Select id="activity-category" value={category} onChange={(event) => setCategory(event.target.value as CategoryFilter)}>
              {ACTIVITY_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </Select>
          </div>
          <div className="w-full xl:w-56">
            <label htmlFor="activity-playlist" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">Playlist</label>
            <Select id="activity-playlist" value={playlistId} onChange={(event) => setPlaylistId(event.target.value)}>
              <option value="all">All playlists</option>
              {playlistOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.name}</option>
              ))}
            </Select>
          </div>
          <div className="flex w-full gap-2 xl:w-auto">
            <div className="min-w-0 flex-1">
              <label htmlFor="activity-from" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">From</label>
              <Input id="activity-from" type="date" value={fromDate} onChange={(event) => setFromDate(event.target.value)} max={toDate || undefined} />
            </div>
            <div className="min-w-0 flex-1">
              <label htmlFor="activity-to" className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-muted">To</label>
              <Input id="activity-to" type="date" value={toDate} onChange={(event) => setToDate(event.target.value)} min={fromDate || undefined} />
            </div>
          </div>
          {hasFilters ? (
            <Button variant="ghost" size="sm" onClick={clearFilters} className="shrink-0">
              <X className="h-3.5 w-3.5" /> Clear filters
            </Button>
          ) : null}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5"><Filter className="h-3.5 w-3.5" /> Showing {formatNumber(filtered.length)} of {formatNumber(activity.data.length)} loaded events</span>
          <span className="text-[11px]">The activity log keeps the most recent 500 events. Older events are not stored.</span>
        </div>
      </Card>

      {!activity.loaded ? (
        <SkeletonRows rows={7} />
      ) : activity.error ? (
        <ErrorState error={new Error(activity.error)} />
      ) : activity.data.length === 0 ? (
        <EmptyState
          icon={History}
          title="No activity yet"
          description={
            preferences.activityLogging
              ? 'Actions you take in MixSongs — syncing playlists, adding tracks, building smart playlists, launching campaigns — will appear here with timestamps.'
              : 'No events have been recorded. Activity logging is currently turned off in Settings.'
          }
          action={
            preferences.activityLogging ? (
              <Link to="/dashboard"><Button>Go to dashboard</Button></Link>
            ) : (
              <Link to="/settings"><Button variant="outline">Open settings</Button></Link>
            )
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No activity matches these filters"
          description="Try a different area, playlist, date range or search term."
          action={<Button variant="outline" onClick={clearFilters}>Clear filters</Button>}
        />
      ) : (
        <>
          <div className="space-y-6">
            {grouped.map((group) => (
              <div key={group.key}>
                <div className="mb-2 flex items-center gap-2">
                  <CalendarDays className="h-3.5 w-3.5 text-primary" aria-hidden />
                  <h2 className="font-display text-sm font-semibold text-foreground">{group.label}</h2>
                  <span className="text-xs text-muted">· {group.items.length} {group.items.length === 1 ? 'event' : 'events'}</span>
                </div>
                <Card className="overflow-hidden">
                  <ol className="divide-y divide-border">
                    {group.items.map((item) => {
                      const detail = eventDetail(item);
                      const trackCount = Array.isArray(item.metadata?.tracks) ? (item.metadata.tracks as unknown[]).length : null;
                      return (
                        <li key={item.id} className="flex flex-col gap-2 px-4 py-3.5 transition hover:bg-elevated/20 sm:flex-row sm:items-start sm:gap-4">
                          <div className="flex shrink-0 items-center gap-2 sm:w-40 sm:flex-col sm:items-start sm:gap-0.5">
                            <span className="tabular text-xs font-medium text-foreground/90" title={item.timestamp ? new Date(item.timestamp).toLocaleString() : undefined}>
                              {item.timestamp ? formatDateTime(item.timestamp) : 'Unknown time'}
                            </span>
                            <span className="text-[11px] text-muted sm:mt-0.5">{item.timestamp ? relativeTime(item.timestamp) : ''}</span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                                  'border-border bg-elevated/60 text-muted',
                                )}
                              >
                                {ACTIVITY_CATEGORY_LABELS[item.category] ?? item.category}
                              </span>
                              <p className="min-w-0 break-words text-sm font-medium text-foreground">{item.title}</p>
                            </div>
                            {detail ? <p className="mt-1 break-words text-xs leading-relaxed text-muted">{detail}</p> : null}
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              {item.playlistId ? (
                                <Link
                                  to={`/playlists/${item.playlistId}`}
                                  className="inline-flex items-center gap-1 rounded-full border border-border bg-background/40 px-2 py-0.5 text-[11px] font-medium text-muted transition hover:border-primary/40 hover:text-primary"
                                >
                                  <ListMusic className="h-3 w-3" /> {item.playlistName || 'Open playlist'}
                                </Link>
                              ) : null}
                              {trackCount && trackCount > 0 ? (
                                <span className="rounded-full border border-border bg-background/40 px-2 py-0.5 text-[11px] text-muted">{trackCount} {trackCount === 1 ? 'track' : 'tracks'}</span>
                              ) : null}
                              <span className="font-mono text-[10px] text-muted/70">{item.action}</span>
                            </div>
                          </div>
                          <Badge tone={CATEGORY_TONE[item.category] ?? 'neutral'} className="hidden shrink-0 sm:inline-flex">
                            {ACTIVITY_CATEGORY_LABELS[item.category] ?? item.category}
                          </Badge>
                        </li>
                      );
                    })}
                  </ol>
                </Card>
              </div>
            ))}
          </div>

          <div className="mt-6 flex flex-col items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 sm:flex-row">
            <span className="inline-flex items-center gap-2 text-xs text-muted">
              <ActivityIcon className="h-3.5 w-3.5" />
              Page {safePage} of {totalPages} · showing {(safePage - 1) * ACTIVITY_PAGE_SIZE + 1}–{Math.min(safePage * ACTIVITY_PAGE_SIZE, filtered.length)} of {filtered.length}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={safePage <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>
                <ChevronLeft className="h-3.5 w-3.5" /> Previous
              </Button>
              <Button variant="outline" size="sm" disabled={safePage >= totalPages} onClick={() => setPage((value) => Math.min(totalPages, value + 1))}>
                Next <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
