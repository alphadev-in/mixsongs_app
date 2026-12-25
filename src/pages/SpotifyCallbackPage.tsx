import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Music2 } from 'lucide-react';
import { Button, ErrorState, Spinner } from '@/components/ui/primitives';
import { exchangeSpotifyCode } from '@/spotify/api';
import { clearPkceSession, readPkceSession, safeReturnTo } from '@/spotify/pkce';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/uiStore';
import { logActivity } from '@/services/activity';
import { getErrorMessage } from '@/lib/errors';

type Phase = 'working' | 'error';

export function SpotifyCallbackPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { success } = useToast();
  const [phase, setPhase] = useState<Phase>('working');
  const [error, setError] = useState<unknown>(null);
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;

    const run = async () => {
      const session = readPkceSession();
      // The PKCE verifier/state are single-use and are cleared no matter what.
      clearPkceSession();

      const oauthError = params.get('error');
      if (oauthError) {
        setError(
          new Error(
            oauthError === 'access_denied'
              ? 'Spotify authorization was cancelled. MixSongs needs your permission to manage playlists.'
              : `Spotify returned an authorization error: ${oauthError}`,
          ),
        );
        setPhase('error');
        return;
      }

      const code = params.get('code');
      const state = params.get('state');
      if (!code || !state) {
        setError(new Error('This callback link is missing the authorization code. Start the connection again from MixSongs.'));
        setPhase('error');
        return;
      }
      if (!session || session.state !== state) {
        setError(
          new Error(
            'The Spotify sign-in response did not match this browser session. This can happen if the tab was closed or the link was opened elsewhere. Start the connection again.',
          ),
        );
        setPhase('error');
        return;
      }

      try {
        const connection = await exchangeSpotifyCode({
          code,
          codeVerifier: session.verifier,
          redirectUri: session.redirectUri,
        });
        useAuthStore.getState().setConnection(connection);
        const uid = useAuthStore.getState().user?.uid;
        if (uid) {
          await logActivity(uid, {
            action: 'spotify.connected',
            category: 'spotify',
            title: 'Connected Spotify account',
            description: connection.displayName ? `Connected as ${connection.displayName}.` : undefined,
            entityId: connection.spotifyUserId ?? uid,
            entityType: 'spotify',
            metadata: {},
          });
        }
        success('Spotify connected', connection.displayName ? `Signed in as ${connection.displayName}.` : 'Your account is ready.');
        navigate(safeReturnTo(session.returnTo), { replace: true });
      } catch (err) {
        setError(err);
        setPhase('error');
      }
    };

    void run();
  }, [navigate, params, success]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center text-center">
      {phase === 'working' ? (
        <div className="surface w-full p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Music2 className="h-7 w-7 animate-pulse" aria-hidden />
          </div>
          <h1 className="mt-5 font-display text-xl font-semibold text-foreground">Finishing your Spotify connection</h1>
          <p className="mt-2 text-sm text-muted">
            Exchanging the authorization code on the server and storing your tokens securely. This only takes a moment.
          </p>
          <div className="mt-6 flex justify-center">
            <Spinner label="Connecting…" />
          </div>
        </div>
      ) : (
        <div className="w-full">
          <ErrorState error={error} />
          <p className="mt-4 text-sm text-muted">{getErrorMessage(error)}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Button onClick={() => navigate('/spotify', { replace: true })}>Back to Spotify connection</Button>
            <Button variant="outline" onClick={() => navigate('/dashboard', { replace: true })}>
              Go to dashboard
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
