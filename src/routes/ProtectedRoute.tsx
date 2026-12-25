import { Navigate, useLocation } from 'react-router-dom';
import { Spinner } from '@/components/ui/primitives';
import { WorkspaceProvider } from '@/hooks/WorkspaceProvider';
import { AppShell } from '@/components/layout/AppShell';
import { useAuthStore } from '@/store/authStore';

/**
 * Gate for every workspace page. Waits for Firebase Auth to restore the
 * persistent session, then either renders the app shell (with live workspace
 * subscriptions) or redirects to /login remembering where the user wanted to go.
 */
export function ProtectedRoute() {
  const initializing = useAuthStore((state) => state.initializing);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();

  if (initializing) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Spinner label="Restoring your session…" />
      </div>
    );
  }

  if (!user) {
    const from = `${location.pathname}${location.search}`;
    return <Navigate to="/login" replace state={{ from }} />;
  }

  return (
    <WorkspaceProvider>
      <AppShell />
    </WorkspaceProvider>
  );
}
