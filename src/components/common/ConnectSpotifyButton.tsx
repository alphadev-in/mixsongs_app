import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Button, type ButtonProps } from '@/components/ui/primitives';
import { SpotifyIcon } from '@/components/common/icons';
import { startSpotifyAuthorization } from '@/spotify/pkce';
import { useToast } from '@/store/uiStore';

/** Starts the Spotify PKCE flow, returning to the current page afterwards. */
export function ConnectSpotifyButton({
  returnTo,
  label = 'Connect Spotify',
  variant = 'spotify',
  size = 'md',
  className,
}: {
  returnTo?: string;
  label?: string;
  variant?: ButtonProps['variant'];
  size?: ButtonProps['size'];
  className?: string;
}) {
  const location = useLocation();
  const [loading, setLoading] = useState(false);
  const { error } = useToast();

  const handleClick = async () => {
    setLoading(true);
    try {
      const target = returnTo ?? `${location.pathname}${location.search}`;
      const url = await startSpotifyAuthorization(target);
      window.location.assign(url);
    } catch (err) {
      error('Could not start Spotify connection', err instanceof Error ? err.message : 'Please try again.');
      setLoading(false);
    }
  };

  return (
    <Button variant={variant} size={size} className={className} onClick={handleClick} loading={loading}>
      {!loading ? <SpotifyIcon /> : null}
      {label}
    </Button>
  );
}
