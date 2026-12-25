"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.handleTrackVisit = handleTrackVisit;
const firestore_1 = require("firebase-admin/firestore");
const zod_1 = require("zod");
const errors_1 = require("../utils/errors");
const validation_1 = require("../utils/validation");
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
const recentVisits = new Map();
const visitSchema = zod_1.z.object({
    slug: zod_1.z
        .string()
        .trim()
        .regex(/^[a-z0-9][a-z0-9-]{2,78}[a-z0-9]$/, 'Invalid campaign link.'),
});
async function handleTrackVisit(data, meta) {
    const { slug } = (0, validation_1.parseInput)(visitSchema, data);
    const db = (0, firestore_1.getFirestore)();
    const ref = db.doc(`publicCampaigns/${slug}`);
    const now = Date.now();
    const key = `${meta.ip || 'unknown'}:${slug}`;
    const last = recentVisits.get(key);
    const throttled = last !== undefined && now - last < VISIT_THROTTLE_MS;
    const result = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) {
            throw new errors_1.AppError('not_found', 'This campaign link is no longer available.');
        }
        const campaign = snap.data();
        const visitCount = typeof campaign.visitCount === 'number' ? campaign.visitCount : 0;
        // Mirror the increment into the owner's workspace campaign document so the
        // dashboard/campaign manager show live counts. Reads must precede writes.
        const privateRef = typeof campaign.ownerId === 'string' && campaign.ownerId && typeof campaign.campaignId === 'string' && campaign.campaignId
            ? db.doc(`users/${campaign.ownerId}/campaigns/${campaign.campaignId}`)
            : null;
        const privateSnap = privateRef ? await tx.get(privateRef) : null;
        const status = campaign.status ?? 'draft';
        const today = new Date(now).toISOString().slice(0, 10);
        // Dates are YYYY-MM-DD (inclusive). Missing dates are treated as unbounded.
        const inWindow = (typeof campaign.startDate !== 'string' || campaign.startDate <= today) &&
            (typeof campaign.endDate !== 'string' || today <= campaign.endDate);
        // Only active campaigns inside their date window collect visits. Draft,
        // paused and completed campaigns stay viewable (except drafts) but do not
        // increment the counter.
        if (status !== 'active' || !inWindow || throttled) {
            return { counted: false, visitCount, status };
        }
        const day = today;
        tx.update(ref, {
            visitCount: firestore_1.FieldValue.increment(1),
            [`dailyVisits.${day}`]: firestore_1.FieldValue.increment(1),
            lastVisitAt: now,
        });
        if (privateRef && privateSnap?.exists) {
            tx.update(privateRef, { visitCount: firestore_1.FieldValue.increment(1) });
        }
        return { counted: true, visitCount: visitCount + 1, status };
    });
    if (result.counted) {
        recentVisits.set(key, now);
        if (recentVisits.size > MAX_THROTTLE_ENTRIES) {
            for (const [entryKey, timestamp] of recentVisits) {
                if (now - timestamp > VISIT_THROTTLE_MS)
                    recentVisits.delete(entryKey);
            }
        }
    }
    return result;
}
//# sourceMappingURL=visits.js.map