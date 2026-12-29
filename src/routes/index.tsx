import { useEffect } from 'react';
import { createBrowserRouter, Outlet, useLocation, type RouteObject } from 'react-router-dom';
import { ProtectedRoute } from './ProtectedRoute';
import { LandingPage } from '@/pages/LandingPage';
import { LoginPage } from '@/pages/LoginPage';
import { RegisterPage } from '@/pages/RegisterPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { PublicCampaignPage } from '@/pages/PublicCampaignPage';
import { SpotifyCallbackPage } from '@/pages/SpotifyCallbackPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { SpotifyConnectPage } from '@/pages/SpotifyConnectPage';
import { PlaylistsPage } from '@/pages/PlaylistsPage';
import { PlaylistDetailsPage } from '@/pages/PlaylistDetailsPage';
import { CreatePlaylistPage } from '@/pages/CreatePlaylistPage';
import { EditPlaylistPage } from '@/pages/EditPlaylistPage';
import { PlaylistAnalyticsPage } from '@/pages/PlaylistAnalyticsPage';
import { ArtistsPage } from '@/pages/ArtistsPage';
import { ArtistDetailsPage } from '@/pages/ArtistDetailsPage';
import { TrackLibraryPage } from '@/pages/TrackLibraryPage';
import { SmartPlaylistPage } from '@/pages/SmartPlaylistPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { CampaignsPage } from '@/pages/CampaignsPage';
import { CampaignFormPage } from '@/pages/CampaignFormPage';
import { ImportExportPage } from '@/pages/ImportExportPage';
import { ActivityPage } from '@/pages/ActivityPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { ProfilePage } from '@/pages/ProfilePage';
import { PrivacyPolicyPage, TermsPage } from '@/pages/LegalPages';
import { NotFoundPage } from '@/pages/NotFoundPage';

/** Reset scroll position when navigating to a new path. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [pathname]);
  return <Outlet />;
}

export const routes: RouteObject[] = [
  {
    element: <ScrollToTop />,
    children: [
      // Public marketing + auth routes
      { path: '/', element: <LandingPage /> },
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { path: '/forgot-password', element: <ForgotPasswordPage /> },
      { path: '/privacy', element: <PrivacyPolicyPage /> },
      { path: '/terms', element: <TermsPage /> },
      { path: '/c/:slug', element: <PublicCampaignPage /> },
      { path: '/auth/spotify/callback', element: <SpotifyCallbackPage /> },

      // Protected workspace shell
      {
        element: <ProtectedRoute />,
        children: [
          { path: '/dashboard', element: <DashboardPage /> },
          { path: '/spotify', element: <SpotifyConnectPage /> },

          { path: '/playlists', element: <PlaylistsPage /> },
          { path: '/playlists/new', element: <CreatePlaylistPage /> },
          { path: '/playlists/:playlistId', element: <PlaylistDetailsPage /> },
          { path: '/playlists/:playlistId/edit', element: <EditPlaylistPage /> },
          { path: '/playlists/:playlistId/analytics', element: <PlaylistAnalyticsPage /> },

          { path: '/artists', element: <ArtistsPage /> },
          { path: '/artists/:artistId', element: <ArtistDetailsPage /> },

          { path: '/tracks', element: <TrackLibraryPage /> },
          { path: '/smart-playlist', element: <SmartPlaylistPage /> },
          { path: '/analytics', element: <AnalyticsPage /> },

          { path: '/campaigns', element: <CampaignsPage /> },
          { path: '/campaigns/new', element: <CampaignFormPage /> },
          { path: '/campaigns/:campaignId/edit', element: <CampaignFormPage /> },

          { path: '/import-export', element: <ImportExportPage /> },
          { path: '/activity', element: <ActivityPage /> },
          { path: '/settings', element: <SettingsPage /> },
          { path: '/profile', element: <ProfilePage /> },
        ],
      },

      // Catch-all
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
