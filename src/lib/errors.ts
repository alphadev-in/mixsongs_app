import { FirebaseError } from 'firebase/app';

/**
 * Client-side error model. Cloud Functions attach `details.code` to every
 * HttpsError they throw (see functions/src/utils/errors.ts); this module maps
 * Firebase SDK errors into stable codes the UI can act on.
 */
export type ClientErrorCode =
  | 'reauth'
  | 'not_configured'
  | 'not_allowlisted'
  | 'forbidden'
  | 'not_found'
  | 'rate_limited'
  | 'quota'
  | 'unavailable'
  | 'invalid_request'
  | 'bad_request'
  | 'unauthenticated'
  | 'internal'
  | 'network'
  | 'unknown';

export class AppClientError extends Error {
  readonly code: ClientErrorCode;
  readonly retryAfter: number | null;

  constructor(code: ClientErrorCode, message: string, retryAfter: number | null = null) {
    super(message);
    this.name = 'AppClientError';
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

const HTTPS_TO_CODE: Record<string, ClientErrorCode> = {
  'functions/invalid-argument': 'invalid_request',
  'functions/failed-precondition': 'invalid_request',
  'functions/permission-denied': 'forbidden',
  'functions/not-found': 'not_found',
  'functions/resource-exhausted': 'rate_limited',
  'functions/unavailable': 'unavailable',
  'functions/unauthenticated': 'unauthenticated',
  'functions/internal': 'internal',
  'functions/deadline-exceeded': 'unavailable',
};

const KNOWN_CODES: ClientErrorCode[] = [
  'reauth',
  'not_configured',
  'not_allowlisted',
  'forbidden',
  'not_found',
  'rate_limited',
  'quota',
  'unavailable',
  'invalid_request',
  'bad_request',
  'unauthenticated',
  'internal',
  'network',
  'unknown',
];

export function normalizeFunctionError(error: unknown): AppClientError {
  if (error instanceof AppClientError) return error;

  if (error instanceof FirebaseError) {
    const details = (error as FirebaseError & { details?: { code?: string; retryAfter?: number | null } }).details;
    const detailCode = details?.code;
    const code: ClientErrorCode = detailCode && (KNOWN_CODES as string[]).includes(detailCode)
      ? (detailCode as ClientErrorCode)
      : HTTPS_TO_CODE[error.code] ?? 'unknown';
    const retryAfter = typeof details?.retryAfter === 'number' ? details.retryAfter : null;
    const fallback = DEFAULT_MESSAGES[code] ?? error.message;
    // Callable errors carry our message; transport errors carry SDK text.
    const message = error.message && !error.message.startsWith('Firebase:') ? error.message : fallback;
    return new AppClientError(code, message, retryAfter);
  }

  if (error instanceof TypeError) {
    return new AppClientError('network', 'Network request failed. Check your connection and try again.');
  }

  if (error instanceof Error) {
    return new AppClientError('unknown', error.message || 'Something went wrong.');
  }

  return new AppClientError('unknown', 'Something went wrong. Please try again.');
}

const DEFAULT_MESSAGES: Partial<Record<ClientErrorCode, string>> = {
  reauth: 'Reconnect your Spotify account to continue.',
  not_configured: 'Spotify is temporarily unavailable. Please try again later.',
  not_allowlisted: 'This Spotify account cannot be connected right now.',
  forbidden: 'Spotify did not allow this request.',
  not_found: 'Spotify could not find this item.',
  rate_limited: 'Spotify is busy right now. Please wait a moment and try again.',
  quota: 'Spotify is temporarily unavailable. Please try again later.',
  unavailable: 'Spotify is temporarily unavailable.',
  invalid_request: 'This request could not be completed.',
  bad_request: 'Spotify could not complete this request.',
  unauthenticated: 'Your session has expired. Please sign in again.',
  internal: 'Something went wrong. Please try again.',
  network: 'Check your connection and try again.',
  unknown: 'Something went wrong. Please try again.',
};

export interface ErrorDescription {
  title: string;
  message: string;
  code: ClientErrorCode;
  /** Suggested next step for the UI. */
  action: 'reconnect' | 'setup' | 'retry' | 'none';
}

export function describeError(error: unknown): ErrorDescription {
  const err = error instanceof AppClientError ? error : normalizeFunctionError(error);
  switch (err.code) {
    case 'reauth':
      return { title: 'Reconnect Spotify', message: err.message, code: err.code, action: 'reconnect' };
    case 'not_configured':
      return { title: 'Spotify is unavailable', message: err.message || DEFAULT_MESSAGES.not_configured!, code: err.code, action: 'setup' };
    case 'not_allowlisted':
      return { title: 'Spotify connection unavailable', message: err.message || DEFAULT_MESSAGES.not_allowlisted!, code: err.code, action: 'reconnect' };
    case 'forbidden':
      return { title: 'Spotify permission required', message: err.message, code: err.code, action: 'none' };
    case 'not_found':
      return { title: 'Not available on Spotify', message: err.message, code: err.code, action: 'none' };
    case 'rate_limited':
      return { title: 'Spotify is busy', message: err.message, code: err.code, action: 'retry' };
    case 'quota':
      return { title: 'Spotify is temporarily unavailable', message: err.message, code: err.code, action: 'none' };
    case 'unavailable':
      return { title: 'Spotify is temporarily unavailable', message: err.message, code: err.code, action: 'retry' };
    case 'invalid_request':
    case 'bad_request':
      return { title: 'Request could not be completed', message: err.message, code: err.code, action: 'none' };
    case 'unauthenticated':
      return { title: 'Session expired', message: err.message, code: err.code, action: 'none' };
    case 'network':
      return { title: 'Connection problem', message: err.message, code: err.code, action: 'retry' };
    default:
      return { title: 'Something went wrong', message: err.message || DEFAULT_MESSAGES.unknown!, code: err.code, action: 'retry' };
  }
}

export function getErrorMessage(error: unknown): string {
  return describeError(error).message;
}

export function isSpotifyConnectionError(error: unknown): boolean {
  const code = error instanceof AppClientError ? error.code : normalizeFunctionError(error).code;
  return code === 'reauth' || code === 'not_allowlisted' || code === 'not_configured';
}
