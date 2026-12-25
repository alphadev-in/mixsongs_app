import { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  ArrowDownUp,
  BarChart3,
  History,
  LayoutDashboard,
  ListMusic,
  Megaphone,
  Music2,
  Settings,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import { Logo } from '@/components/common/icons';
import { Avatar, Button } from '@/components/ui/primitives';
import { ConnectSpotifyButton } from '@/components/common/ConnectSpotifyButton';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';
import { cn } from '@/lib/utils';

const NAV_GROUPS = [
  {
    label: 'Overview',
    items: [{ to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard }],
  },
  {
    label: 'Library',
    items: [
      { to: '/playlists', label: 'My Playlists', icon: ListMusic },
      { to: '/artists', label: 'Artists', icon: Users },
      { to: '/tracks', label: 'Track Library', icon: Music2 },
    ],
  },
  {
    label: 'Create & Move',
    items: [
      { to: '/smart-playlist', label: 'Smart Builder', icon: Sparkles },
      { to: '/import-export', label: 'Import / Export', icon: ArrowDownUp },
    ],
  },
  {
    label: 'Growth',
    items: [
      { to: '/campaigns', label: 'Campaigns', icon: Megaphone },
      { to: '/analytics', label: 'Analytics', icon: BarChart3 },
    ],
  },
  {
    label: 'Workspace',
    items: [
      { to: '/activity', label: 'Activity', icon: History },
      { to: '/settings', label: 'Settings', icon: Settings },
      { to: '/profile', label: 'Profile', icon: User },
    ],
  },
];

export function Sidebar() {
  const location = useLocation();
  const open = useUiStore((state) => state.sidebarOpen);
  const setOpen = useUiStore((state) => state.setSidebarOpen);
  const connection = useAuthStore((state) => state.connection);
  const connectionLoaded = useAuthStore((state) => state.connectionLoaded);
  const profile = useAuthStore((state) => state.profile);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname, setOpen]);

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <NavLink to="/dashboard" className="focus-ring rounded-lg" aria-label="MixSongs dashboard">
          <Logo />
        </NavLink>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg p-1.5 text-muted hover:bg-elevated hover:text-foreground lg:hidden"
          aria-label="Close navigation"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.label}>
            <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted/70">{group.label}</p>
            <ul className="space-y-0.5">
              {group.items.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) =>
                      cn(
                        'group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                        isActive
                          ? 'bg-primary/10 text-foreground'
                          : 'text-muted hover:bg-elevated/60 hover:text-foreground',
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive ? <span className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-primary" /> : null}
                        <item.icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-primary' : 'text-muted group-hover:text-foreground')} aria-hidden />
                        {item.label}
                      </>
                    )}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        {connectionLoaded && connection.connected ? (
          <div className="rounded-xl border border-border bg-card p-3">
            <div className="flex items-center gap-2.5">
              <Avatar src={connection.image} name={connection.displayName || profile?.name} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold text-foreground">{connection.displayName || 'Spotify connected'}</p>
                <p className="flex items-center gap-1.5 text-[11px] text-muted">
                  <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                  Spotify connected
                </p>
              </div>
            </div>
          </div>
        ) : connectionLoaded ? (
          <div className="rounded-xl border border-border bg-card p-3">
            <p className="text-[13px] font-semibold text-foreground">
              {connection.needsReauth ? 'Spotify needs reconnecting' : 'Connect your Spotify'}
            </p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              {connection.needsReauth
                ? 'Your authorization expired or was revoked.'
                : 'Playlists, artists and tracks need a Spotify connection.'}
            </p>
            <ConnectSpotifyButton size="sm" className="mt-2.5 w-full" label={connection.needsReauth ? 'Reconnect' : 'Connect Spotify'} />
          </div>
        ) : (
          <div className="h-[74px] animate-pulse rounded-xl bg-elevated" />
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[260px] border-r border-border bg-sidebar lg:block">{content}</aside>

      <div
        className={cn(
          'fixed inset-0 z-50 bg-black/60 backdrop-blur-sm transition-opacity lg:hidden',
          open ? 'opacity-100' : 'pointer-events-none opacity-0',
        )}
        onClick={() => setOpen(false)}
        aria-hidden
      />
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-[276px] max-w-[85vw] border-r border-border bg-sidebar shadow-lift transition-transform duration-200 lg:hidden',
          open ? 'translate-x-0' : '-translate-x-full',
        )}
        aria-hidden={!open}
      >
        {content}
      </aside>
    </>
  );
}

export { Button };
