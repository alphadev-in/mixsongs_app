import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '@/firebase/config';

export const MAX_COVER_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/**
 * Upload a campaign cover image to Firebase Storage under
 * `users/{uid}/campaigns/{campaignId}/...` (see storage.rules).
 */
export async function uploadCampaignCover(uid: string, campaignId: string, file: File): Promise<string> {
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error('Cover images must be JPEG, PNG or WebP.');
  }
  if (file.size > MAX_COVER_BYTES) {
    throw new Error('Cover images must be 2 MB or smaller.');
  }
  const extension = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const objectRef = ref(storage, `users/${uid}/campaigns/${campaignId}/cover-${Date.now()}.${extension}`);
  await uploadBytes(objectRef, file, { contentType: file.type });
  return getDownloadURL(objectRef);
}

/** Best-effort cleanup of a previously uploaded campaign cover. */
export async function deleteCampaignCover(uid: string, url: string | null | undefined): Promise<void> {
  if (!url) return;
  if (!url.includes('/users/') || !url.includes('/campaigns/')) return;
  try {
    const objectRef = ref(storage, url);
    // Only delete files inside the current user's campaign folder.
    const decodedPath = decodeURIComponent(objectRef.fullPath);
    if (!decodedPath.startsWith(`users/${uid}/campaigns/`)) return;
    await deleteObject(objectRef);
  } catch {
    // Ignore cleanup failures (already deleted / URL from another source).
  }
}
