"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.spotifyUriList = exports.anySpotifyUri = exports.spotifyItemUri = exports.spotifyId = void 0;
exports.parseInput = parseInput;
const zod_1 = require("zod");
/**
 * Spotify IDs are 22-character base64url strings in production. The slightly
 * wider pattern keeps local fixtures and future ID formats working while
 * guaranteeing the value is safe to interpolate into a URL path.
 */
exports.spotifyId = zod_1.z
    .string()
    .trim()
    .min(1, 'ID is required.')
    .max(64, 'ID is too long.')
    .regex(/^[A-Za-z0-9_-]+$/, 'Invalid Spotify ID.');
exports.spotifyItemUri = zod_1.z
    .string()
    .trim()
    .regex(/^spotify:(track|episode):[A-Za-z0-9_-]+$/, 'Only Spotify track or episode URIs are supported.');
exports.anySpotifyUri = zod_1.z
    .string()
    .trim()
    .regex(/^spotify:(track|episode|local):[A-Za-z0-9:_-]+$/, 'Invalid Spotify URI.');
const spotifyUriList = (max) => zod_1.z
    .array(exports.spotifyItemUri)
    .min(1, 'Select at least one track.')
    .max(max, `A maximum of ${max} tracks can be sent at once.`);
exports.spotifyUriList = spotifyUriList;
function parseInput(schema, data) {
    return schema.parse(data ?? {});
}
//# sourceMappingURL=validation.js.map