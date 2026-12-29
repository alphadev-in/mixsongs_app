import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle, CalendarDays, CheckCircle2, ShieldCheck, Unplug, XCircle } from 'lucide-react';
import { PageHeader, Avatar, Badge, Button, Card, CardContent, CardHeader, CardTitle, CardDescription, EmptyState } from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/dialog';
import { ConnectSpotifyButton } from '@/components/common/ConnectSpotifyButton';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/uiStore';
import { disconnectSpotifyAccount } from '@/spotify/api';
import { isSpotifyConfigured } from '@/spotify/pkce';
import { SPOTIFY_SCOPES } from '@/lib/constants';
import { formatDate, relativeTime } from '@/lib/utils';
import { logActivity } from '@/services/activity';
import { getErrorMessage } from '@/lib/errors';

function planLabel(product: string): string {
  if (!product) return '';
  return product.charAt(0).toUpperCase() + product.slice(1);
}

export function SpotifyConnectPage() {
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
        description: 'Spotify access was removed from MixSongs.',
        entityId: uid,
        entityType: 'spotify',
        metadata: {},
      });
      success('Spotify disconnected', 'Your Spotify access has been removed. Your saved items are unchanged.');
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
        eyebrow="Connections"
        title="Spotify"
        description="Connect your Spotify account to sync playlists and manage artists and tracks in MixSongs. You can disconnect at any time."
      />

      {!configured ? (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p className="leading-relaxed">Spotify connection is temporarily unavailable. Please try again later.</p>
        </div>
      ) : null}

      {!loaded ? (
        <div className="surface h-48 animate-pulse" />
      ) : connection.connected ? (
        <div className="space-y-5">
          {connection.needsReauth ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>Your Spotify connection needs to be renewed. Reconnect to keep using playlist features.</p>
            </div>
          ) : null}

          <Card>
            <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
              <Avatar src={connection.image} name={connection.displayName || 'Spotify user'} size="xl" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display text-xl font-semibold text-foreground">{connection.displayName || 'Spotify account'}</h2>
                  <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Connected</Badge>
                  {connection.product ? <Badge tone="neutral">{planLabel(connection.product)}</Badge> : null}
                </div>
                <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  {connection.country ? <span>Region: {connection.country}</span> : null}
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarDays className="h-3.5 w-3.5" /> Connected {connection.connectedAt ? formatDate(connection.connectedAt) : 'recently'}
                  </span>
                </p>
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
                  <CardTitle>Connection status</CardTitle>
                  <CardDescription>Your Spotify access is kept active automatically.</CardDescription>
                </div>
                <ShieldCheck className="h-4 w-4 text-muted" aria-hidden />
              </CardHeader>
              <CardContent className="space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted">Status</span>
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <span className="h-2 w-2 rounded-full bg-primary" /> Connected
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-muted">Last checked</span>
                  <span className="font-medium text-foreground">
                    {connection.lastRefreshedAt ? relativeTime(connection.lastRefreshedAt) : 'Recently'}
                  </span>
                </div>
                <p className="rounded-lg bg-elevated/60 p-3 text-xs leading-relaxed text-muted">
                  If your Spotify access expires or you revoke it in your Spotify account, you will be asked to reconnect here.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Permissions</CardTitle>
                  <CardDescription>MixSongs only asks for the access its features need.</CardDescription>
                </div>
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
                          {!ok ? ' Not granted. Reconnect to allow.' : ''}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>

          {missingScopes.length > 0 ? (
            <div className="rounded-xl border border-border bg-card p-4 text-sm text-muted">
              Some permissions were not granted. Features that need them will show a permission message. Choose{' '}
              <span className="font-medium text-foreground">Reconnect</span> and accept all requested permissions.
            </div>
          ) : null}

          <Card>
            <CardContent className="flex flex-col gap-3 p-5 text-sm text-muted sm:flex-row sm:items-start">
              <ShieldCheck className="h-5 w-5 shrink-0 text-primary" aria-hidden />
              <p className="leading-relaxed">
                Disconnecting removes the Spotify access MixSongs stores. It does not change your Spotify playlists. More detail is
                available in our{' '}
                <Link to="/privacy" className="font-medium text-primary hover:underline">Privacy Policy</Link>, and our{' '}
                <Link to="/terms" className="font-medium text-primary hover:underline">Terms &amp; Conditions</Link>.
              </p>
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="space-y-5">
          {connection.needsReauth ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">Your Spotify connection has expired</p>
                <p className="mt-1 leading-relaxed">Reconnect to continue using Spotify features. Your saved items are safe.</p>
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
                <CardDescription>Only these permissions are requested. You can revoke them at any time in your Spotify account.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {SPOTIFY_SCOPES.map((item) => (
                <div key={item.scope} className="rounded-lg border border-border bg-background p-3">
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
        description="MixSongs will remove the Spotify access it stores. Your Spotify playlists will not be changed, and your saved playlists, artists, tracks, campaigns and activity will be kept. You can reconnect at any time."
        confirmLabel="Disconnect Spotify"
        destructive
        loading={disconnecting}
        onConfirm={handleDisconnect}
      />
    </div>
  );
}
