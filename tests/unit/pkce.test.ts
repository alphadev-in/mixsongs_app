import { describe, expect, it } from 'vitest';
import {
  base64UrlEncode,
  buildAuthorizeUrl,
  generateCodeChallenge,
  generateCodeVerifier,
  generateRandomString,
  safeReturnTo,
} from '@/spotify/pkce';

describe('PKCE helpers', () => {
  it('matches the RFC 7636 Appendix B S256 test vector', async () => {
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    await expect(generateCodeChallenge(verifier)).resolves.toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  it('base64url-encodes without padding or unsafe characters', () => {
    const encoded = base64UrlEncode(new Uint8Array([251, 255, 191, 0]));
    expect(encoded).toBe('-_-_AA');
    expect(encoded).not.toMatch(/[+/=]/);
  });

  it('generates verifiers within RFC 7636 length and charset rules', () => {
    const verifier = generateCodeVerifier();
    expect(verifier.length).toBeGreaterThanOrEqual(43);
    expect(verifier.length).toBeLessThanOrEqual(128);
    expect(verifier).toMatch(/^[A-Za-z0-9\-._~]+$/);
    expect(generateCodeVerifier()).not.toBe(verifier);
    expect(generateRandomString(16).length).toBeLessThanOrEqual(22);
  });

  it('builds an authorize URL with S256 and all required scopes', () => {
    const url = new URL(
      buildAuthorizeUrl({
        authorizeBaseUrl: 'https://accounts.spotify.com/',
        clientId: 'client-123',
        redirectUri: 'http://127.0.0.1:5173/auth/spotify/callback',
        state: 'state-xyz',
        codeChallenge: 'challenge-abc',
      }),
    );
    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(url.searchParams.get('response_type')).toBe('code');
    expect(url.searchParams.get('client_id')).toBe('client-123');
    expect(url.searchParams.get('redirect_uri')).toBe('http://127.0.0.1:5173/auth/spotify/callback');
    expect(url.searchParams.get('state')).toBe('state-xyz');
    expect(url.searchParams.get('code_challenge')).toBe('challenge-abc');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    const scopes = (url.searchParams.get('scope') ?? '').split(' ');
    expect(scopes).toEqual(
      expect.arrayContaining([
        'user-read-private',
        'playlist-read-private',
        'playlist-modify-public',
        'playlist-modify-private',
        'ugc-image-upload',
      ]),
    );
    expect(url.searchParams.has('client_secret')).toBe(false);
  });

  it('only allows internal return paths', () => {
    expect(safeReturnTo('/playlists/abc?tab=tracks')).toBe('/playlists/abc?tab=tracks');
    expect(safeReturnTo('https://evil.example')).toBe('/dashboard');
    expect(safeReturnTo('//evil.example/path')).toBe('/dashboard');
    expect(safeReturnTo('')).toBe('/dashboard');
    expect(safeReturnTo(null, '/playlists')).toBe('/playlists');
  });
});
