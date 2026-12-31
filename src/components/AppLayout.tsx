import { useState } from 'react';
import {
  ClipboardList,
  Download,
  FileQuestion,
  Monitor,
  Moon,
  Settings,
  Sun,
} from 'lucide-react';
import { Link, NavLink } from 'react-router-dom';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import type { ThemeMode } from '../types';
import { daysSince, formatRelativeTime } from '../utils/format';
import { AppLogo } from './AppLogo';

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  [
    'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors sm:px-3',
    isActive
      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100',
  ].join(' ');

const THEME_OPTIONS: readonly {
  mode: ThemeMode;
  label: string;
  Icon: typeof Sun;
}[] = [
  { mode: 'light', label: 'Light', Icon: Sun },
  { mode: 'dark', label: 'Dark', Icon: Moon },
  { mode: 'system', label: 'System', Icon: Monitor },
];

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { settings, hasAnyData, triggerBackup } = useSettings();
  const { showToast } = useToast();
  const [backingUp, setBackingUp] = useState(false);

  const backupAgeDays = daysSince(settings.lastBackupAt);
  const backupStale =
    hasAnyData && (backupAgeDays === null || backupAgeDays >= 7);

  async function handleQuickBackup() {
    setBackingUp(true);
    try {
      await triggerBackup();
      showToast('Backup downloaded as JSON.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to create backup.',
        'error',
      );
    } finally {
      setBackingUp(false);
    }
  }

  function cycleTheme() {
    const order: ThemeMode[] = ['light', 'dark', 'system'];
    const idx = order.indexOf(settings.theme);
    return order[(idx + 1) % order.length];
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3 sm:gap-6">
            <Link
              to="/"
              className="flex shrink-0 items-center gap-2 text-base font-bold tracking-tight text-indigo-600 dark:text-indigo-400"
            >
              <AppLogo className="h-7 w-7 shrink-0" />
              <span className="hidden sm:inline">InterviewTracker</span>
            </Link>
            <nav className="flex items-center gap-1" aria-label="Main navigation">
              <NavLink to="/" end className={navLinkClass}>
                <ClipboardList className="h-4 w-4" />
                <span className="hidden sm:inline">Interviews</span>
              </NavLink>
              <NavLink to="/questions" className={navLinkClass}>
                <FileQuestion className="h-4 w-4" />
                <span className="hidden sm:inline">Question Bank</span>
              </NavLink>
              <NavLink to="/settings" className={navLinkClass}>
                <Settings className="h-4 w-4" />
                <span className="hidden sm:inline">Settings</span>
              </NavLink>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {/* Last-backup reminder badge + one-click backup */}
            <button
              type="button"
              onClick={handleQuickBackup}
              disabled={backingUp}
              title={
                settings.lastBackupAt
                  ? `Last backup: ${formatRelativeTime(settings.lastBackupAt)}. Click to download a fresh JSON backup.`
                  : 'Never backed up. Click to download a JSON backup.'
              }
              className={[
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60',
                backupStale
                  ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700',
              ].join(' ')}
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden md:inline">
                {settings.lastBackupAt
                  ? `Backup: ${formatRelativeTime(settings.lastBackupAt)}`
                  : 'No backup yet'}
              </span>
            </button>

            {/* Theme switcher: segmented on sm+, cycle button on narrow mobile */}
            <ThemeSegmentedControl />
            <MobileThemeButton cycleTheme={cycleTheme} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}

function ThemeSegmentedControl() {
  const { settings, setTheme } = useSettings();
  return (
    <div
      className="hidden items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 sm:inline-flex dark:border-slate-700 dark:bg-slate-800"
      role="group"
      aria-label="Color theme"
    >
      {THEME_OPTIONS.map(({ mode, label, Icon }) => {
        const active = settings.theme === mode;
        return (
          <button
            key={mode}
            type="button"
            onClick={() => void setTheme(mode)}
            title={`${label} theme`}
            aria-label={`${label} theme`}
            aria-pressed={active}
            className={[
              'inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors',
              active
                ? 'bg-white text-indigo-600 shadow-sm dark:bg-slate-900 dark:text-indigo-400'
                : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-100',
            ].join(' ')}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}

function MobileThemeButton({ cycleTheme }: { cycleTheme: () => ThemeMode }) {
  const { settings, setTheme } = useSettings();
  const current =
    THEME_OPTIONS.find((opt) => opt.mode === settings.theme) ?? THEME_OPTIONS[2];
  const Icon = current.Icon;

  return (
    <button
      type="button"
      onClick={() => void setTheme(cycleTheme())}
      title={`Theme: ${current.label} (tap to switch)`}
      aria-label={`Theme: ${current.label}`}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 sm:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}
