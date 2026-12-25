import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDownUp,
  ArrowRight,
  Bell,
  Check,
  Globe,
  Info,
  Monitor,
  Moon,
  Palette,
  RotateCcw,
  Save,
  Settings2,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  UserRound,
  Users,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  PageHeader,
  Segmented,
  Skeleton,
} from '@/components/ui/primitives';
import { Switch } from '@/components/ui/overlays';
import { useAuthStore } from '@/store/authStore';
import { useUiStore, useToast } from '@/store/uiStore';
import { savePreferences } from '@/services/users';
import { getErrorMessage } from '@/lib/errors';
import { cn } from '@/lib/utils';
import type { Preferences, ThemePreference } from '@/types/models';

const THEME_OPTIONS: Array<{ value: ThemePreference; label: React.ReactNode; title: string }> = [
  { value: 'dark', label: <><Moon className="h-3.5 w-3.5" /> Dark</>, title: 'Use the dark MixSongs theme' },
  { value: 'light', label: <><Sun className="h-3.5 w-3.5" /> Light</>, title: 'Use the light MixSongs theme' },
  { value: 'system', label: <><Monitor className="h-3.5 w-3.5" /> System</>, title: 'Follow your device appearance setting' },
];

function samePreferences(a: Preferences, b: Preferences): boolean {
  return (
    a.theme === b.theme &&
    a.defaultPublic === b.defaultPublic &&
    a.defaultCollaborative === b.defaultCollaborative &&
    a.confirmDestructive === b.confirmDestructive &&
    a.compactRows === b.compactRows &&
    a.activityLogging === b.activityLogging
  );
}

function SettingRow({
  icon: Icon,
  title,
  description,
  checked,
  onCheckedChange,
  disabled,
  id,
}: {
  icon: typeof Bell;
  title: string;
  description: React.ReactNode;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  id: string;
}) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4 last:border-b-0">
      <div className="flex min-w-0 items-start gap-3">
        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-elevated text-muted">
          <Icon className="h-4 w-4" aria-hidden />
        </div>
        <div className="min-w-0">
          <label htmlFor={id} className="cursor-pointer text-sm font-semibold text-foreground">{title}</label>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p>
        </div>
      </div>
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label={title}
        className="mt-0.5"
      />
    </div>
  );
}

export function SettingsPage() {
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const preferences = useAuthStore((state) => state.preferences);
  const connectionLoaded = useAuthStore((state) => state.connectionLoaded);
  const connection = useAuthStore((state) => state.connection);
  const setPreferences = useAuthStore((state) => state.setPreferences);
  const setTheme = useUiStore((state) => state.setTheme);
  const { success, error: toastError, info } = useToast();

  const [draft, setDraft] = useState<Preferences>(preferences);
  const [edited, setEdited] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const dirty = useMemo(() => !samePreferences(draft, preferences), [draft, preferences]);

  // Follow server-side preference changes (first load or another tab) only
  // while the user has no unsaved local edits, so a late snapshot populates
  // the initial values but never clobbers in-progress changes.
  useEffect(() => {
    if (!edited) setDraft(preferences);
  }, [preferences, edited]);

  const update = (patch: Partial<Preferences>) => {
    setEdited(true);
    setDraft((current) => {
      const next = { ...current, ...patch };
      if (patch.theme !== undefined) setTheme(patch.theme);
      return next;
    });
  };

  const discard = () => {
    setDraft(preferences);
    setTheme(preferences.theme);
    setEdited(false);
    info('Changes discarded', 'Your saved preferences were restored.');
  };

  const save = async () => {
    if (!uid || !dirty) return;
    setSaving(true);
    try {
      const next: Preferences = { ...draft, updatedAt: new Date() };
      await savePreferences(uid, next);
      setPreferences(next);
      setEdited(false);
      setSavedAt(new Date());
      success('Settings saved', 'Your preferences are stored with your account and follow you across devices.');
    } catch (err) {
      toastError('Could not save settings', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const themeHint =
    draft.theme === 'system'
      ? 'MixSongs follows your operating system or browser appearance setting.'
      : draft.theme === 'light'
        ? 'Charts and artwork keep their own colours so data stays readable in both themes.'
        : 'The default MixSongs look: near-black surfaces with Spotify green accents.';

  if (!uid) {
    return (
      <div>
        <PageHeader eyebrow="Workspace" title="Settings" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  return (
    <div className="pb-24">
      <PageHeader
        eyebrow="Workspace"
        title="Settings"
        description="Tune how MixSongs looks and behaves. Preferences are saved to your account — Spotify permissions and account details live on their own pages."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          {/* Appearance */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><Palette className="h-4 w-4 text-primary" /> Appearance</CardTitle>
                <CardDescription>Choose how MixSongs looks on this account. Changing the theme previews it immediately — press Save to keep it.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-foreground">Theme</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">{themeHint}</p>
                </div>
                <Segmented
                  options={THEME_OPTIONS}
                  value={draft.theme}
                  onChange={(theme) => update({ theme })}
                  className="self-start sm:self-auto"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {THEME_OPTIONS.map((option) => {
                  const active = draft.theme === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => update({ theme: option.value })}
                      aria-pressed={active}
                      className={cn(
                        'group rounded-2xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60',
                        active ? 'border-primary/50 bg-primary/5' : 'border-border bg-background/40 hover:border-border hover:bg-elevated/40',
                      )}
                    >
                      <ThemeThumb theme={option.value} />
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span className={cn('text-xs font-semibold', active ? 'text-primary' : 'text-foreground')}>{option.label}</span>
                        {active ? <Check className="h-3.5 w-3.5 text-primary" aria-hidden /> : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Playlist defaults */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /> New playlist defaults</CardTitle>
                <CardDescription>Pre-fill the visibility switches on the Create Playlist page. You can always override them per playlist.</CardDescription>
              </div>
            </CardHeader>
            <div>
              <SettingRow
                id="pref-default-public"
                icon={Globe}
                title="Public new playlists"
                description="New playlists are public by default. Public and collaborative are mutually exclusive on Spotify — turning this on turns collaborative off."
                checked={draft.defaultPublic}
                onCheckedChange={(checked) =>
                  update(checked ? { defaultPublic: true, defaultCollaborative: false } : { defaultPublic: false })
                }
              />
              <SettingRow
                id="pref-default-collab"
                icon={Users}
                title="Collaborative new playlists"
                description="New playlists are private and collaborative by default, so others you invite can add tracks. Turning this on turns public off."
                checked={draft.defaultCollaborative}
                onCheckedChange={(checked) =>
                  update(checked ? { defaultCollaborative: true, defaultPublic: false } : { defaultCollaborative: false })
                }
              />
            </div>
            <div className="border-t border-border px-5 py-3">
              <p className="flex items-start gap-2 text-[11px] leading-relaxed text-muted">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                {draft.defaultPublic && draft.defaultCollaborative
                  ? 'Both defaults are on — Create Playlist will treat public as off while collaborative is on.'
                  : draft.defaultPublic
                    ? 'New playlists will be created as public.'
                    : draft.defaultCollaborative
                      ? 'New playlists will be created as private and collaborative.'
                      : 'New playlists will be created as private (Spotify\'s default).'}
              </p>
            </div>
          </Card>

          {/* Behaviour */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><SlidersHorizontal className="h-4 w-4 text-primary" /> Workspace behaviour</CardTitle>
                <CardDescription>Small adjustments to how lists and confirmations behave while you work.</CardDescription>
              </div>
            </CardHeader>
            <div>
              <SettingRow
                id="pref-confirm"
                icon={ShieldAlert}
                title="Confirm destructive actions"
                description="Ask before removing tracks, deleting campaigns or templates, unfollowing playlists, disconnecting Spotify and other actions that cannot be undone. Turn off to run them immediately."
                checked={draft.confirmDestructive}
                onCheckedChange={(confirmDestructive) => update({ confirmDestructive })}
              />
              <SettingRow
                id="pref-compact"
                icon={SlidersHorizontal}
                title="Compact track rows"
                description="Use a tighter row height in playlist track tables, the track library and search results. Track pages that explicitly need a denser layout stay compact."
                checked={draft.compactRows}
                onCheckedChange={(compactRows) => update({ compactRows })}
              />
              <SettingRow
                id="pref-activity"
                icon={Bell}
                title="Activity logging"
                description="Record playlist, track, artist, smart build, campaign and import actions in Activity History. Turning this off stops new events from being recorded; existing events stay visible."
                checked={draft.activityLogging}
                onCheckedChange={(activityLogging) => update({ activityLogging })}
              />
            </div>
            {!draft.activityLogging && preferences.activityLogging ? (
              <div className="border-t border-border px-5 py-3">
                <p className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs leading-relaxed text-amber-700 dark:text-amber-200">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                  After you save, new actions will no longer be added to Activity History. Analytics that rely on activity metadata (like “top added tracks”) will stop receiving new data until logging is turned back on.
                </p>
              </div>
            ) : null}
          </Card>
        </div>

        {/* Side column */}
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><Settings2 className="h-4 w-4 text-primary" /> Related pages</CardTitle>
                <CardDescription>Account, Spotify and data tools live in their own sections.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-2 p-4">
              {[
                {
                  to: '/profile',
                  icon: UserRound,
                  title: 'Profile',
                  description: 'Name, photo URL, email and account details.',
                },
                {
                  to: '/spotify',
                  icon: Sparkles,
                  title: 'Spotify connection',
                  description: connectionLoaded && connection.connected
                    ? `Connected as ${connection.displayName || connection.spotifyUserId || 'Spotify user'}. Manage scopes or disconnect.`
                    : 'Connect or reconnect your Spotify account.',
                },
                {
                  to: '/activity',
                  icon: Bell,
                  title: 'Activity history',
                  description: 'Browse and export everything recorded in this workspace.',
                },
                {
                  to: '/import-export',
                  icon: ArrowDownUp,
                  title: 'Import & export',
                  description: 'Bring in playlists and track lists, or download your data.',
                },
              ].map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="group flex items-start gap-3 rounded-xl border border-border bg-background/40 p-3 transition hover:border-primary/35 hover:bg-elevated/30"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-elevated text-muted transition group-hover:text-primary">
                    <link.icon className="h-4 w-4" aria-hidden />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">{link.title}</p>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">{link.description}</p>
                  </div>
                </Link>
              ))}
            </CardContent>
          </Card>

          <div className="rounded-2xl border border-border bg-card/60 p-5">
            <h2 className="flex items-center gap-2 font-display text-sm font-semibold text-foreground">
              <Info className="h-4 w-4 text-primary" aria-hidden /> What is saved where?
            </h2>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-muted">
              <li><span className="font-medium text-foreground/90">Account:</span> preferences are stored under <code className="rounded bg-elevated px-1">users/&#123;uid&#125;/settings/preferences</code> in your own workspace.</li>
              <li><span className="font-medium text-foreground/90">This browser:</span> the chosen theme is also cached locally so the first paint matches and there is no flash while loading.</li>
              <li><span className="font-medium text-foreground/90">Spotify:</span> tokens never reach the browser. Connection status shown here comes from a read-only summary written by Cloud Functions.</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Unsaved changes bar */}
      <div
        className={cn(
          'fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 backdrop-blur transition-transform duration-200 lg:left-[260px]',
          dirty ? 'translate-y-0' : 'pointer-events-none translate-y-full',
        )}
        aria-hidden={!dirty}
      >
        <div className="mx-auto flex max-w-[1360px] flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <span className="h-2 w-2 animate-pulse rounded-full bg-amber-400" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-foreground">You have unsaved changes</p>
              <p className="text-xs text-muted">
                {savedAt
                  ? `Last saved at ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`
                  : 'Save to store these preferences with your account.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="ghost" size="sm" onClick={discard} disabled={saving}>
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </Button>
            <Button size="sm" onClick={() => void save()} loading={saving}>
              {!saving ? <Save className="h-3.5 w-3.5" /> : null} Save changes
            </Button>
          </div>
        </div>
      </div>

      {!dirty && savedAt ? (
        <div className="mt-5 flex items-center gap-2 rounded-xl border border-primary/25 bg-primary/5 px-4 py-3 text-xs text-muted" role="status">
          <Badge tone="green"><Check className="h-3 w-3" /> Saved</Badge>
          Preferences saved at {savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}. Theme changes apply immediately.
        </div>
      ) : null}
    </div>
  );
}

/** Miniature visual preview of each theme option (decorative). */
function ThemeThumb({ theme }: { theme: ThemePreference }) {
  if (theme === 'system') {
    return (
      <div className="flex h-20 overflow-hidden rounded-xl border border-border" aria-hidden>
        <ThemeMini dark />
        <ThemeMini />
      </div>
    );
  }
  return (
    <div className="h-20 overflow-hidden rounded-xl border border-border" aria-hidden>
      <ThemeMini dark={theme === 'dark'} />
    </div>
  );
}

function ThemeMini({ dark = false }: { dark?: boolean }) {
  return (
    <div className={cn('flex h-full w-full gap-1.5 p-2', dark ? 'bg-[#090909]' : 'bg-[#f6f6f8]')}>
      <div className={cn('hidden w-1/4 rounded-md sm:block', dark ? 'bg-[#101010]' : 'bg-white')} />
      <div className="flex flex-1 flex-col gap-1.5">
        <div className={cn('h-2 w-1/2 rounded-full', dark ? 'bg-white/20' : 'bg-black/15')} />
        <div className={cn('flex-1 rounded-md', dark ? 'bg-[#171717]' : 'bg-white')} />
        <div className="h-2 w-1/3 rounded-full bg-[#1ED760]" />
      </div>
    </div>
  );
}
