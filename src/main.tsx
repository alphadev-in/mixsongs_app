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

function UnavailableNotice() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-5 py-12">
      <div className="w-full max-w-md rounded-xl border border-border bg-card p-8">
        <p className="text-sm font-semibold text-primary">MixSongs</p>
        <h1 className="mt-2 font-display text-2xl font-bold tracking-tight text-foreground">We&rsquo;ll be right back</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted">
          MixSongs is temporarily unavailable. Please try again in a few minutes. If the problem continues, contact support.
        </p>
      </div>
    </div>
  );
}

function Root() {
  if (!isFirebaseConfigured) {
    return (
      <ErrorBoundary>
        <UnavailableNotice />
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
