import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ArrowLeft, Globe, Lock, Plus, Users } from 'lucide-react';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Field, InlineError, Input, PageHeader, Textarea } from '@/components/ui/primitives';
import { Switch } from '@/components/ui/overlays';
import { SpotifyGate } from '@/components/common/SpotifyGate';
import { useAuthStore } from '@/store/authStore';
import { useToast } from '@/store/uiStore';
import { createSpotifyPlaylist } from '@/services/spotifyOps';
import { getErrorMessage } from '@/lib/errors';

const schema = z
  .object({
    name: z.string().trim().min(1, 'Playlist name is required.').max(100, 'Spotify allows up to 100 characters.'),
    description: z.string().max(300, 'Spotify allows up to 300 characters.').default(''),
    public: z.boolean().default(false),
    collaborative: z.boolean().default(false),
  })
  .refine((values) => !(values.public && values.collaborative), {
    message: 'Collaborative playlists must be private on Spotify. Turn off Public or Collaboration.',
    path: ['collaborative'],
  });
type FormValues = z.infer<typeof schema>;

export function CreatePlaylistPage() {
  const navigate = useNavigate();
  const uid = useAuthStore((state) => state.user?.uid ?? null);
  const preferences = useAuthStore((state) => state.preferences);
  const { success, error: toastError } = useToast();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      description: '',
      public: preferences.defaultPublic && !preferences.defaultCollaborative,
      collaborative: preferences.defaultCollaborative,
    },
  });

  // Preferences load asynchronously after sign-in. Until the user touches the
  // form, keep the visibility switches in sync with the saved defaults.
  useEffect(() => {
    if (isDirty) return;
    setValue('public', preferences.defaultPublic && !preferences.defaultCollaborative);
    setValue('collaborative', preferences.defaultCollaborative);
  }, [preferences.defaultPublic, preferences.defaultCollaborative, isDirty, setValue]);

  const isPublic = watch('public');
  const isCollaborative = watch('collaborative');
  const description = watch('description') ?? '';

  const onSubmit = async (values: FormValues) => {
    if (!uid) return;
    setFormError(null);
    try {
      const details = await createSpotifyPlaylist(uid, {
        name: values.name,
        description: values.description ?? '',
        public: values.public,
        collaborative: values.collaborative,
      });
      success('Playlist created', `"${details.name}" was created on Spotify and added to your workspace.`);
      navigate(`/playlists/${details.id}`);
    } catch (err) {
      setFormError(getErrorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-3xl">
      <Link to="/playlists" className="mb-5 inline-flex items-center gap-1.5 text-sm font-medium text-muted transition hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> Back to playlists
      </Link>
      <PageHeader
        eyebrow="Playlists"
        title="Create playlist"
        description="New playlists are created in your Spotify account. You can add tracks right after."
      />

      <SpotifyGate title="Connect Spotify to create a playlist" description="New playlists are created directly in your Spotify account, so MixSongs needs an active connection.">
        <form onSubmit={handleSubmit(onSubmit)} noValidate>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Playlist details</CardTitle>
                <CardDescription>Spotify limits names to 100 characters and descriptions to 300.</CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {formError ? <InlineError error={new Error(formError)} /> : null}
              <Field label="Name" htmlFor="name" error={errors.name?.message} required>
                <Input id="name" placeholder="e.g. Midnight Drive — Vol. 2" maxLength={100} {...register('name')} autoFocus />
              </Field>
              <Field label="Description" htmlFor="description" error={errors.description?.message} hint={`${description.length}/300 characters`}>
                <Textarea id="description" placeholder="What is this playlist about? Who is it for?" maxLength={300} {...register('description')} />
              </Field>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background/40 p-4">
                  <Switch
                    checked={isPublic}
                    onCheckedChange={(checked) => {
                      setValue('public', checked, { shouldValidate: true });
                      if (checked) setValue('collaborative', false, { shouldValidate: true });
                    }}
                    aria-label="Public playlist"
                  />
                  <span>
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Globe className="h-4 w-4 text-primary" /> Public</span>
                    <span className="mt-1 block text-xs leading-relaxed text-muted">Anyone with the link can see and listen to this playlist.</span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border bg-background/40 p-4">
                  <Switch
                    checked={isCollaborative}
                    onCheckedChange={(checked) => {
                      setValue('collaborative', checked, { shouldValidate: true });
                      if (checked) setValue('public', false, { shouldValidate: true });
                    }}
                    aria-label="Collaborative playlist"
                  />
                  <span>
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground"><Users className="h-4 w-4 text-primary" /> Collaborative</span>
                    <span className="mt-1 block text-xs leading-relaxed text-muted">Others can add tracks. Collaborative playlists must be private on Spotify.</span>
                  </span>
                </label>
              </div>
              {errors.collaborative?.message ? <p className="text-xs font-medium text-destructive">{errors.collaborative.message}</p> : null}
              <p className="flex items-center gap-1.5 text-xs text-muted">
                {isPublic ? <Globe className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {isPublic ? 'This playlist will be visible to everyone on Spotify.' : 'This playlist will be private to you and your collaborators.'}
              </p>
            </CardContent>
          </Card>

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link to="/playlists"><Button variant="outline" type="button">Cancel</Button></Link>
            <Button type="submit" loading={isSubmitting}>
              <Plus className="h-4 w-4" /> Create playlist
            </Button>
          </div>
        </form>
      </SpotifyGate>
    </div>
  );
}
