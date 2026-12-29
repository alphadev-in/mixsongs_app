import { useEffect, type ReactNode } from 'react';
import { useAuthStore } from '@/store/authStore';
import { useWorkspaceStore } from '@/store/workspaceStore';
import { subscribeArtists } from '@/services/artists';
import { subscribeWorkspacePlaylists } from '@/services/playlists';
import { subscribeWorkspaceTracks } from '@/services/tracks';
import { subscribeActivity } from '@/services/activity';
import { subscribeCampaigns } from '@/services/campaigns';
import { subscribeSmartTemplates } from '@/services/templates';

/**
 * Subscribes once per signed-in user to every workspace collection and keeps
 * the data in a Zustand store so pages share one real-time snapshot.
 */
export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const uid = useAuthStore((state) => state.user?.uid ?? null);

  useEffect(() => {
    if (!uid) {
      useWorkspaceStore.getState().reset();
      return;
    }
    const store = useWorkspaceStore.getState();
    const toMessage = (error: Error) => error.message || 'We could not load your data. Please try again.';

    const unsubs = [
      subscribeArtists(uid, store.setArtists, (error) => useWorkspaceStore.getState().setArtistsError(toMessage(error))),
      subscribeWorkspacePlaylists(uid, store.setPlaylists, (error) => useWorkspaceStore.getState().setPlaylistsError(toMessage(error))),
      subscribeWorkspaceTracks(uid, store.setTracks, (error) => useWorkspaceStore.getState().setTracksError(toMessage(error))),
      subscribeActivity(uid, store.setActivity, (error) => useWorkspaceStore.getState().setActivityError(toMessage(error)), 500),
      subscribeCampaigns(uid, store.setCampaigns, (error) => useWorkspaceStore.getState().setCampaignsError(toMessage(error))),
      subscribeSmartTemplates(uid, store.setTemplates, (error) => useWorkspaceStore.getState().setTemplatesError(toMessage(error))),
    ];
    return () => unsubs.forEach((unsubscribe) => unsubscribe());
  }, [uid]);

  return <>{children}</>;
}

export function useWorkspace() {
  return useWorkspaceStore();
}
