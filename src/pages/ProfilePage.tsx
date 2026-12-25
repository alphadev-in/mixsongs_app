import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { updateProfile } from 'firebase/auth';
import {
  ArrowRight,
  AtSign,
  BarChart3,
  CalendarDays,
  Camera,
  Check,
  History,
  KeyRound,
  Link2,
  ListMusic,
  Mail,
  Megaphone,
  Music2,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Unplug,
  UserRound,
  Users,
} from 'lucide-react';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
  InlineError,
  Input,
  Label,
  PageHeader,
} from '@/components/ui/primitives';
import { useAuth } from '@/hooks/useAuth';
import { auth } from '@/firebase/config';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { updateUserProfile } from '@/services/users';
import { getErrorMessage } from '@/lib/errors';
import { formatDate, formatNumber, formatDateTime, relativeTime, truncate } from '@/lib/utils';

const PROVIDER_LABELS: Record<string, string> = {
  'google.com': 'Google',
  password: 'Email & password',
  'github.com': 'GitHub',
  'apple.com': 'Apple',
  'microsoft.com': 'Microsoft',
  'facebook.com': 'Facebook',
  'twitter.com': 'Twitter',
  'phone': 'Phone',
  anonymous: 'Guest session',
};

function providerLabel(providerId: string): string {
  return PROVIDER_LABELS[providerId] ?? providerId;
}

function validatePhotoUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return 'Enter a full image URL starting with https:// (or leave it empty).';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return 'Only http:// and https:// image links are supported.';
  }
  return null;
}

export function ProfilePage() {
  const { updateName } = useAuth();
  const user = useAuthStore((state) => state.user);
  const profile = useAuthStore((state) => state.profile);
  const connection = useAuthStore((state) => state.connection);
  const connectionLoaded = useAuthStore((state) => state.connectionLoaded);

  const playlists = useWorkspaceStore((state) => state.playlists.data);
  const artists = useWorkspaceStore((state) => state.artists.data);
  const tracks = useWorkspaceStore((state) => state.tracks.data);
  const campaigns = useWorkspaceStore((state) => state.campaigns.data);
  const templates = useWorkspaceStore((state) => state.templates.data);
  const activity = useWorkspaceStore((state) => state.activity.data);

  const { success, error: toastError } = useToast();

  const [name, setName] = useState(profile?.name ?? user?.displayName ?? '');
  const [photoUrl, setPhotoUrl] = useState(profile?.photoURL ?? '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [savingIdentity, setSavingIdentity] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);

  // Track whether each field has local edits so the live profile (which may
  // arrive after the first render) can populate untouched fields without ever
  // overwriting what the user is typing.
  const [nameTouched, setNameTouched] = useState(false);
  const [photoTouched, setPhotoTouched] = useState(false);
  useEffect(() => {
    if (!nameTouched) setName(profile?.name ?? user?.displayName ?? '');
  }, [profile?.name, user?.displayName, nameTouched]);
  useEffect(() => {
    if (!photoTouched) setPhotoUrl(profile?.photoURL ?? '');
  }, [profile?.photoURL, photoTouched]);

  const previewSrc = useMemo(() => (validatePhotoUrl(photoUrl) === null && photoUrl.trim() ? photoUrl.trim() : profile?.photoURL ?? null), [photoUrl, profile?.photoURL]);

  const identityDirty = name.trim() !== (profile?.name ?? user?.displayName ?? '');
  const photoDirty = photoUrl.trim() !== (profile?.photoURL ?? '');

  const saveIdentity = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setNameError('Your name needs at least 2 characters.');
      return;
    }
    if (trimmed.length > 80) {
      setNameError('Keep your name under 80 characters.');
      return;
    }
    setNameError(null);
    setSavingIdentity(true);
    try {
      await updateName(trimmed);
      setNameTouched(false);
      setName(trimmed);
      success('Name updated', 'Your display name was saved to your account and profile.');
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSavingIdentity(false);
    }
  };

  const savePhoto = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;
    setFormError(null);
    const validation = validatePhotoUrl(photoUrl);
    if (validation) {
      setPhotoError(validation);
      return;
    }
    setPhotoError(null);
    setSavingPhoto(true);
    try {
      const nextUrl = photoUrl.trim() || null;
      await updateUserProfile(user.uid, { photoURL: nextUrl });
      try {
        await updateProfile(user, { photoURL: nextUrl });
      } catch {
        // The Firestore profile is the source of truth; Auth metadata sync is best-effort.
      }
      setPhotoUrl(nextUrl ?? '');
      setPhotoTouched(false);
      success(nextUrl ? 'Photo updated' : 'Photo removed', nextUrl ? 'Your profile photo URL was saved.' : 'Your profile now uses your initials.');
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSavingPhoto(false);
    }
  };

  if (!user) {
    return (
      <div>
        <PageHeader eyebrow="Account" title="Profile" />
        <Card><CardContent><p className="text-sm text-muted">You need to be signed in to view your profile.</p></CardContent></Card>
      </div>
    );
  }

  const displayName = profile?.name ?? user.displayName ?? 'MixSongs user';
  const email = profile?.email || user.email || '';
  const createdAt = profile?.createdAt ?? null;
  const providers = user.providerData.length > 0 ? user.providerData.map((item) => item.providerId) : ['password'];
  const workspaceStats = [
    { to: '/playlists', icon: ListMusic, label: 'Playlists', value: playlists.length },
    { to: '/artists', icon: Users, label: 'Managed artists', value: artists.length },
    { to: '/tracks', icon: Music2, label: 'Saved tracks', value: tracks.length },
    { to: '/campaigns', icon: Megaphone, label: 'Campaigns', value: campaigns.length },
    { to: '/smart-playlist', icon: Sparkles, label: 'Smart templates', value: templates.length },
    { to: '/activity', icon: History, label: 'Activity events', value: activity.length },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Profile"
        description="Your identity in MixSongs, the sign-in methods linked to your account and a snapshot of your workspace. Email and password changes are managed through Firebase Authentication."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {/* Identity card */}
          <Card className="overflow-hidden">
            <div className="relative h-28 bg-gradient-to-r from-primary/25 via-emerald-500/10 to-transparent">
              <div className="absolute inset-0 opacity-40 [background-image:radial-gradient(circle_at_20%_20%,rgba(30,215,96,0.35),transparent_45%),radial-gradient(circle_at_80%_0%,rgba(56,189,248,0.25),transparent_40%)]" aria-hidden />
            </div>
            <CardContent className="-mt-12 relative">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
                <div className="relative">
                  <Avatar key={previewSrc ?? 'initials'} src={previewSrc} name={displayName} size="xl" className="ring-4 ring-card" />
                  <span className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground" title="Profile photo">
                    <Camera className="h-3 w-3" aria-hidden />
                  </span>
                </div>
                <div className="min-w-0 flex-1 pb-1">
                  <h2 className="truncate font-display text-xl font-bold text-foreground">{displayName}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <span className="inline-flex items-center gap-1.5"><Mail className="h-3.5 w-3.5" /> {email || 'No email on file'}</span>
                    {createdAt ? (
                      <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-3.5 w-3.5" /> Joined {formatDate(createdAt)}</span>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pb-1">
                  <Badge tone={connection.connected ? 'green' : 'neutral'}>
                    <ShieldCheck className="h-3 w-3" /> {connection.connected ? 'Spotify connected' : 'Spotify not connected'}
                  </Badge>
                  <Badge tone="neutral"><UserRound className="h-3 w-3" /> {providers.map(providerLabel).join(' · ')}</Badge>
                </div>
              </div>

              {formError ? <div className="mt-4"><InlineError error={new Error(formError)} /></div> : null}

              <div className="mt-6 grid gap-6 lg:grid-cols-2">
                {/* Display name */}
                <form onSubmit={saveIdentity} noValidate className="space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-foreground">Display name</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">Shown in the sidebar, on campaign landing pages as the curator name, and in your workspace.</p>
                  </div>
                  <Field label="Name" htmlFor="profile-name" error={nameError} hint={`${name.trim().length}/80 characters`}>
                    <Input
                      id="profile-name"
                      value={name}
                      onChange={(event) => { setNameTouched(true); setName(event.target.value); if (nameError) setNameError(null); }}
                      maxLength={80}
                      autoComplete="name"
                      placeholder="Your name or artist / label name"
                      disabled={savingIdentity}
                    />
                  </Field>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" size="sm" loading={savingIdentity} disabled={!identityDirty || savingIdentity}>
                      {!savingIdentity ? <Save className="h-3.5 w-3.5" /> : null} Save name
                    </Button>
                    {identityDirty ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => { setName(profile?.name ?? user.displayName ?? ''); setNameTouched(false); setNameError(null); }}
                        disabled={savingIdentity}
                      >
                        Cancel
                      </Button>
                    ) : null}
                    {!identityDirty && !savingIdentity ? (
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted"><Check className="h-3 w-3 text-primary" /> Up to date</span>
                    ) : null}
                  </div>
                </form>

                {/* Photo URL */}
                <form onSubmit={savePhoto} noValidate className="space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-foreground">Profile photo</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">Paste a direct link to an image (https://…). MixSongs does not host avatar uploads, so no image files are stored for profile photos.</p>
                  </div>
                  <Field label="Image URL" htmlFor="profile-photo" error={photoError} hint="Leave empty to use your initials on a generated background.">
                    <div className="relative">
                      <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                      <Input
                        id="profile-photo"
                        type="url"
                        inputMode="url"
                        value={photoUrl}
                        onChange={(event) => { setPhotoTouched(true); setPhotoUrl(event.target.value); if (photoError) setPhotoError(null); }}
                        placeholder="https://example.com/me.jpg"
                        className="pl-9"
                        disabled={savingPhoto}
                        autoComplete="url"
                      />
                    </div>
                  </Field>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="submit" size="sm" variant="outline" loading={savingPhoto} disabled={!photoDirty || savingPhoto}>
                      {!savingPhoto ? <Camera className="h-3.5 w-3.5" /> : null} Save photo
                    </Button>
                    {photoDirty ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => { setPhotoUrl(profile?.photoURL ?? ''); setPhotoTouched(false); setPhotoError(null); }}
                        disabled={savingPhoto}
                      >
                        Cancel
                      </Button>
                    ) : null}
                  </div>
                </form>
              </div>
            </CardContent>
          </Card>

          {/* Workspace snapshot */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary" /> Workspace snapshot</CardTitle>
                <CardDescription>Live counts of the real data stored in your workspace. Open any card to jump to that section.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {workspaceStats.map((stat) => (
                  <Link
                    key={stat.label}
                    to={stat.to}
                    className="group flex items-center gap-3 rounded-2xl border border-border bg-background/40 p-3.5 transition hover:border-primary/35 hover:bg-elevated/30"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-elevated text-muted transition group-hover:text-primary">
                      <stat.icon className="h-4.5 w-4.5" aria-hidden />
                    </div>
                    <div className="min-w-0">
                      <p className="tabular font-display text-xl font-bold leading-none text-foreground">{formatNumber(stat.value)}</p>
                      <p className="mt-1 truncate text-[11px] font-medium uppercase tracking-wider text-muted">{stat.label}</p>
                    </div>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Side column */}
        <div className="space-y-5">
          {/* Spotify card */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-primary" /> Spotify account</CardTitle>
                <CardDescription>The Spotify connection is separate from your MixSongs sign-in.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {!connectionLoaded ? (
                <p className="text-sm text-muted">Checking connection…</p>
              ) : connection.connected && !connection.needsReauth ? (
                <>
                  <div className="flex items-center gap-3">
                    <Avatar src={connection.image} name={connection.displayName || connection.spotifyUserId} size="lg" />
                    <div className="min-w-0">
                      <p className="truncate font-display text-base font-semibold text-foreground">{connection.displayName || 'Spotify user'}</p>
                      <p className="truncate text-xs text-muted">
                        {connection.spotifyUserId ? `ID ${connection.spotifyUserId}` : 'Connected account'}
                        {connection.product ? ` · ${connection.product}` : ''}
                      </p>
                    </div>
                  </div>
                  <dl className="space-y-1.5 rounded-xl border border-border bg-background/40 p-3 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted">Connected</dt>
                      <dd className="font-medium text-foreground">{connection.connectedAt ? formatDate(connection.connectedAt) : '—'}</dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted">Token refreshed</dt>
                      <dd className="font-medium text-foreground" title={connection.lastRefreshedAt ? formatDateTime(connection.lastRefreshedAt) : undefined}>
                        {connection.lastRefreshedAt ? relativeTime(connection.lastRefreshedAt) : '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted">Access expires</dt>
                      <dd className="font-medium text-foreground" title={connection.tokenExpiresAt ? formatDateTime(connection.tokenExpiresAt) : undefined}>
                        {connection.tokenExpiresAt ? formatDateTime(connection.tokenExpiresAt) : '—'}
                      </dd>
                    </div>
                  </dl>
                  <Link to="/spotify" className="inline-flex w-full">
                    <Button variant="outline" className="w-full">Manage Spotify connection <ArrowRight className="h-3.5 w-3.5" /></Button>
                  </Link>
                </>
              ) : (
                <>
                  <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-700 dark:text-amber-200">
                    {connection.needsReauth ? <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" /> : <Unplug className="mt-0.5 h-4 w-4 shrink-0" />}
                    <p>
                      {connection.needsReauth
                        ? 'Spotify access expired or was revoked. Reconnect to keep syncing playlists, tracks and artists.'
                        : 'Connect Spotify to sync playlists, import tracks and publish live metadata. Workspace data and exports keep working without it.'}
                    </p>
                  </div>
                  <Link to="/spotify" className="inline-flex w-full">
                    <Button className="w-full">{connection.needsReauth ? 'Reconnect Spotify' : 'Connect Spotify'} <ArrowRight className="h-3.5 w-3.5" /></Button>
                  </Link>
                </>
              )}
            </CardContent>
          </Card>

          {/* Account details */}
          <Card>
            <CardHeader>
              <div>
                <CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-primary" /> Account details</CardTitle>
                <CardDescription>Managed by Firebase Authentication.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Email address</Label>
                <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-border bg-background/40 px-3 py-2.5 text-sm text-foreground">
                  <AtSign className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  <span className="truncate">{email || 'No email on file'}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Your email is read-only here. It is the address Firebase uses for sign-in and password resets.{' '}
                  <Link to="/forgot-password" className="font-medium text-primary hover:underline">Send a password reset</Link> if you sign in with email.
                </p>
              </div>
              <div>
                <Label>Sign-in methods</Label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {providers.map((provider) => (
                    <Badge key={provider} tone="neutral">{providerLabel(provider)}</Badge>
                  ))}
                </div>
              </div>
              <dl className="space-y-1.5 rounded-xl border border-border bg-background/40 p-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">User ID</dt>
                  <dd className="font-mono text-[11px] font-medium text-foreground" title={user.uid}>{truncate(user.uid, 18)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Member since</dt>
                  <dd className="font-medium text-foreground">{createdAt ? formatDate(createdAt) : '—'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Profile updated</dt>
                  <dd className="font-medium text-foreground" title={profile?.updatedAt ? formatDateTime(profile.updatedAt) : undefined}>
                    {profile?.updatedAt ? relativeTime(profile.updatedAt) : '—'}
                  </dd>
                </div>
              </dl>
              <p className="text-[11px] leading-relaxed text-muted">
                To change your sign-in email or delete your Firebase account, use the Firebase Authentication tools for this project. Deleting your profile document does not automatically delete your authentication record.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
