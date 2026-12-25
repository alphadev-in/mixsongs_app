import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, Menu, Monitor, Moon, Settings, Sun, User as UserIcon, AlertTriangle } from 'lucide-react';
import { Avatar } from '@/components/ui/primitives';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/overlays';
import { ConnectSpotifyButton } from '@/components/common/ConnectSpotifyButton';
import { useAuth } from '@/hooks/useAuth';
import { useAuthStore } from '@/store/authStore';
import { useToast, useUiStore } from '@/store/uiStore';
import type { ThemePreference } from '@/types/models';
import { cn } from '@/lib/utils';

const THEME_ORDER: ThemePreference[] = ['dark', 'light', 'system'];
const THEME_ICON = { dark: Moon, light: Sun, system: Monitor } as const;
const THEME_LABEL = { dark: 'Dark theme', light: 'Light theme', system: 'System theme' } as const;

export function Topbar() {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const profile = useAuthStore((state) => state.profile);
  const user = useAuthStore((state) => state.user);
  const connection = useAuthStore((state) => state.connection);
  const connectionLoaded = useAuthStore((state) => state.connectionLoaded);
  const toggleSidebar = useUiStore((state) => state.toggleSidebar);
  const theme = useUiStore((state) => state.theme);
  const setTheme = useUiStore((state) => state.setTheme);
  const { error } = useToast();

  const ThemeIcon = THEME_ICON[theme];
  const name = profile?.name || user?.displayName || 'Account';
  const email = profile?.email || user?.email || '';

  const cycleTheme = () => {
    const next = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
    setTheme(next);
  };

  const handleSignOut = async () => {
    try {
      await signOut();
      navigate('/login', { replace: true });
    } catch (err) {
      error('Could not sign out', err instanceof Error ? err.message : undefined);
    }
  };

  return (
    <header className="glass sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-border/70 px-4 sm:px-6 lg:px-8">
      <button
        type="button"
        onClick={toggleSidebar}
        className="focus-ring rounded-xl p-2 text-muted transition hover:bg-elevated hover:text-foreground lg:hidden"
        aria-label="Open navigation"
      >
        <Menu className="h-5 w-5" />
      </button>

      <Link to="/dashboard" className="font-display text-base font-semibold text-foreground lg:hidden">
        MixSongs
      </Link>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2.5">
        {connectionLoaded ? (
          connection.connected ? (
            <Link
              to="/spotify"
              className="hidden items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition hover:bg-primary/15 sm:inline-flex"
              title={`Spotify account: ${connection.displayName ?? 'connected'}`}
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
              </span>
              Spotify connected
            </Link>
          ) : connection.needsReauth ? (
            <Link
              to="/spotify"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-600 transition hover:bg-amber-500/15 dark:text-amber-300"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Reconnect Spotify
            </Link>
          ) : (
            <ConnectSpotifyButton size="sm" className="hidden sm:inline-flex" label="Connect Spotify" />
          )
        ) : null}

        <button
          type="button"
          onClick={cycleTheme}
          className="focus-ring rounded-xl p-2 text-muted transition hover:bg-elevated hover:text-foreground"
          aria-label={`${THEME_LABEL[theme]} — switch theme`}
          title={`${THEME_LABEL[theme]} (click to change)`}
        >
          <ThemeIcon className="h-[18px] w-[18px]" />
        </button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="focus-ring flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-1 pr-2 transition hover:border-primary/30"
              aria-label="Account menu"
            >
              <Avatar src={profile?.photoURL || user?.photoURL} name={name} size="sm" />
              <span className="hidden max-w-[120px] truncate text-sm font-medium text-foreground md:block">{name}</span>
              <ChevronDown className="h-3.5 w-3.5 text-muted" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            <DropdownMenuLabel>Signed in as</DropdownMenuLabel>
            <div className="px-2.5 pb-2">
              <p className="truncate text-sm font-semibold text-foreground">{name}</p>
              <p className="truncate text-xs text-muted">{email}</p>
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/profile">
                <UserIcon className="h-4 w-4" /> Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/settings">
                <Settings className="h-4 w-4" /> Settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/spotify">
                <span className={cn('h-2 w-2 rounded-full', connection.connected ? 'bg-primary' : 'bg-muted')} /> Spotify connection
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem destructive onSelect={() => void handleSignOut()}>
              <LogOut className="h-4 w-4" /> Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
