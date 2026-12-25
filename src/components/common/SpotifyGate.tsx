import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { AlertTriangle, Unplug } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { ConnectSpotifyButton } from '@/components/common/ConnectSpotifyButton';
import { EmptyState, SkeletonRows } from '@/components/ui/primitives';

/**
 * Gate for pages that need live Spotify access. Shows an honest empty state
 * with a connect/reconnect CTA instead of failing API calls.
 */
export function SpotifyGate({ children, title, description }: { children: ReactNode; title?: string; description?: string }) {
  const location = useLocation();
  const connection = useAuthStore((state) => state.connection);
  const loaded = useAuthStore((state) => state.connectionLoaded);

  if (!loaded) return <SkeletonRows rows={5} />;

  if (!connection.connected) {
    const needsReauth = connection.needsReauth;
    return (
      <EmptyState
        icon={needsReauth ? AlertTriangle : Unplug}
        title={title ?? (needsReauth ? 'Reconnect your Spotify account' : 'Connect Spotify to continue')}
        description={
          description ??
          (needsReauth
            ? 'Your Spotify authorization expired or was revoked. Reconnect to keep managing your playlists — your MixSongs workspace data stays intact.'
            : 'This page uses live data from your Spotify account. Connect Spotify once and MixSongs will securely keep your session on the server.')
        }
        action={<ConnectSpotifyButton returnTo={`${location.pathname}${location.search}`} label={needsReauth ? 'Reconnect Spotify' : 'Connect Spotify'} />}
      />
    );
  }

  return <>{children}</>;
}
