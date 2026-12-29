import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * Catches render-time crashes so a broken page never leaves a blank screen.
 * Kept free of app context (router/store) so it also works if a provider fails.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Surface the failure in the console for debugging / crash reporting.
    console.error('[mixsongs] Unhandled UI error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-5 py-12">
        <div className="w-full max-w-lg rounded-xl border border-border bg-card p-7 text-center shadow-card sm:p-9">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-destructive/10 text-destructive">
            <AlertTriangle className="h-6 w-6" aria-hidden />
          </div>
          <p className="mt-5 text-sm font-medium text-destructive">Something went wrong</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight text-foreground">We couldn&rsquo;t load this page</h1>
          <p className="mt-3 text-sm leading-relaxed text-muted">
            Please try again. If the problem continues, reload the page or come back in a few minutes.
          </p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
              }}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground transition hover:bg-elevated focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            >
              <RotateCcw className="h-4 w-4" /> Try again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            >
              <RefreshCw className="h-4 w-4" /> Reload page
            </button>
          </div>
          <a href="/" className="mt-5 inline-block text-xs font-medium text-muted underline-offset-4 transition hover:text-foreground hover:underline">
            Go to the MixSongs home page
          </a>
        </div>
      </div>
    );
  }
}
