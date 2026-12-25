import { create } from 'zustand';
import type { ThemePreference } from '@/types/models';

export type ToastVariant = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  variant: ToastVariant;
  /** Optional action button rendered inside the toast. */
  action?: { label: string; href?: string; onClick?: () => void };
}

interface UiState {
  theme: ThemePreference;
  sidebarOpen: boolean;
  toasts: ToastItem[];
  setTheme: (theme: ThemePreference) => void;
  applyTheme: () => void;
  setSidebarOpen: (open: boolean) => void;
  toggleSidebar: () => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
}

const THEME_KEY = 'mixsongs.theme';

function readStoredTheme(): ThemePreference {
  try {
    const value = localStorage.getItem(THEME_KEY);
    if (value === 'dark' || value === 'light' || value === 'system') return value;
  } catch {
    // localStorage unavailable
  }
  return 'dark';
}

function resolveTheme(theme: ThemePreference): 'dark' | 'light' {
  if (theme !== 'system') return theme;
  if (typeof window === 'undefined') return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const useUiStore = create<UiState>((set, get) => ({
  theme: readStoredTheme(),
  sidebarOpen: false,
  toasts: [],
  setTheme: (theme) => {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
    set({ theme });
    get().applyTheme();
  },
  applyTheme: () => {
    if (typeof document === 'undefined') return;
    const resolved = resolveTheme(get().theme);
    document.documentElement.classList.toggle('dark', resolved === 'dark');
    document.documentElement.classList.toggle('light', resolved === 'light');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#090909' : '#f6f6f8');
  },
  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
  pushToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    set((state) => ({ toasts: [...state.toasts.slice(-3), { ...toast, id }] }));
    return id;
  },
  dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),
}));

/** Convenience helper usable outside React components. */
export const toast = {
  success: (title: string, description?: string) => useUiStore.getState().pushToast({ title, description, variant: 'success' }),
  error: (title: string, description?: string) => useUiStore.getState().pushToast({ title, description, variant: 'error' }),
  info: (title: string, description?: string) => useUiStore.getState().pushToast({ title, description, variant: 'info' }),
  warning: (title: string, description?: string) => useUiStore.getState().pushToast({ title, description, variant: 'warning' }),
};

export function useToast() {
  const pushToast = useUiStore((state) => state.pushToast);
  return {
    toast: pushToast,
    success: (title: string, description?: string) => pushToast({ title, description, variant: 'success' }),
    error: (title: string, description?: string) => pushToast({ title, description, variant: 'error' }),
    info: (title: string, description?: string) => pushToast({ title, description, variant: 'info' }),
    warning: (title: string, description?: string) => pushToast({ title, description, variant: 'warning' }),
  };
}
