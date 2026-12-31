import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  db,
  downloadFullBackup,
  getOrInitSettings,
  updateSettings as dbUpdateSettings,
} from '../db/database';
import { DEFAULT_SETTINGS, type AppSettings, type ThemeMode } from '../types';
import {
  applyTheme,
  readStoredTheme,
  subscribeSystemThemeChange,
} from '../utils/theme';

export interface DataCounts {
  topics: number;
  questions: number;
  interviews: number;
  responses: number;
}

interface SettingsContextValue {
  settings: AppSettings;
  loading: boolean;
  dataCounts: DataCounts;
  hasAnyData: boolean;
  saveSettings: (patch: Partial<Omit<AppSettings, 'id'>>) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshCounts: () => Promise<void>;
  triggerBackup: () => Promise<void>;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<AppSettings>(() => ({
    ...DEFAULT_SETTINGS,
    theme: readStoredTheme(),
  }));
  const [loading, setLoading] = useState(true);
  const [dataCounts, setDataCounts] = useState<DataCounts>({
    topics: 0,
    questions: 0,
    interviews: 0,
    responses: 0,
  });

  const refreshCounts = useCallback(async () => {
    const [topics, questions, interviews, responses] = await Promise.all([
      db.topics.count(),
      db.questions.count(),
      db.interviews.count(),
      db.responses.count(),
    ]);
    setDataCounts({ topics, questions, interviews, responses });
  }, []);

  const refreshSettings = useCallback(async () => {
    const loaded = await getOrInitSettings();
    setSettings(loaded);
    applyTheme(loaded.theme);
    await refreshCounts();
  }, [refreshCounts]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const loaded = await getOrInitSettings();
        if (!active) return;
        setSettings(loaded);
        applyTheme(loaded.theme);
        await refreshCounts();
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [refreshCounts]);

  useEffect(() => {
    if (settings.theme !== 'system') return;
    return subscribeSystemThemeChange(() => {
      applyTheme('system');
    });
  }, [settings.theme]);

  const saveSettings = useCallback(
    async (patch: Partial<Omit<AppSettings, 'id'>>) => {
      const next = await dbUpdateSettings(patch);
      setSettings(next);
      if (patch.theme) {
        applyTheme(next.theme);
      }
    },
    [],
  );

  const setTheme = useCallback(
    async (theme: ThemeMode) => {
      applyTheme(theme);
      setSettings((prev) => ({ ...prev, theme }));
      const next = await dbUpdateSettings({ theme });
      setSettings(next);
    },
    [],
  );

  const triggerBackup = useCallback(async () => {
    const payload = await downloadFullBackup();
    setSettings(payload.data.settings);
    await refreshCounts();
  }, [refreshCounts]);

  const hasAnyData =
    dataCounts.topics > 0 ||
    dataCounts.questions > 0 ||
    dataCounts.interviews > 0;

  const value = useMemo<SettingsContextValue>(
    () => ({
      settings,
      loading,
      dataCounts,
      hasAnyData,
      saveSettings,
      setTheme,
      refreshSettings,
      refreshCounts,
      triggerBackup,
    }),
    [
      settings,
      loading,
      dataCounts,
      hasAnyData,
      saveSettings,
      setTheme,
      refreshSettings,
      refreshCounts,
      triggerBackup,
    ],
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
}

export function useSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useSettings must be used inside SettingsProvider');
  }
  return ctx;
}
