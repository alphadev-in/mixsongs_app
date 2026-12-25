import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { z } from 'zod';
import { AppError } from '../utils/errors';
import { parseInput } from '../utils/validation';

/**
 * Campaign landing-page visit tracking.
 *
 * Visits are MixSongs landing-page views — they are NOT Spotify streams or
 * listeners. Counting is done server-side so clients cannot inflate counters
 * by writing to Firestore directly, and a short per-IP/slug throttle keeps
 * reloads from being counted repeatedly.
 */
const VISIT_THROTTLE_MS = 15 * 60 * 1000;
const MAX_THROTTLE_ENTRIES = 5000;
const recentVisits = new Map<string, number>();

const visitSchema = z.object({
  slug: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{2,78}[a-z0-9]$/, 'Invalid campaign link.'),
});

export interface VisitResult {
  counted: boolean;
  visitCount: number;
  status: string;
}

export async function handleTrackVisit(data: unknown, meta: { ip?: string | null }): Promise<VisitResult> {
  const { slug } = parseInput(visitSchema, data);
  const db = getFirestore();
  const ref = db.doc(`publicCampaigns/${slug}`);
  const now = Date.now();
  const key = `${meta.ip || 'unknown'}:${slug}`;
  const last = recentVisits.get(key);
  const throttled = last !== undefined && now - last < VISIT_THROTTLE_MS;

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      throw new AppError('not_found', 'This campaign link is no longer available.');
    }
    const campaign = snap.data() as {
      status?: string;
      visitCount?: number;
      startDate?: unknown;
      endDate?: unknown;
      ownerId?: unknown;
      campaignId?: unknown;
    };
    const visitCount = typeof campaign.visitCount === 'number' ? campaign.visitCount : 0;
    // Mirror the increment into the owner's workspace campaign document so the
    // dashboard/campaign manager show live counts. Reads must precede writes.
    const privateRef =
      typeof campaign.ownerId === 'string' && campaign.ownerId && typeof campaign.campaignId === 'string' && campaign.campaignId
        ? db.doc(`users/${campaign.ownerId}/campaigns/${campaign.campaignId}`)
        : null;
    const privateSnap = privateRef ? await tx.get(privateRef) : null;
    const status = campaign.status ?? 'draft';
    const today = new Date(now).toISOString().slice(0, 10);
    // Dates are YYYY-MM-DD (inclusive). Missing dates are treated as unbounded.
    const inWindow =
      (typeof campaign.startDate !== 'string' || campaign.startDate <= today) &&
      (typeof campaign.endDate !== 'string' || today <= campaign.endDate);

    // Only active campaigns inside their date window collect visits. Draft,
    // paused and completed campaigns stay viewable (except drafts) but do not
    // increment the counter.
    if (status !== 'active' || !inWindow || throttled) {
      return { counted: false, visitCount, status };
    }

    const day = today;
    tx.update(ref, {
      visitCount: FieldValue.increment(1),
      [`dailyVisits.${day}`]: FieldValue.increment(1),
      lastVisitAt: now,
    });
    if (privateRef && privateSnap?.exists) {
      tx.update(privateRef, { visitCount: FieldValue.increment(1) });
    }
    return { counted: true, visitCount: visitCount + 1, status };
  });

  if (result.counted) {
    recentVisits.set(key, now);
    if (recentVisits.size > MAX_THROTTLE_ENTRIES) {
      for (const [entryKey, timestamp] of recentVisits) {
        if (now - timestamp > VISIT_THROTTLE_MS) recentVisits.delete(entryKey);
      }
    }
  }

  return result;
}
