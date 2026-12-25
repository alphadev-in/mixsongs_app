import { HttpsError } from 'firebase-functions/v2/https';
import { ZodError } from 'zod';

export type AppErrorCode =
  | 'invalid_request'
  | 'bad_request'
  | 'unauthenticated'
  | 'not_configured'
  | 'reauth'
  | 'forbidden'
  | 'not_allowlisted'
  | 'not_found'
  | 'rate_limited'
  | 'quota'
  | 'unavailable'
  | 'internal';

/**
 * Domain error raised by the Spotify client, token store and campaign logic.
 * `toHttpsError` converts it into a Callable Function error whose `details`
 * the browser SDK exposes to the client (see src/lib/errors.ts).
 */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly retryAfter: number | null;
  readonly httpStatus: number | null;

  constructor(
    code: AppErrorCode,
    message: string,
    options: { retryAfter?: number | null; httpStatus?: number | null } = {},
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.retryAfter = options.retryAfter ?? null;
    this.httpStatus = options.httpStatus ?? null;
  }
}

const HTTPS_CODE: Record<AppErrorCode, ConstructorParameters<typeof HttpsError>[0]> = {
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

export function toHttpsError(error: unknown): HttpsError {
  if (error instanceof HttpsError) return error;
  if (error instanceof ZodError) {
    const first = error.issues[0];
    const path = first?.path?.length ? `${first.path.join('.')}: ` : '';
    return new HttpsError('invalid-argument', `${path}${first?.message ?? 'Invalid request.'}`, {
      code: 'invalid_request',
    });
  }
  if (error instanceof AppError) {
    return new HttpsError(HTTPS_CODE[error.code], error.message, {
      code: error.code,
      retryAfter: error.retryAfter,
    });
  }
  console.error('[mixsongs] Unhandled function error:', error);
  return new HttpsError('internal', 'Something went wrong on the server. Please try again.', {
    code: 'internal',
  });
}
