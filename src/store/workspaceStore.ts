import { create } from 'zustand';
import type {
  ActivityItem,
  Campaign,
  SmartTemplate,
  WorkspaceArtist,
  WorkspacePlaylist,
  WorkspaceTrack,
} from '@/types/models';

interface Loadable<T> {
  data: T;
  loaded: boolean;
  error: string | null;
}

interface WorkspaceState {
  artists: Loadable<WorkspaceArtist[]>;
  playlists: Loadable<WorkspacePlaylist[]>;
  tracks: Loadable<WorkspaceTrack[]>;
  activity: Loadable<ActivityItem[]>;
  campaigns: Loadable<Campaign[]>;
  templates: Loadable<SmartTemplate[]>;
  setArtists: (data: WorkspaceArtist[]) => void;
  setArtistsError: (error: string) => void;
  setPlaylists: (data: WorkspacePlaylist[]) => void;
  setPlaylistsError: (error: string) => void;
  setTracks: (data: WorkspaceTrack[]) => void;
  setTracksError: (error: string) => void;
  setActivity: (data: ActivityItem[]) => void;
  setActivityError: (error: string) => void;
  setCampaigns: (data: Campaign[]) => void;
  setCampaignsError: (error: string) => void;
  setTemplates: (data: SmartTemplate[]) => void;
  setTemplatesError: (error: string) => void;
  reset: () => void;
}

const empty = <T,>(): Loadable<T> => ({ data: [] as unknown as T, loaded: false, error: null });

const initialState = () => ({
  artists: empty<WorkspaceArtist[]>(),
  playlists: empty<WorkspacePlaylist[]>(),
  tracks: empty<WorkspaceTrack[]>(),
  activity: empty<ActivityItem[]>(),
  campaigns: empty<Campaign[]>(),
  templates: empty<SmartTemplate[]>(),
});

export const useWorkspaceStore = create<WorkspaceState>((set) => ({
  ...initialState(),
  setArtists: (data) => set((state) => ({ artists: { ...state.artists, data, loaded: true, error: null } })),
  setArtistsError: (error) => set((state) => ({ artists: { ...state.artists, loaded: true, error } })),
  setPlaylists: (data) => set((state) => ({ playlists: { ...state.playlists, data, loaded: true, error: null } })),
  setPlaylistsError: (error) => set((state) => ({ playlists: { ...state.playlists, loaded: true, error } })),
  setTracks: (data) => set((state) => ({ tracks: { ...state.tracks, data, loaded: true, error: null } })),
  setTracksError: (error) => set((state) => ({ tracks: { ...state.tracks, loaded: true, error } })),
  setActivity: (data) => set((state) => ({ activity: { ...state.activity, data, loaded: true, error: null } })),
  setActivityError: (error) => set((state) => ({ activity: { ...state.activity, loaded: true, error } })),
  setCampaigns: (data) => set((state) => ({ campaigns: { ...state.campaigns, data, loaded: true, error: null } })),
  setCampaignsError: (error) => set((state) => ({ campaigns: { ...state.campaigns, loaded: true, error } })),
  setTemplates: (data) => set((state) => ({ templates: { ...state.templates, data, loaded: true, error: null } })),
  setTemplatesError: (error) => set((state) => ({ templates: { ...state.templates, loaded: true, error } })),
  reset: () => set(initialState()),
}));
