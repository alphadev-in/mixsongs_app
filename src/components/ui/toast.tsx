import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useUiStore, type ToastItem } from '@/store/uiStore';
import { cn } from '@/lib/utils';

const ICONS = {
  success: CheckCircle2,
  error: XCircle,
  info: Info,
  warning: AlertTriangle,
} as const;

const STYLES = {
  success: 'border-primary/30 text-primary',
  error: 'border-destructive/35 text-destructive',
  info: 'border-sky-500/30 text-sky-500 dark:text-sky-300',
  warning: 'border-amber-500/35 text-amber-500 dark:text-amber-300',
} as const;

function ToastCard({ item }: { item: ToastItem }) {
  const dismiss = useUiStore((state) => state.dismissToast);
  const Icon = ICONS[item.variant];

  useEffect(() => {
    const timeout = window.setTimeout(() => dismiss(item.id), item.variant === 'error' ? 9000 : 5000);
    return () => window.clearTimeout(timeout);
  }, [dismiss, item.id, item.variant]);

  return (
    <div
      role={item.variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'pointer-events-auto flex w-[min(92vw,380px)] items-start gap-3 rounded-2xl border bg-card/95 p-3.5 pr-2.5 shadow-lift backdrop-blur animate-slide-in-right',
        STYLES[item.variant],
      )}
    >
      <Icon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-foreground">{item.title}</p>
        {item.description ? <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{item.description}</p> : null}
        {item.action ? (
          item.action.href ? (
            <a
              href={item.action.href}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 inline-block text-[13px] font-semibold text-primary underline-offset-2 hover:underline"
            >
              {item.action.label}
            </a>
          ) : (
            <button
              type="button"
              onClick={() => {
                item.action?.onClick?.();
                dismiss(item.id);
              }}
              className="mt-1.5 text-[13px] font-semibold text-primary underline-offset-2 hover:underline"
            >
              {item.action.label}
            </button>
          )
        ) : null}
      </div>
      <button
        type="button"
        onClick={() => dismiss(item.id)}
        className="rounded-lg p-1 text-muted transition hover:bg-elevated hover:text-foreground"
        aria-label="Dismiss notification"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

export function Toaster() {
  const toasts = useUiStore((state) => state.toasts);
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[100] flex flex-col items-end gap-2 sm:bottom-6 sm:right-6" aria-live="polite">
      {toasts.map((item) => (
        <ToastCard key={item.id} item={item} />
      ))}
    </div>
  );
}
