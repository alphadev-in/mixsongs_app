import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Globe, ImagePlus, Lock, Save, Users } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Cover, EmptyState, ErrorState, Field, InlineError, Input, PageHeader, Skeleton, Textarea } from '@/components/ui/primitives';
import { Switch } from '@/components/ui/overlays';
import { SpotifyGate } from '@/components/common/SpotifyGate';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/uiStore';
import { callSpotify } from '@/spotify/api';
import { fetchPlaylistDetails, syncPlaylistToWorkspace } from '@/services/spotifyOps';
import { preparePlaylistCover, type PreparedCover } from '@/lib/image';
import { logActivity } from '@/services/activity';
import { getErrorMessage } from '@/lib/errors';

export function EditPlaylistPage() {
  const { playlistId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const connected = useAuthStore((state) => state.connection.connected);
  const { success, error: toastError } = useToast();

  const query = useQuery({
    queryKey: ['spotify', 'playlist', playlistId],
    queryFn: () => fetchPlaylistDetails(playlistId),
    enabled: Boolean(uid) && connected && Boolean(playlistId),
    staleTime: 0,
  });
  const details = query.data;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [collaborative, setCollaborative] = useState(false);
  const [initialized, setInitialized] = useState(false);
  const [cover, setCover] = useState<PreparedCover | null>(null);
  const [coverBusy, setCoverBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!details || initialized) return;
    setName(details.name);
    setDescription(details.description);
    setIsPublic(details.public === true);
    setCollaborative(details.collaborative);
    setInitialized(true);
  }, [details, initialized]);

  const onPickFile = async (file: File | null | undefined) => {
    if (!file) return;
    setCoverBusy(true);
    setFormError(null);
    try {
      const prepared = await preparePlaylistCover(file);
      setCover(prepared);
      success('Cover ready', `Square JPEG at ${prepared.width}×${prepared.width}, ${Math.round(prepared.bytes / 1024)} KB. Save changes to upload it to Spotify.`);
    } catch (err) {
      toastError('Could not prepare that image', getErrorMessage(err));
    } finally {
      setCoverBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const onSave = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!uid || !details) return;
    setFormError(null);
    const trimmedName = name.trim();
    if (!trimmedName) {
      setFormError('Playlist name is required.');
      return;
    }
    if (trimmedName.length > 100) {
      setFormError('Spotify allows up to 100 characters for the name.');
      return;
    }
    if (description.length > 300) {
      setFormError('Spotify allows up to 300 characters for the description.');
      return;
    }
    if (isPublic && collaborative) {
      setFormError('Collaborative playlists must be private on Spotify. Turn off Public or Collaboration.');
      return;
    }
    setSaving(true);
    try {
      await callSpotify('updatePlaylist', {
        playlistId: details.id,
        name: trimmedName,
        description,
        public: isPublic,
        collaborative,
      });
      let coverUploaded = false;
      if (cover) {
        await callSpotify('uploadPlaylistCover', { playlistId: details.id, imageBase64: cover.base64 });
        coverUploaded = true;
      }
      await syncPlaylistToWorkspace(uid, details.id, { silent: true });
      // The playlist query is cached on the details page; mark it stale so the
      // updated name, description and visibility show up immediately.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['spotify', 'playlist', details.id] }),
        queryClient.invalidateQueries({ queryKey: ['spotify', 'myPlaylists'] }),
      ]);
      await logActivity(uid, {
        action: 'playlist.updated',
        category: 'playlist',
        title: `Updated details for "${trimmedName}"`,
        description: coverUploaded ? 'Playlist details and cover image were updated.' : 'Playlist name, description or visibility were updated.',
        playlistId: details.id,
        playlistName: trimmedName,
        entityId: details.id,
        entityType: 'playlist',
        metadata: { coverUploaded },
      });
      success('Playlist updated', coverUploaded ? 'Details and cover image were saved to Spotify.' : 'Details were saved to Spotify.');
      navigate(`/playlists/${details.id}`);
    } catch (err) {
      setFormError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Link to={`/playlists/${playlistId}`} className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to playlist
      </Link>
      <PageHeader eyebrow="Playlists" title="Edit playlist" description="Update the name, description, visibility or cover image. Only the playlist owner can make these changes." />

      <SpotifyGate title="Connect Spotify to edit this playlist" description="Playlist details are read from and saved to Spotify.">
        {query.isLoading ? (
          <Card><CardContent className="space-y-4 p-5"><Skeleton className="h-10 w-full" /><Skeleton className="h-24 w-full" /><Skeleton className="h-10 w-1/2" /></CardContent></Card>
        ) : query.isError || !details ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : !details.isOwned ? (
          <EmptyState
            icon={Lock}
            title="Only the owner can edit this playlist"
            description={`"${details.name}" belongs to ${details.ownerName}. You can still add, remove or reorder tracks from the playlist page if it is collaborative.`}
            action={<Link to={`/playlists/${details.id}`}><Button variant="outline">Back to playlist</Button></Link>}
          />
        ) : (
          <form onSubmit={onSave} noValidate>
            <Card>
              <CardHeader>
                <div>
                  <CardTitle>Details</CardTitle>
                  <CardDescription>Changes are applied to your Spotify playlist.</CardDescription>
                </div>
                <Badge tone="green">Owner</Badge>
              </CardHeader>
              <CardContent className="space-y-5">
                {formError ? <InlineError error={new Error(formError)} /> : null}

                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <Cover src={cover?.previewUrl ?? details.coverImage} name={name || details.name} className="h-28 w-28 rounded-2xl" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-foreground">Cover image</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted">
                      Spotify accepts square JPEG images up to 256 KB. MixSongs crops and compresses the image in your browser before uploading.
                      Uploading a cover needs the <code className="rounded bg-elevated px-1">ugc-image-upload</code> permission.
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        id="cover-file"
                        onChange={(event) => void onPickFile(event.target.files?.[0])}
                      />
                      <Button type="button" variant="outline" size="sm" loading={coverBusy} onClick={() => fileInputRef.current?.click()}>
                        {!coverBusy ? <ImagePlus className="h-3.5 w-3.5" /> : null} Choose image
                      </Button>
                      {cover ? (
                        <Button type="button" variant="ghost" size="sm" onClick={() => setCover(null)}>Remove new cover</Button>
                      ) : null}
                    </div>
                    {cover ? <p className="mt-2 text-[11px] text-muted">New cover ready: {cover.width}×{cover.width} px · {Math.round(cover.bytes / 1024)} KB JPEG</p> : null}
                  </div>
                </div>

                <Field label="Name" htmlFor="name" required>
                  <Input id="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} />
                </Field>
                <Field label="Description" htmlFor="description" hint={`${description.length}/300 characters`}>
                  <Textarea id="description" value={description} onChange={(event) => setDescription(event.target.value)} maxLength={300} />
                </Field>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background/40 p-4">
                    <Switch
                      checked={isPublic}
                      onCheckedChange={(checked) => {
                        setIsPublic(checked);
                        if (checked) setCollaborative(false);
                      }}
                      aria-label="Public playlist"
                    />
                    <span>
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Globe className="h-4 w-4 text-primary" /> Public</span>
                      <span className="mt-1 block text-xs leading-relaxed text-muted">Visible to everyone on Spotify.</span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background/40 p-4">
                    <Switch
                      checked={collaborative}
                      onCheckedChange={(checked) => {
                        setCollaborative(checked);
                        if (checked) setIsPublic(false);
                      }}
                      aria-label="Collaborative playlist"
                    />
                    <span>
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Users className="h-4 w-4 text-primary" /> Collaborative</span>
                      <span className="mt-1 block text-xs leading-relaxed text-muted">Others can add tracks. Must stay private.</span>
                    </span>
                  </label>
                </div>
                <p className="flex items-center gap-1.5 text-xs text-muted">
                  {isPublic ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                  {isPublic ? 'This playlist is visible to everyone.' : 'This playlist is private.'}
                </p>
              </CardContent>
            </Card>

            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Link to={`/playlists/${details.id}`}><Button variant="outline" type="button">Cancel</Button></Link>
              <Button type="submit" loading={saving}><Save className="h-4 w-4" /> Save changes</Button>
            </div>
          </form>
        )}
      </SpotifyGate>
    </div>
  );
}
