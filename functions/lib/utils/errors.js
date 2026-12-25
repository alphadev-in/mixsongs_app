"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppError = void 0;
exports.toHttpsError = toHttpsError;
const https_1 = require("firebase-functions/v2/https");
const zod_1 = require("zod");
/**
 * Domain error raised by the Spotify client, token store and campaign logic.
 * `toHttpsError` converts it into a Callable Function error whose `details`
 * the browser SDK exposes to the client (see src/lib/errors.ts).
 */
class AppError extends Error {
    code;
    retryAfter;
    httpStatus;
    constructor(code, message, options = {}) {
        super(message);
        this.name = 'AppError';
        this.code = code;
        this.retryAfter = options.retryAfter ?? null;
        this.httpStatus = options.httpStatus ?? null;
    }
}
exports.AppError = AppError;
const HTTPS_CODE = {
    invalid_request: 'invalid-argument',
    bad_request: 'invalid-argument',
    unauthenticated: 'unauthenticated',
    not_configured: 'failed-precondition',
    reauth: 'failed-precondition',
    forbidden: 'permission-denied',
    not_allowlisted: 'permission-denied',
    not_found: 'not-found',
    rate_limited: 'resource-exhausted',
    quota: 'resource-exhausted',
    unavailable: 'unavailable',
    internal: 'internal',
};
function toHttpsError(error) {
    if (error instanceof https_1.HttpsError)
        return error;
    if (error instanceof zod_1.ZodError) {
        const first = error.issues[0];
        const path = first?.path?.length ? `${first.path.join('.')}: ` : '';
        return new https_1.HttpsError('invalid-argument', `${path}${first?.message ?? 'Invalid request.'}`, {
            code: 'invalid_request',
        });
    }
    if (error instanceof AppError) {
        return new https_1.HttpsError(HTTPS_CODE[error.code], error.message, {
            code: error.code,
            retryAfter: error.retryAfter,
        });
    }
    console.error('[mixsongs] Unhandled function error:', error);
    return new https_1.HttpsError('internal', 'Something went wrong on the server. Please try again.', {
        code: 'internal',
    });
}
//# sourceMappingURL=errors.js.map