import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { ReactNode } from 'react';
import { api, normalizeSettings } from '../lib/api';
import type { UserSettings, ThemeId } from '../lib/types';
import type { DisplayMode } from '../lib/format';
import { useAuth } from './AuthContext';

interface SettingsCtx {
  settings: UserSettings | null;
  mode: DisplayMode;
  setMode: (m: DisplayMode) => void;
  balance: number;
  theme: ThemeId;
  setTheme: (t: ThemeId) => void;
  save: (patch: Partial<UserSettings>) => Promise<void>;
  refresh: () => Promise<void>;
}

const SettingsContext = createContext<SettingsCtx>({
  settings: null,
  mode: 'usd',
  setMode: () => {},
  balance: 10000,
  theme: 'original',
  setTheme: () => {},
  save: async () => {},
  refresh: async () => {},
});

function applyTheme(theme: ThemeId) {
  document.documentElement.setAttribute('data-theme', theme);
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [mode, setModeState] = useState<DisplayMode>(() => {
    return (localStorage.getItem('trd-display-mode') as DisplayMode) === 'pct' ? 'pct' : 'usd';
  });
  const [theme, setThemeState] = useState<ThemeId>(() => {
    return localStorage.getItem('trd-theme') === 'slate' ? 'slate' : 'original';
  });

  // Apply instantly on boot and whenever it changes.
  useEffect(() => { applyTheme(theme); }, [theme]);

  const setMode = (m: DisplayMode) => {
    setModeState(m);
    localStorage.setItem('trd-display-mode', m);
  };

  const setTheme = useCallback((t: ThemeId) => {
    setThemeState(t);
    localStorage.setItem('trd-theme', t);
    // Persist per-user (fire-and-forget; localStorage already covers this device).
    api('/settings', { method: 'PUT', body: JSON.stringify({ theme: t }) }).catch((err) => {
      console.error('Failed to persist theme:', err);
    });
  }, []);

  const refresh = useCallback(async () => {
    if (!user) { setSettings(null); return; }
    try {
      const data = await api<Record<string, unknown>>('/settings');
      const s = normalizeSettings(data);
      setSettings(s);
      // Server-persisted theme wins over the local default on a fresh device.
      setThemeState(s.theme);
      localStorage.setItem('trd-theme', s.theme);
    } catch (err) {
      console.error('Failed to load settings:', err);
    }
  }, [user]);

  useEffect(() => { refresh(); }, [refresh]);

  const save = useCallback(async (patch: Partial<UserSettings>) => {
    const data = await api<Record<string, unknown>>('/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    setSettings(normalizeSettings(data));
  }, []);

  const balance = settings?.starting_balance && settings.starting_balance > 0 ? settings.starting_balance : 10000;

  return (
    <SettingsContext.Provider value={{ settings, mode, setMode, balance, theme, setTheme, save, refresh }}>
      {children}
    </SettingsContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useSettings = () => useContext(SettingsContext);
