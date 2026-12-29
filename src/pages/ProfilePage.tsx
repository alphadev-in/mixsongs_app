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
  Layers,
  Link2,
  ListMusic,
  Mail,
  Megaphone,
  Music2,
  RefreshCw,
  Save,
  ShieldCheck,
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
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { useToast } from '@/store/uiStore';
import { updateUserProfile } from '@/services/users';
import { getErrorMessage } from '@/lib/errors';
import { formatDate, formatNumber, relativeTime } from '@/lib/utils';

const PROVIDER_LABELS: Record<string, string> = {
  'google.com': 'Google',
  password: 'Email and password',
  'github.com': 'GitHub',
  'apple.com': 'Apple',
  'microsoft.com': 'Microsoft',
  'facebook.com': 'Facebook',
  'twitter.com': 'Twitter',
  'phone': 'Phone',
  anonymous: 'Guest session',
};

function providerLabel(providerId: string): string {
  return PROVIDER_LABELS[providerId] ?? 'Account';
}

function planLabel(product: string): string {
  if (!product) return '';
  return product.charAt(0).toUpperCase() + product.slice(1);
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

  const { success } = useToast();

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

  const previewSrc = useMemo(
    () => (validatePhotoUrl(photoUrl) === null && photoUrl.trim() ? photoUrl.trim() : profile?.photoURL ?? null),
    [photoUrl, profile?.photoURL],
  );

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
      success('Name updated', 'Your display name has been saved.');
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
        // The stored profile is the source of truth; syncing the sign-in
        // profile is best-effort.
      }
      setPhotoUrl(nextUrl ?? '');
      setPhotoTouched(false);
      success(nextUrl ? 'Photo updated' : 'Photo removed', nextUrl ? 'Your profile photo has been saved.' : 'Your account now shows your initials.');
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
    { to: '/artists', icon: Users, label: 'Artists', value: artists.length },
    { to: '/tracks', icon: Music2, label: 'Saved tracks', value: tracks.length },
    { to: '/campaigns', icon: Megaphone, label: 'Campaigns', value: campaigns.length },
    { to: '/smart-playlist', icon: Layers, label: 'Templates', value: templates.length },
    { to: '/activity', icon: History, label: 'Activity events', value: activity.length },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Profile"
        description="Manage your personal details, sign-in methods and connected services."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-5">
          {/* Identity card */}
          <Card>
            <CardContent className="p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                <div className="relative">
                  <Avatar key={previewSrc ?? 'initials'} src={previewSrc} name={displayName} size="xl" />
                  <span className="absolute bottom-0 right-0 flex h-6 w-6 items-center justify-center rounded-full border-2 border-card bg-primary text-primary-foreground" title="Profile photo">
                    <Camera className="h-3 w-3" aria-hidden />
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="truncate font-display text-xl font-semibold text-foreground">{displayName}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                    <span className="inline-flex items-center gap-1.5"><Mail className="h-4 w-4" /> {email || 'No email on file'}</span>
                    {createdAt ? (
                      <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4" /> Joined {formatDate(createdAt)}</span>
                    ) : null}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone={connection.connected ? 'green' : 'neutral'}>
                    <ShieldCheck className="h-3 w-3" /> {connection.connected ? 'Spotify connected' : 'Spotify not connected'}
                  </Badge>
                  <Badge tone="neutral"><UserRound className="h-3 w-3" /> {providers.map(providerLabel).join(', ')}</Badge>
                </div>
              </div>

              {formError ? <div className="mt-4"><InlineError error={new Error(formError)} /></div> : null}

              <div className="mt-6 grid gap-6 border-t border-border pt-6 lg:grid-cols-2">
                {/* Display name */}
                <form onSubmit={saveIdentity} noValidate className="space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-foreground">Display name</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">Shown in your account and on campaign pages as the curator.</p>
                  </div>
                  <Field label="Name" htmlFor="profile-name" error={nameError} hint={`${name.trim().length}/80 characters`}>
                    <Input
                      id="profile-name"
                      value={name}
                      onChange={(event) => { setNameTouched(true); setName(event.target.value); if (nameError) setNameError(null); }}
                      maxLength={80}
                      autoComplete="name"
                      placeholder="Your name or artist name"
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
                      <span className="inline-flex items-center gap-1 text-xs text-muted"><Check className="h-3 w-3 text-primary" /> Saved</span>
                    ) : null}
                  </div>
                </form>

                {/* Photo URL */}
                <form onSubmit={savePhoto} noValidate className="space-y-3">
                  <div>
                    <h3 className="font-display text-sm font-semibold text-foreground">Profile photo</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted">Enter a link to an image to use as your profile photo.</p>
                  </div>
                  <Field label="Image URL" htmlFor="profile-photo" error={photoError} hint="Leave empty to use your initials.">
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
                <CardTitle className="flex items-center gap-2"><BarChart3 className="h-4 w-4 text-muted" /> Your MixSongs</CardTitle>
                <CardDescription>An overview of what you have saved in your account.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {workspaceStats.map((stat) => (
                  <Link
                    key={stat.label}
                    to={stat.to}
                    className="group flex items-center gap-3 rounded-lg border border-border bg-background p-3.5 transition hover:border-primary/40 hover:bg-elevated/50"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-elevated text-muted transition group-hover:text-primary">
                      <stat.icon className="h-4 w-4" aria-hidden />
                    </div>
                    <div className="min-w-0">
                      <p className="tabular font-display text-xl font-semibold leading-none text-foreground">{formatNumber(stat.value)}</p>
                      <p className="mt-1 truncate text-xs text-muted">{stat.label}</p>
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
                <CardTitle className="flex items-center gap-2"><Music2 className="h-4 w-4 text-muted" /> Spotify</CardTitle>
                <CardDescription>Your Spotify connection is separate from how you sign in to MixSongs.</CardDescription>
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
                      <p className="truncate text-sm text-muted">
                        {[planLabel(connection.product || ''), connection.country].filter(Boolean).join(' · ') || 'Connected account'}
                      </p>
                    </div>
                  </div>
                  <dl className="space-y-1.5 rounded-lg border border-border bg-background p-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted">Connected</dt>
                      <dd className="font-medium text-foreground">{connection.connectedAt ? formatDate(connection.connectedAt) : '—'}</dd>
                    </div>
                  </dl>
                  <Link to="/spotify" className="inline-flex w-full">
                    <Button variant="outline" className="w-full">Manage Spotify <ArrowRight className="h-3.5 w-3.5" /></Button>
                  </Link>
                </>
              ) : (
                <>
                  <div className="flex items-start gap-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-700 dark:text-amber-200">
                    {connection.needsReauth ? <RefreshCw className="mt-0.5 h-4 w-4 shrink-0" /> : <Unplug className="mt-0.5 h-4 w-4 shrink-0" />}
                    <p>
                      {connection.needsReauth
                        ? 'Your Spotify access has expired or was revoked. Reconnect to keep syncing playlists.'
                        : 'Connect Spotify to sync playlists and manage your music. Your saved items stay available without it.'}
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
                <CardTitle className="flex items-center gap-2"><KeyRound className="h-4 w-4 text-muted" /> Account details</CardTitle>
                <CardDescription>Your sign-in and account information.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label>Email address</Label>
                <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-foreground">
                  <AtSign className="h-4 w-4 shrink-0 text-muted" aria-hidden />
                  <span className="truncate">{email || 'No email on file'}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  This email is used for sign-in and account notifications.{' '}
                  <Link to="/forgot-password" className="font-medium text-primary hover:underline">Send a password reset</Link> if you sign in with email.
                </p>
              </div>
              <div>
                <Label>Sign-in method</Label>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {providers.map((provider) => (
                    <Badge key={provider} tone="neutral">{providerLabel(provider)}</Badge>
                  ))}
                </div>
              </div>
              <dl className="space-y-1.5 rounded-lg border border-border bg-background p-3 text-xs">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Member since</dt>
                  <dd className="font-medium text-foreground">{createdAt ? formatDate(createdAt) : '—'}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-muted">Profile updated</dt>
                  <dd className="font-medium text-foreground" title={profile?.updatedAt ? formatDate(profile.updatedAt) : undefined}>
                    {profile?.updatedAt ? relativeTime(profile.updatedAt) : '—'}
                  </dd>
                </div>
              </dl>
              <p className="text-xs leading-relaxed text-muted">
                Need to change your sign-in email or close your account? Contact us using the details in our{' '}
                <Link to="/privacy" className="font-medium text-primary hover:underline">Privacy Policy</Link>.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
