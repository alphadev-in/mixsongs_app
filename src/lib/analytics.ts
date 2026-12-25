/**
 * Pure analytics selectors.
 *
 * Every number MixSongs displays is computed from the user's own workspace data
 * and activity log (MixSongs-calculated), or shown as provided by Spotify.
 * Nothing here invents streams, listeners, followers or growth metrics.
 */
import type { ActivityCategory, CampaignStatus, PublicCampaign } from '@/types/models';
import { dayKey, toDate, toDateInput } from '@/lib/utils';

export interface AnalyticsEvent {
  category: ActivityCategory;
  action: string;
  timestamp: Date | number | string | null;
  playlistId?: string | null;
  playlistName?: string | null;
  metadata?: Record<string, unknown> | null;
}

export interface TrackRef {
  id: string;
  name: string;
  artist: string;
}

export function extractTrackRefs(metadata: Record<string, unknown> | null | undefined): TrackRef[] {
  const raw = metadata?.tracks;
  if (!Array.isArray(raw)) return [];
  const result: TrackRef[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const value = entry as Record<string, unknown>;
    if (typeof value.name !== 'string' || !value.name) continue;
    result.push({
      id: typeof value.id === 'string' ? value.id : value.name,
      name: value.name,
      artist: typeof value.artist === 'string' ? value.artist : 'Unknown artist',
    });
  }
  return result;
}

export interface DailyBucket {
  date: string;
  label: string;
  count: number;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** Count events per local calendar day for the last `days` days (oldest → newest). */
export function buildDailyBuckets(
  events: Array<{ timestamp: Date | number | string | null }>,
  days: number,
  now: Date = new Date(),
): DailyBucket[] {
  const buckets: DailyBucket[] = [];
  const index = new Map<string, number>();
  const today = startOfDay(now);
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    const key = dayKey(date);
    index.set(key, buckets.length);
    buckets.push({
      date: key,
      label: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date),
      count: 0,
    });
  }
  for (const event of events) {
    const date = toDate(event.timestamp);
    if (!date) continue;
    const bucketIndex = index.get(dayKey(date));
    if (bucketIndex !== undefined) buckets[bucketIndex].count += 1;
  }
  return buckets;
}

/** Sum activity per local day for a specific action prefix (e.g. `track.added`). */
export function buildActionDailyBuckets(
  events: AnalyticsEvent[],
  action: string,
  days: number,
  now: Date = new Date(),
): DailyBucket[] {
  return buildDailyBuckets(
    events.filter((event) => event.action === action),
    days,
    now,
  );
}

export interface TrackTally {
  id: string;
  name: string;
  artist: string;
  count: number;
}

/** Most frequently added (or removed) tracks based on activity metadata. */
export function tallyTracks(events: AnalyticsEvent[], actions: string[], limit = 8): TrackTally[] {
  const allowed = new Set(actions);
  const tally = new Map<string, TrackTally>();
  for (const event of events) {
    if (!allowed.has(event.action)) continue;
    for (const ref of extractTrackRefs(event.metadata)) {
      const key = `${ref.id}|${ref.name.toLowerCase()}`;
      const current = tally.get(key);
      if (current) current.count += 1;
      else tally.set(key, { ...ref, count: 1 });
    }
  }
  return [...tally.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, limit);
}

/** Most frequently appearing artists across added/removed tracks. */
export function tallyArtists(events: AnalyticsEvent[], actions: string[], limit = 8): Array<{ artist: string; count: number }> {
  const allowed = new Set(actions);
  const tally = new Map<string, number>();
  for (const event of events) {
    if (!allowed.has(event.action)) continue;
    for (const ref of extractTrackRefs(event.metadata)) {
      const names = ref.artist.split(',').map((name) => name.trim()).filter(Boolean);
      for (const name of names.length ? names : ['Unknown artist']) {
        tally.set(name, (tally.get(name) ?? 0) + 1);
      }
    }
  }
  return [...tally.entries()]
    .map(([artist, count]) => ({ artist, count }))
    .sort((a, b) => b.count - a.count || a.artist.localeCompare(b.artist))
    .slice(0, limit);
}

/** Number of distinct tracks that appear in the selected activity events. */
export function countUniqueTracks(events: AnalyticsEvent[], actions?: string[]): number {
  const allowed = actions ? new Set(actions) : null;
  const seen = new Set<string>();
  for (const event of events) {
    if (allowed && !allowed.has(event.action)) continue;
    for (const ref of extractTrackRefs(event.metadata)) seen.add(`${ref.id}|${ref.name.toLowerCase()}`);
  }
  return seen.size;
}

export function countByCategory(events: AnalyticsEvent[]): Array<{ category: ActivityCategory; count: number }> {
  const tally = new Map<ActivityCategory, number>();
  for (const event of events) tally.set(event.category, (tally.get(event.category) ?? 0) + 1);
  return [...tally.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count);
}

export function filterEventsForPlaylist(events: AnalyticsEvent[], playlistId: string): AnalyticsEvent[] {
  return events.filter((event) => event.playlistId === playlistId);
}

export interface PlaylistActivitySummary {
  added: number;
  removed: number;
  uniqueAdded: number;
  uniqueRemoved: number;
  events: number;
  lastActivity: Date | null;
}

export function summarizePlaylistActivity(events: AnalyticsEvent[], playlistId: string): PlaylistActivitySummary {
  const scoped = filterEventsForPlaylist(events, playlistId);
  const added = scoped.filter((event) => event.action === 'track.added').length;
  const removed = scoped.filter((event) => event.action === 'track.removed').length;
  let lastActivity: Date | null = null;
  for (const event of scoped) {
    const date = toDate(event.timestamp);
    if (date && (!lastActivity || date.getTime() > lastActivity.getTime())) lastActivity = date;
  }
  return {
    added,
    removed,
    uniqueAdded: countUniqueTracks(scoped, ['track.added']),
    uniqueRemoved: countUniqueTracks(scoped, ['track.removed']),
    events: scoped.length,
    lastActivity,
  };
}

/** Activity events that belong to a playlist, including playlist-level events. */
export function buildPlaylistDailyBuckets(events: AnalyticsEvent[], playlistId: string, days: number, now: Date = new Date()): DailyBucket[] {
  return buildDailyBuckets(filterEventsForPlaylist(events, playlistId), days, now);
}

/** Build a continuous daily series from a campaign's `dailyVisits` map. */
export function buildVisitSeries(dailyVisits: Record<string, number> | null | undefined, days: number, now: Date = new Date()): DailyBucket[] {
  const map = dailyVisits ?? {};
  const today = startOfDay(now);
  const series: DailyBucket[] = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);
    const key = toDateInput(date);
    series.push({
      date: key,
      label: new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date),
      count: typeof map[key] === 'number' ? map[key] : 0,
    });
  }
  return series;
}

/** Total visits inside the last `days` days for a campaign. */
export function sumVisitSeries(series: DailyBucket[]): number {
  return series.reduce((total, bucket) => total + bucket.count, 0);
}

export interface CampaignAnalyticsRow {
  id: string;
  title: string;
  playlistName: string;
  status: CampaignStatus;
  visits: number;
  visits7d: number;
  startDate: string;
  endDate: string;
}

export function buildCampaignRows(
  campaigns: Array<{
    id: string;
    title: string;
    playlistName: string;
    status: CampaignStatus;
    visitCount: number;
    dailyVisits?: Record<string, number>;
    startDate: string;
    endDate: string;
  }>,
  now: Date = new Date(),
): CampaignAnalyticsRow[] {
  return campaigns
    .map((campaign) => ({
      id: campaign.id,
      title: campaign.title,
      playlistName: campaign.playlistName,
      status: campaign.status,
      visits: campaign.visitCount,
      visits7d: sumVisitSeries(buildVisitSeries(campaign.dailyVisits, 7, now)),
      startDate: campaign.startDate,
      endDate: campaign.endDate,
    }))
    .sort((a, b) => b.visits - a.visits);
}

export function isCampaignLive(campaign: Pick<PublicCampaign, 'status' | 'startDate' | 'endDate'>, today: string = toDateInput(new Date())): boolean {
  if (campaign.status !== 'active') return false;
  return campaign.startDate <= today && today <= campaign.endDate;
}
