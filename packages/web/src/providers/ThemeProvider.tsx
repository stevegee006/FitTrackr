'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DEFAULT_APPEARANCE, type Appearance, type UserSettings } from '@fittrackr/shared';
import { apiFetch } from '@/lib/api-client';
import { useAuth } from '@/providers/AuthProvider';
import {
  applyAppearance,
  normalizeAppearance,
  readStoredAppearance,
  resolveDark,
  sameAppearance,
  storeAppearance,
} from '@/lib/appearance';

/**
 * Appearance: background, accent, glass, motion and mode (Round 4, Phase K).
 *
 * The inline script in app/layout.tsx has already put the stored choice on
 * <html> before first paint; this provider takes it from there. A change
 * applies at once (attributes on <html>), goes to localStorage, and — through
 * `AppearanceSync`, which lives inside the auth and query providers — to the
 * server, debounced, so it follows the athlete to other devices. On sign-in
 * the server's copy wins over this device's.
 *
 * Replaces the old dark-mode-only provider (handoff #37/#38: no flash any
 * more, and one source of truth).
 */

type Saver = (a: Appearance) => void;

interface ThemeContextType {
  appearance: Appearance;
  /** The mode as resolved now (System follows the OS; True Black is always dark). */
  isDark: boolean;
  /** Change some choices; applies now, saves to the server unless `persist: false`. */
  setAppearance: (patch: Partial<Appearance>, opts?: { persist?: boolean }) => void;
  /** Kept for older callers. */
  toggle: () => void;
  setDark: (dark: boolean) => void;
  /** @internal AppearanceSync */
  registerSaver: (fn: Saver | null) => void;
  /** @internal true while a local change waits to be saved */
  hasPendingSave: () => boolean;
}

const ThemeContext = createContext<ThemeContextType>({
  appearance: DEFAULT_APPEARANCE,
  isDark: false,
  setAppearance: () => {},
  toggle: () => {},
  setDark: () => {},
  registerSaver: () => {},
  hasPendingSave: () => false,
});

export function useTheme() {
  return useContext(ThemeContext);
}

const SAVE_DEBOUNCE_MS = 700;

export function ThemeProvider({ children }: { children: ReactNode }) {
  // Starts at the default for hydration; the mount effect reads the real one.
  const [appearance, setState] = useState<Appearance>(DEFAULT_APPEARANCE);
  const [isDark, setIsDark] = useState(false);
  const current = useRef<Appearance>(DEFAULT_APPEARANCE);
  const saver = useRef<Saver | null>(null);
  const pending = useRef<Appearance | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const commit = useCallback((next: Appearance) => {
    current.current = next;
    setState(next);
    setIsDark(applyAppearance(next));
  }, []);

  useEffect(() => {
    commit(readStoredAppearance() ?? DEFAULT_APPEARANCE);
  }, [commit]);

  // System mode follows the OS live.
  useEffect(() => {
    if (appearance.mode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setIsDark(applyAppearance(current.current));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [appearance.mode]);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const a = pending.current;
    if (a && saver.current) {
      pending.current = null;
      saver.current(a);
    }
  }, []);

  const setAppearance = useCallback(
    (patch: Partial<Appearance>, opts?: { persist?: boolean }) => {
      const next = normalizeAppearance({ ...current.current, ...patch });
      if (sameAppearance(next, current.current)) return;
      commit(next);
      storeAppearance(next);
      if (opts?.persist === false) return;
      pending.current = next;
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(flush, SAVE_DEBOUNCE_MS);
    },
    [commit, flush],
  );

  // Leaving the page mid-debounce: send it now.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [flush]);

  const value = useMemo<ThemeContextType>(
    () => ({
      appearance,
      isDark,
      setAppearance,
      toggle: () => setAppearance({ mode: resolveDark(current.current) ? 'light' : 'dark' }),
      setDark: (dark: boolean) => setAppearance({ mode: dark ? 'dark' : 'light' }),
      registerSaver: (fn) => {
        saver.current = fn;
      },
      hasPendingSave: () => pending.current !== null,
    }),
    [appearance, isDark, setAppearance],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/**
 * The server side of appearance. Rendered inside the auth and query providers
 * (app/layout.tsx). Signed out, it does nothing and choices stay on the device.
 */
export function AppearanceSync() {
  const { user } = useAuth();
  const { appearance, setAppearance, registerSaver, hasPendingSave } = useTheme();
  const queryClient = useQueryClient();
  const reconciled = useRef<string | null>(null);

  const { data } = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiFetch<{ data: UserSettings }>('/users/me/settings'),
    enabled: !!user,
    staleTime: 60_000,
  });

  const save = useMutation({
    mutationFn: (a: Appearance) =>
      apiFetch<{ data: UserSettings }>('/users/me/settings', { method: 'PUT', body: JSON.stringify({ appearance: a }) }),
    onSuccess: (res) => queryClient.setQueryData(['settings'], res),
  });
  const mutate = save.mutate;

  useEffect(() => {
    if (!user) {
      registerSaver(null);
      return;
    }
    registerSaver((a) => mutate(a));
    return () => registerSaver(null);
  }, [user, registerSaver, mutate]);

  // Once per signed-in user: the server's copy wins; if it has none yet but
  // this device has a choice, send that up so other devices get it.
  useEffect(() => {
    if (!user || !data?.data || reconciled.current === user.id) return;
    reconciled.current = user.id;
    if (hasPendingSave()) return;
    const server = data.data.appearance;
    if (server) {
      const next = normalizeAppearance(server);
      if (!sameAppearance(next, appearance)) setAppearance(next, { persist: false });
    } else if (readStoredAppearance()) {
      mutate(appearance);
    }
  }, [user, data, appearance, setAppearance, hasPendingSave, mutate]);

  return null;
}
