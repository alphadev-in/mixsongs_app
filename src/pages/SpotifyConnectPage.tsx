import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, KeyRound, RefreshCw, ShieldCheck, Unplug, XCircle } from 'lucide-react';
import { PageHeader, Avatar, Badge, Button, Card, CardContent, CardHeader, CardTitle, CardDescription, EmptyState } from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/dialog';
import { ConnectSpotifyButton } from '@/components/common/ConnectSpotifyButton';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/uiStore';
import { disconnectSpotifyAccount } from '@/spotify/api';
import { isSpotifyConfigured } from '@/spotify/pkce';
import { SPOTIFY_SCOPES } from '@/lib/constants';
import { formatDate, formatDateTime, relativeTime } from '@/lib/utils';
import { logActivity } from '@/services/activity';
import { getErrorMessage } from '@/lib/errors';

export function SpotifyConnectPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const connection = useAuthStore((state) => state.connection);
  const loaded = useAuthStore((state) => state.connectionLoaded);
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const { success, error: toastError } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const configured = isSpotifyConfigured();

  const granted = new Set(connection.scope.split(/\s+/).filter(Boolean));
  const missingScopes = SPOTIFY_SCOPES.filter((item) => !granted.has(item.scope));

  const handleDisconnect = async () => {
    if (!uid) return;
    setDisconnecting(true);
    try {
      const next = await disconnectSpotifyAccount();
      useAuthStore.getState().setConnection(next);
      await logActivity(uid, {
        action: 'spotify.disconnected',
        category: 'spotify',
        title: 'Disconnected Spotify account',
        description: 'Stored Spotify tokens were deleted from MixSongs.',
        entityId: uid,
        entityType: 'spotify',
        metadata: {},
      });
      success('Spotify disconnected', 'Your stored tokens were deleted. Workspace data is unchanged.');
    } catch (err) {
      toastError('Could not disconnect Spotify', getErrorMessage(err));
    } finally {
      setConfirmOpen(false);
      setDisconnecting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Integrations"
        title="Spotify connection"
        description="MixSongs uses Spotify's Authorization Code flow with PKCE. Your authorization code is exchanged on the server, and access and refresh tokens never reach the browser."
      />

      {!configured ? (
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">Spotify is not configured for this build</p>
            <p className="mt-1 leading-relaxed">
              Set <code className="rounded bg-black/10 px-1 dark:bg-white/10">VITE_SPOTIFY_CLIENT_ID</code> for the web app and{' '}
              <code className="rounded bg-black/10 px-1 dark:bg-white/10">SPOTIFY_CLIENT_ID</code> (plus{' '}
              <code className="rounded bg-black/10 px-1 dark:bg-white/10">SPOTIFY_CLIENT_SECRET</code>) for Cloud Functions, then register your redirect URI in the Spotify Developer Dashboard.
            </p>
          </div>
        </div>
      ) : null}

      {!loaded ? (
        <div className="surface h-48 animate-pulse" />
      ) : connection.connected ? (
        <div className="space-y-5">
          {connection.needsReauth ? (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>Spotify asked MixSongs to re-authorize this connection. Reconnect to keep using playlist features.</p>
            </div>
          ) : null}

          <Card>
            <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
              <Avatar src={connection.image} name={connection.displayName || 'Spotify user'} size="xl" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-semibold text-foreground">{connection.displayName || 'Spotify account'}</h2>
                  <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Connected</Badge>
                  {connection.product ? <Badge tone="purple">{connection.product}</Badge> : null}
                </div>
                <p className="mt-1 text-sm text-muted">
                  Spotify user ID: <span className="font-mono text-xs text-foreground/80">{connection.spotifyUserId ?? '—'}</span>
                  {connection.country ? <> · Region: {connection.country}</> : null}
                </p>
                <p className="mt-1 text-xs text-muted">Connected {relativeTime(connection.connectedAt)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <ConnectSpotifyButton label="Reconnect" variant="outline" returnTo={`${location.pathname}${location.search}`} />
                <Button variant="destructive-outline" onClick={() => setConfirmOpen(true)}>
                  <Unplug className="h-4 w-4" /> Disconnect
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-5 md:grid-cols-2">
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Session health</CardTitle>
                  <CardDescription>Tokens are refreshed automatically on the server.</CardDescription>
                </div>
                <RefreshCw className="h-4 w-4 text-muted" aria-hidden />
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <span className="flex items-center gap-2 text-muted"><Clock className="h-4 w-4" /> Access token</span>
                  <span className="text-right font-medium text-foreground">
                    {connection.tokenExpiresAt ? `Renews around ${formatDateTime(connection.tokenExpiresAt)}` : '—'}
                  </span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="flex items-center gap-2 text-muted"><RefreshCw className="h-4 w-4" /> Last refreshed</span>
                  <span className="text-right font-medium text-foreground">{connection.lastRefreshedAt ? relativeTime(connection.lastRefreshedAt) : '—'}</span>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <span className="flex items-center gap-2 text-muted"><KeyRound className="h-4 w-4" /> Refresh token</span>
                  <span className="text-right font-medium text-foreground">
                    {connection.refreshTokenExpiresAt ? `Valid until ${formatDate(connection.refreshTokenExpiresAt)}` : '—'}
                  </span>
                </div>
                <p className="rounded-xl bg-elevated/60 p-3 text-xs leading-relaxed text-muted">
                  Spotify refresh tokens expire 180 days after authorization. After that — or if you revoke access in your Spotify
                  account — you will be asked to reconnect.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Granted permissions</CardTitle>
                  <CardDescription>MixSongs only requests scopes its features use.</CardDescription>
                </div>
                <ShieldCheck className="h-4 w-4 text-primary" aria-hidden />
              </CardHeader>
              <CardContent className="space-y-2.5">
                {SPOTIFY_SCOPES.map((item) => {
                  const ok = granted.has(item.scope);
                  return (
                    <div key={item.scope} className="flex items-start gap-2.5 text-sm">
                      {ok ? (
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden />
                      ) : (
                        <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted" aria-hidden />
                      )}
                      <div>
                        <p className="font-medium text-foreground">{item.label}</p>
                        <p className="text-xs leading-relaxed text-muted">
                          {item.description}
                          {!ok ? ' — not granted; reconnect to allow.' : ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          {missingScopes.length > 0 ? (
            <div className="rounded-2xl border border-border bg-card p-4 text-sm text-muted">
              Some permissions were not granted. Features that depend on them will show a permission message. Use <span className="font-medium text-foreground">Reconnect</span> and accept every requested scope.
            </div>
          ) : null}

          <Card>
            <CardContent className="flex flex-col gap-3 p-5 text-sm text-muted sm:flex-row sm:items-center">
              <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden />
              <p className="leading-relaxed">
                <span className="font-medium text-foreground">How your tokens are protected:</span> the authorization code is exchanged inside a
                Cloud Function, access and refresh tokens are stored in a private Firestore collection that no client can read, and every
                Spotify request is proxied through the same function. Disconnecting deletes the stored tokens immediately.
              </p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-5">
          {connection.needsReauth ? (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">Your Spotify authorization expired or was revoked</p>
                <p className="mt-1 leading-relaxed">
                  MixSongs deleted the invalid tokens. Reconnect to continue using Spotify features. Your workspace data is safe.
                </p>
              </div>
            </div>
          ) : null}
          <EmptyState
            icon={Unplug}
            title={connection.needsReauth ? 'Reconnect Spotify' : 'Connect your Spotify account'}
            description="You will be taken to Spotify to approve access. MixSongs never sees your Spotify password."
            action={
              <ConnectSpotifyButton returnTo={`${location.pathname}${location.search}`} label={connection.needsReauth ? 'Reconnect Spotify' : 'Connect Spotify'} size="lg" />
            }
          />
          <Card>
            <CardHeader>
              <div>
                <CardTitle>What MixSongs will be able to do</CardTitle>
                <CardDescription>Only these permissions are requested. You can revoke them anytime from your Spotify account.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {SPOTIFY_SCOPES.map((item) => (
                <div key={item.scope} className="rounded-xl border border-border bg-background/40 p-3">
                  <p className="text-sm font-medium text-foreground">{item.label}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.description}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Disconnect Spotify?"
        description="MixSongs will delete its stored access and refresh tokens. Your Spotify playlists are not changed, and your MixSongs workspace (saved playlists, artists, tracks, campaigns, activity) is kept. You can reconnect at any time."
        confirmLabel="Disconnect Spotify"
        destructive
        loading={disconnecting}
        onConfirm={handleDisconnect}
      />
    </div>
  );
}
