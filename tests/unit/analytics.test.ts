import { describe, expect, it } from 'vitest';
import {
  buildActionDailyBuckets,
  buildCampaignRows,
  buildDailyBuckets,
  buildVisitSeries,
  countByCategory,
  countUniqueTracks,
  extractTrackRefs,
  filterEventsForPlaylist,
  isCampaignLive,
  summarizePlaylistActivity,
  sumVisitSeries,
  tallyArtists,
  tallyTracks,
  type AnalyticsEvent,
} from '@/lib/analytics';

const NOW = new Date(2026, 5, 25, 12, 0, 0); // 25 June 2026 local time

function event(overrides: Partial<AnalyticsEvent> = {}): AnalyticsEvent {
  return {
    category: 'track',
    action: 'track.added',
    timestamp: new Date(2026, 5, 25, 9, 0, 0),
    playlistId: 'p1',
    playlistName: 'Playlist One',
    metadata: {},
    ...overrides,
  };
}

describe('daily buckets', () => {
  it('builds a continuous series ending today with local day keys', () => {
    const buckets = buildDailyBuckets(
      [{ timestamp: new Date(2026, 5, 25, 8, 0) }, { timestamp: new Date(2026, 5, 25, 23, 0) }, { timestamp: new Date(2026, 5, 23, 8, 0) }],
      3,
      NOW,
    );
    expect(buckets).toHaveLength(3);
    expect(buckets.map((bucket) => bucket.date)).toEqual(['2026-06-23', '2026-06-24', '2026-06-25']);
    expect(buckets.map((bucket) => bucket.count)).toEqual([1, 0, 2]);
  });

  it('ignores events outside the window and invalid timestamps', () => {
    const buckets = buildDailyBuckets(
      [
        { timestamp: new Date(2026, 0, 1) },
        { timestamp: new Date(2026, 5, 20) },
        { timestamp: null },
        { timestamp: 'not-a-date' },
      ],
      7,
      NOW,
    );
    expect(buckets.reduce((total, bucket) => total + bucket.count, 0)).toBe(1);
  });

  it('filters buckets by action', () => {
    const buckets = buildActionDailyBuckets(
      [
        event({ action: 'track.added' }),
        event({ action: 'track.added' }),
        event({ action: 'track.removed' }),
      ],
      'track.added',
      1,
      NOW,
    );
    expect(buckets[0].count).toBe(2);
  });
});

describe('track/artist tallies', () => {
  const events: AnalyticsEvent[] = [
    event({ action: 'track.added', metadata: { tracks: [{ id: 't1', name: 'Song One', artist: 'Artist A, Artist B' }] } }),
    event({ action: 'track.added', metadata: { tracks: [{ id: 't2', name: 'Song Two', artist: 'Artist A' }, { id: 't1', name: 'Song One', artist: 'Artist A, Artist B' }] } }),
    event({ action: 'track.removed', metadata: { tracks: [{ id: 't3', name: 'Song Three', artist: 'Artist C' }] } }),
    event({ action: 'playlist.updated', metadata: { tracks: [{ id: 't4', name: 'Ignored', artist: 'Artist D' }] } }),
  ];

  it('extracts track refs defensively', () => {
    expect(extractTrackRefs(null)).toEqual([]);
    expect(extractTrackRefs({ tracks: 'nope' })).toEqual([]);
    expect(extractTrackRefs({ tracks: [null, { name: '' }, { name: 'X' }] })).toEqual([{ id: 'X', name: 'X', artist: 'Unknown artist' }]);
  });

  it('tallies added tracks sorted by count then name', () => {
    const added = tallyTracks(events, ['track.added']);
    expect(added[0]).toMatchObject({ id: 't1', count: 2 });
    expect(added.map((entry) => entry.id)).toEqual(['t1', 't2']);
    // Combined actions: all three tracks have one play each; ties sort by name.
    expect(tallyTracks(events, ['track.added', 'track.removed']).map((entry) => entry.id)).toEqual(['t1', 't3', 't2']);
  });

  it('tallies artists across credited artists and filters actions', () => {
    expect(tallyArtists(events, ['track.added'])).toEqual([
      { artist: 'Artist A', count: 3 },
      { artist: 'Artist B', count: 2 },
    ]);
    expect(tallyArtists(events, ['track.added', 'track.removed'])).toEqual([
      { artist: 'Artist A', count: 3 },
      { artist: 'Artist B', count: 2 },
      { artist: 'Artist C', count: 1 },
    ]);
  });

  it('counts unique tracks and respects action filters', () => {
    expect(countUniqueTracks(events)).toBe(4);
    expect(countUniqueTracks(events, ['track.added', 'track.removed'])).toBe(3);
  });
});

describe('playlist selectors', () => {
  const events: AnalyticsEvent[] = [
    event({ action: 'track.added', playlistId: 'p1', timestamp: new Date(2026, 5, 25, 10, 0), metadata: { tracks: [{ id: 't1', name: 'A', artist: 'X' }] } }),
    event({ action: 'track.added', playlistId: 'p1', timestamp: new Date(2026, 5, 24, 10, 0), metadata: { tracks: [{ id: 't2', name: 'B', artist: 'Y' }] } }),
    event({ action: 'track.removed', playlistId: 'p1', timestamp: new Date(2026, 5, 23, 10, 0), metadata: { tracks: [{ id: 't1', name: 'A', artist: 'X' }] } }),
    event({ action: 'track.added', playlistId: 'p2', timestamp: new Date(2026, 5, 25, 11, 0) }),
    event({ action: 'playlist.synced', category: 'playlist', playlistId: 'p1', timestamp: new Date(2026, 5, 22, 10, 0) }),
  ];

  it('filters events for one playlist', () => {
    expect(filterEventsForPlaylist(events, 'p1')).toHaveLength(4);
    expect(filterEventsForPlaylist(events, 'missing')).toHaveLength(0);
  });

  it('summarises added/removed/unique counts and last activity', () => {
    const summary = summarizePlaylistActivity(events, 'p1');
    expect(summary).toMatchObject({ added: 2, removed: 1, uniqueAdded: 2, uniqueRemoved: 1, events: 4 });
    expect(summary.lastActivity?.getTime()).toBe(new Date(2026, 5, 25, 10, 0).getTime());
    expect(summarizePlaylistActivity(events, 'missing')).toEqual({
      added: 0, removed: 0, uniqueAdded: 0, uniqueRemoved: 0, events: 0, lastActivity: null,
    });
  });

  it('summarises by category', () => {
    expect(countByCategory(events)).toEqual([
      { category: 'track', count: 4 },
      { category: 'playlist', count: 1 },
    ]);
  });
});

describe('campaign visit selectors', () => {
  it('builds a continuous visit series from dailyVisits', () => {
    const series = buildVisitSeries({ '2026-06-25': 4, '2026-06-23': 2 }, 3, NOW);
    expect(series.map((bucket) => bucket.date)).toEqual(['2026-06-23', '2026-06-24', '2026-06-25']);
    expect(series.map((bucket) => bucket.count)).toEqual([2, 0, 4]);
    expect(sumVisitSeries(series)).toBe(6);
    expect(buildVisitSeries(null, 2, NOW).map((bucket) => bucket.count)).toEqual([0, 0]);
  });

  it('builds campaign rows sorted by total visits', () => {
    const rows = buildCampaignRows(
      [
        { id: 'a', title: 'A', playlistName: 'PA', status: 'active', visitCount: 5, dailyVisits: { '2026-06-25': 1 }, startDate: '2026-06-01', endDate: '2026-06-30' },
        { id: 'b', title: 'B', playlistName: 'PB', status: 'paused', visitCount: 20, dailyVisits: { '2026-06-01': 9, '2026-06-25': 2 }, startDate: '2026-06-01', endDate: '2026-06-30' },
      ],
      NOW,
    );
    expect(rows.map((row) => row.id)).toEqual(['b', 'a']);
    expect(rows[0].visits7d).toBe(2);
    expect(rows[1].visits7d).toBe(1);
  });

  it('only treats active campaigns inside the date window as live', () => {
    const base = { status: 'active' as const, startDate: '2026-06-01', endDate: '2026-06-30' };
    expect(isCampaignLive(base, '2026-06-15')).toBe(true);
    expect(isCampaignLive(base, '2026-06-01')).toBe(true);
    expect(isCampaignLive(base, '2026-06-30')).toBe(true);
    expect(isCampaignLive(base, '2026-05-31')).toBe(false);
    expect(isCampaignLive(base, '2026-07-01')).toBe(false);
    expect(isCampaignLive({ ...base, status: 'paused' }, '2026-06-15')).toBe(false);
    expect(isCampaignLive({ ...base, status: 'draft' }, '2026-06-15')).toBe(false);
    expect(isCampaignLive({ ...base, status: 'completed' }, '2026-06-15')).toBe(false);
  });
});
