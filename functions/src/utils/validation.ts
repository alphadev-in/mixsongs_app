import { z } from 'zod';

/**
 * Spotify IDs are 22-character base64url strings in production. The slightly
 * wider pattern keeps local fixtures and future ID formats working while
 * guaranteeing the value is safe to interpolate into a URL path.
 */
export const spotifyId = z
  .string()
  .trim()
  .min(1, 'ID is required.')
  .max(64, 'ID is too long.')
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid Spotify ID.');

export const spotifyItemUri = z
  .string()
  .trim()
  .regex(/^spotify:(track|episode):[A-Za-z0-9_-]+$/, 'Only Spotify track or episode URIs are supported.');

export const anySpotifyUri = z
  .string()
  .trim()
  .regex(/^spotify:(track|episode|local):[A-Za-z0-9:_-]+$/, 'Invalid Spotify URI.');

export const spotifyUriList = (max: number) =>
  z
    .array(spotifyItemUri)
    .min(1, 'Select at least one track.')
    .max(max, `A maximum of ${max} tracks can be sent at once.`);

export function parseInput<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data ?? {});
}
