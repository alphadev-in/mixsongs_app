import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/inter';
import '@fontsource-variable/sora';
import './styles/index.css';
import { AuthProvider } from '@/hooks/useAuth';
import { router } from '@/routes';
import { ErrorBoundary } from '@/components/common/ErrorBoundary';
import { TooltipProvider } from '@/components/ui/overlays';
import { Toaster } from '@/components/ui/toast';
import { isFirebaseConfigured } from '@/firebase/config';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
    mutations: {
      retry: 0,
    },
  },
});

function SetupNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-12">
      <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-8 shadow-lift">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">Setup required</p>
        <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground">Connect a Firebase project to run MixSongs</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          The web app is missing its Firebase configuration. Copy <code className="rounded bg-elevated px-1.5 py-0.5 text-xs">.env.example</code> to{' '}
          <code className="rounded bg-elevated px-1.5 py-0.5 text-xs">.env.local</code>, fill in the Firebase web app keys (and the Spotify client ID),
          then restart the dev server. For local testing set <code className="rounded bg-elevated px-1.5 py-0.5 text-xs">VITE_USE_FIREBASE_EMULATORS=true</code>{' '}
          and run the Firebase emulators.
        </p>
        <pre className="mt-4 overflow-x-auto rounded-xl border border-border bg-background/60 p-3 font-mono text-[11px] leading-relaxed text-muted">
{`VITE_FIREBASE_API_KEY=…
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your-project
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=…
VITE_FIREBASE_APP_ID=…
VITE_SPOTIFY_CLIENT_ID=…`}
        </pre>
        <p className="mt-4 text-xs text-muted">
          Deployment and Spotify setup steps are documented in <span className="font-medium text-foreground">README.md</span> and{' '}
          <span className="font-medium text-foreground">docs/SETUP.md</span>.
        </p>
      </div>
    </div>
  );
}

function Root() {
  if (!isFirebaseConfigured) {
    return (
      <ErrorBoundary>
        <SetupNotice />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <TooltipProvider delayDuration={250}>
            <RouterProvider router={router} />
            <Toaster />
          </TooltipProvider>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

const container = document.getElementById('root');
if (!container) throw new Error('Root element #root was not found in index.html');

ReactDOM.createRoot(container).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
