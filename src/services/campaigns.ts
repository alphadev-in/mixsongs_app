import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit as fsLimit,
  onSnapshot,
  orderBy,
  query,
  Timestamp,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from '@/firebase/config';
import { slugify } from '@/lib/csv';
import type { Campaign, CampaignStatus, PublicCampaign } from '@/types/models';

const VALID_STATUSES: CampaignStatus[] = ['draft', 'active', 'paused', 'completed'];
const MAX_CHANNELS = 10;

export interface CampaignDraft {
  title: string;
  description: string;
  playlistId: string;
  playlistName: string;
  playlistImage: string | null;
  playlistUrl: string | null;
  coverImageUrl: string | null;
  status: CampaignStatus;
  startDate: string;
  endDate: string;
  channels: string[];
  goal?: string;
}

export interface CampaignUpdate extends CampaignDraft {
  slug: string;
}

export function campaignRef(uid: string, campaignId: string) {
  return doc(db, 'users', uid, 'campaigns', campaignId);
}

export function publicCampaignRef(slug: string) {
  return doc(db, 'publicCampaigns', slug);
}

function sanitizeChannels(channels: string[]): string[] {
  return [...new Set(channels.map((channel) => channel.trim()).filter(Boolean))].slice(0, MAX_CHANNELS);
}

function cleanDraft(draft: CampaignDraft) {
  return {
    title: draft.title.trim().slice(0, 140),
    description: (draft.description ?? '').slice(0, 2000),
    playlistId: draft.playlistId,
    playlistName: (draft.playlistName ?? '').slice(0, 200),
    playlistImage: draft.playlistImage ?? null,
    playlistUrl: draft.playlistUrl ?? null,
    coverImageUrl: draft.coverImageUrl ?? null,
    status: VALID_STATUSES.includes(draft.status) ? draft.status : 'draft',
    startDate: draft.startDate,
    endDate: draft.endDate,
    channels: sanitizeChannels(draft.channels ?? []),
  };
}

function publicContent(draft: CampaignDraft) {
  const cleaned = cleanDraft(draft);
  return {
    title: cleaned.title,
    description: cleaned.description,
    playlistId: cleaned.playlistId,
    playlistName: cleaned.playlistName,
    playlistImage: cleaned.playlistImage,
    playlistUrl: cleaned.playlistUrl,
    coverImageUrl: cleaned.coverImageUrl,
    status: cleaned.status,
    startDate: cleaned.startDate,
    endDate: cleaned.endDate,
  };
}

function validateDates(startDate: string, endDate: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
    throw new Error('Choose a start and end date.');
  }
  if (startDate > endDate) throw new Error('The end date must be on or after the start date.');
}

export async function generateUniqueSlug(title: string): Promise<string> {
  const base = slugify(title).slice(0, 40) || 'campaign';
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const suffix = Math.random().toString(36).slice(2, 7);
    const candidate = `${base}-${suffix}`.slice(0, 78);
    const snap = await getDoc(publicCampaignRef(candidate));
    if (!snap.exists()) return candidate;
  }
  throw new Error('Could not create a unique campaign link. Please try again.');
}

export interface CreateCampaignResult {
  id: string;
  slug: string;
}

/**
 * Create a campaign: private workspace doc under users/{uid}/campaigns and a
 * sanitised public mirror at publicCampaigns/{slug} for the landing page.
 */
export async function createCampaign(uid: string, ownerName: string, draft: CampaignDraft): Promise<CreateCampaignResult> {
  validateDates(draft.startDate, draft.endDate);
  if (!draft.playlistId) throw new Error('Choose the playlist this campaign promotes.');
  if (!draft.title.trim()) throw new Error('Give the campaign a title.');

  const slug = await generateUniqueSlug(draft.title);
  const now = Timestamp.now();
  const cleaned = cleanDraft(draft);
  const campaignDoc = doc(collection(db, 'users', uid, 'campaigns'));
  const batch = writeBatch(db);

  batch.set(campaignDoc, {
    ...cleaned,
    slug,
    visitCount: 0,
    ownerId: uid,
    ownerName: ownerName.slice(0, 120),
    goal: (draft.goal ?? '').slice(0, 200),
    createdAt: now,
    updatedAt: now,
  });
  batch.set(publicCampaignRef(slug), {
    ...publicContent(draft),
    slug,
    campaignId: campaignDoc.id,
    ownerId: uid,
    ownerName: ownerName.slice(0, 120),
    visitCount: 0,
    dailyVisits: {},
    createdAt: now,
    updatedAt: now,
  });
  await batch.commit();
  return { id: campaignDoc.id, slug };
}

/**
 * Update campaign content in both docs. Visit counters are owned by the
 * `trackCampaignVisit` Cloud Function and are intentionally never written here
 * (the public doc rules reject client changes to them).
 */
export async function updateCampaign(uid: string, campaignId: string, update: CampaignUpdate): Promise<void> {
  validateDates(update.startDate, update.endDate);
  if (!update.playlistId) throw new Error('Choose the playlist this campaign promotes.');
  if (!update.title.trim()) throw new Error('Give the campaign a title.');
  const now = Timestamp.now();
  const cleaned = cleanDraft(update);
  const batch = writeBatch(db);
  batch.update(campaignRef(uid, campaignId), {
    ...cleaned,
    goal: (update.goal ?? '').slice(0, 200),
    updatedAt: now,
  });
  batch.update(publicCampaignRef(update.slug), { ...publicContent(update), updatedAt: now });
  await batch.commit();
}

/** Delete a campaign and its public landing page (visits are deleted with it). */
export async function deleteCampaign(uid: string, campaignId: string, slug: string): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(campaignRef(uid, campaignId));
  batch.delete(publicCampaignRef(slug));
  await batch.commit();
}

/** Convenience: change only the status. */
export async function setCampaignStatus(uid: string, campaign: Pick<Campaign, 'id' | 'slug' | 'title' | 'description' | 'playlistId' | 'playlistName' | 'playlistImage' | 'playlistUrl' | 'coverImageUrl' | 'startDate' | 'endDate' | 'channels'>, status: CampaignStatus): Promise<void> {
  await updateCampaign(uid, campaign.id, {
    slug: campaign.slug,
    title: campaign.title,
    description: campaign.description,
    playlistId: campaign.playlistId,
    playlistName: campaign.playlistName,
    playlistImage: campaign.playlistImage,
    playlistUrl: campaign.playlistUrl,
    coverImageUrl: campaign.coverImageUrl,
    status,
    startDate: campaign.startDate,
    endDate: campaign.endDate,
    channels: campaign.channels,
  });
}

function mapCampaign(id: string, data: Record<string, unknown>): Campaign {
  return {
    id,
    title: (data.title as string) ?? 'Untitled campaign',
    description: (data.description as string) ?? '',
    playlistId: (data.playlistId as string) ?? '',
    playlistName: (data.playlistName as string) ?? '',
    playlistImage: (data.playlistImage as string | null) ?? null,
    playlistUrl: (data.playlistUrl as string | null) ?? null,
    coverImageUrl: (data.coverImageUrl as string | null) ?? null,
    status: VALID_STATUSES.includes(data.status as CampaignStatus) ? (data.status as CampaignStatus) : 'draft',
    startDate: (data.startDate as string) ?? '',
    endDate: (data.endDate as string) ?? '',
    slug: (data.slug as string) ?? '',
    visitCount: typeof data.visitCount === 'number' ? data.visitCount : 0,
    ownerId: (data.ownerId as string) ?? '',
    ownerName: (data.ownerName as string | null) ?? null,
    channels: Array.isArray(data.channels) ? (data.channels as string[]) : [],
    createdAt: (data.createdAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
    updatedAt: (data.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
  };
}

export function subscribeCampaigns(uid: string, onData: (campaigns: Campaign[]) => void, onError?: (error: Error) => void): Unsubscribe {
  const q = query(collection(db, 'users', uid, 'campaigns'), orderBy('updatedAt', 'desc'), fsLimit(200));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((entry) => mapCampaign(entry.id, entry.data()))),
    (error) => onError?.(error),
  );
}

export function mapPublicCampaign(slug: string, data: Record<string, unknown>): PublicCampaign {
  const rawDaily = data.dailyVisits;
  const dailyVisits: Record<string, number> = {};
  if (rawDaily && typeof rawDaily === 'object') {
    for (const [key, value] of Object.entries(rawDaily as Record<string, unknown>)) {
      if (typeof value === 'number') dailyVisits[key] = value;
    }
  }
  return {
    slug,
    ownerId: (data.ownerId as string) ?? '',
    ownerName: (data.ownerName as string | null) ?? null,
    title: (data.title as string) ?? 'Untitled campaign',
    description: (data.description as string) ?? '',
    playlistId: (data.playlistId as string) ?? '',
    playlistName: (data.playlistName as string) ?? '',
    playlistImage: (data.playlistImage as string | null) ?? null,
    playlistUrl: (data.playlistUrl as string | null) ?? null,
    coverImageUrl: (data.coverImageUrl as string | null) ?? null,
    status: VALID_STATUSES.includes(data.status as CampaignStatus) ? (data.status as CampaignStatus) : 'draft',
    startDate: (data.startDate as string) ?? '',
    endDate: (data.endDate as string) ?? '',
    visitCount: typeof data.visitCount === 'number' ? data.visitCount : 0,
    dailyVisits,
    lastVisitAt: typeof data.lastVisitAt === 'number' ? data.lastVisitAt : null,
    createdAt: (data.createdAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
    updatedAt: (data.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.() ?? null,
  };
}

export async function fetchPublicCampaign(slug: string): Promise<PublicCampaign | null> {
  const snap = await getDoc(publicCampaignRef(slug));
  if (!snap.exists()) return null;
  return mapPublicCampaign(slug, snap.data());
}

export function subscribePublicCampaign(slug: string, onData: (campaign: PublicCampaign | null) => void, onError?: (error: Error) => void): Unsubscribe {
  return onSnapshot(
    publicCampaignRef(slug),
    (snap) => onData(snap.exists() ? mapPublicCampaign(slug, snap.data()) : null),
    (error) => onError?.(error),
  );
}

export { deleteDoc };
