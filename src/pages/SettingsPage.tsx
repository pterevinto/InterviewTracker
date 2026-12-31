import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Database,
  Download,
  Monitor,
  Moon,
  RotateCcw,
  Save,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { MergePanel } from '../components/MergePanel';
import { TemplatesSection } from '../components/TemplatesSection';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { loadSampleData } from '../data/sampleData';
import {
  clearAllData,
  restoreFullBackup,
  validateBackupPayload,
} from '../db/database';
import {
  DEFAULT_RUBRIC,
  SCORES,
  SUB_QUESTION_UNLOCK_SCORE,
  type BackupPayload,
  type RubricMap,
  type Score,
  type ThemeMode,
} from '../types';
import { daysSince, formatDateTime, formatRelativeTime } from '../utils/format';

export function SettingsPage() {
  const {
    settings,
    dataCounts,
    hasAnyData,
    saveSettings,
    setTheme,
    refreshSettings,
    triggerBackup,
  } = useSettings();
  const { showToast } = useToast();
  const [dataVersion, setDataVersion] = useState(0);

  const [rubricDraft, setRubricDraft] = useState<RubricMap>(settings.rubric);
  const [rubricDirty, setRubricDirty] = useState(false);
  const [savingRubric, setSavingRubric] = useState(false);

  const [pendingRestore, setPendingRestore] = useState<BackupPayload | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [loadingSample, setLoadingSample] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);

  useEffect(() => {
    setRubricDraft(settings.rubric);
    setRubricDirty(false);
  }, [settings.rubric]);

  const backupAgeDays = daysSince(settings.lastBackupAt);
  const backupStale =
    hasAnyData && (backupAgeDays === null || backupAgeDays >= 7);

  async function handleThresholdChange(value: Score) {
    await saveSettings({ correctThreshold: value });
    showToast(`Correct answer threshold set to score ≥ ${value}.`);
  }

  function handleRubricFieldChange(score: Score, value: string) {
    setRubricDraft((prev) => ({ ...prev, [score]: value }));
    setRubricDirty(true);
  }

  async function handleSaveRubric() {
    setSavingRubric(true);
    try {
      const cleaned: RubricMap = { ...rubricDraft };
      for (const s of SCORES) {
        cleaned[s] = cleaned[s].trim() || DEFAULT_RUBRIC[s];
      }
      await saveSettings({ rubric: cleaned });
      setRubricDirty(false);
      showToast('Scoring rubric saved.');
    } finally {
      setSavingRubric(false);
    }
  }

  function handleResetRubricDraft() {
    setRubricDraft({ ...DEFAULT_RUBRIC });
    setRubricDirty(true);
  }

  async function handleBackupDownload() {
    try {
      await triggerBackup();
      showToast('Full backup downloaded as JSON.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to create backup.',
        'error',
      );
    }
  }

  async function handleBackupFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    setRestoreError(null);
    setPendingRestore(null);
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const result = validateBackupPayload(parsed);
      if (result.error || !result.payload) {
        setRestoreError(result.error ?? 'Invalid backup file.');
        return;
      }
      setPendingRestore(result.payload);
    } catch (err) {
      setRestoreError(
        `Could not read JSON file: ${err instanceof Error ? err.message : 'invalid JSON'}`,
      );
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  async function handleConfirmRestore() {
    if (!pendingRestore) return;
    setRestoring(true);
    try {
      await restoreFullBackup(pendingRestore);
      await refreshSettings();
      setDataVersion((v) => v + 1);
      setPendingRestore(null);
      showToast('Backup restored successfully.');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Restore failed.',
        'error',
      );
    } finally {
      setRestoring(false);
    }
  }

  async function handleLoadSampleData() {
    setLoadingSample(true);
    try {
      const res = await loadSampleData();
      await refreshSettings();
      setDataVersion((v) => v + 1);
      if (res.added === 0 && res.updated === 0) {
        showToast('Sample questions are already up to date.', 'info');
      } else {
        showToast(
          `Loaded sample data: ${res.topicsCreated} topic(s), ${res.added} added, ${res.updated} updated.`,
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load sample data.',
        'error',
      );
    } finally {
      setLoadingSample(false);
    }
  }

  async function handleClearAllData() {
    setClearing(true);
    try {
      await clearAllData();
      await refreshSettings();
      setDataVersion((v) => v + 1);
      setConfirmClear(false);
      showToast('All local data cleared.', 'info');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to clear data.',
        'error',
      );
    } finally {
      setClearing(false);
    }
  }

  const themeChoices: { mode: ThemeMode; label: string; desc: string; Icon: typeof Sun }[] = [
    { mode: 'light', label: 'Light', desc: 'Bright daytime workspace', Icon: Sun },
    { mode: 'dark', label: 'Dark', desc: 'Easy on the eyes in low light', Icon: Moon },
    { mode: 'system', label: 'System', desc: 'Follow your OS setting', Icon: Monitor },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings & Backup</h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          All data is stored locally in your browser&apos;s IndexedDB. Nothing leaves
          your device unless you download a backup or export a report.
        </p>
      </div>

      {/* Appearance */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Appearance</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Choose your preferred theme. Printed / PDF reports always use a clean light layout.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {themeChoices.map(({ mode, label, desc, Icon }) => {
            const active = settings.theme === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => void setTheme(mode)}
                className={[
                  'flex flex-col items-start rounded-lg border p-3.5 text-left transition-colors',
                  active
                    ? 'border-indigo-500 bg-indigo-50/70 ring-1 ring-indigo-500 dark:border-indigo-400 dark:bg-indigo-950/50 dark:ring-indigo-400'
                    : 'border-slate-200 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/70',
                ].join(' ')}
              >
                <Icon
                  className={`h-4 w-4 ${
                    active
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <span className="mt-2 text-sm font-medium">{label}</span>
                <span className="text-xs text-slate-500 dark:text-slate-400">{desc}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Correct threshold */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Report Threshold</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Minimum score (1–5) counted as a <strong>correct answer</strong> in interviewee
          reports. Reports update immediately when changed. Conditional sub-questions
          always unlock at score ≥ {SUB_QUESTION_UNLOCK_SCORE}.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {SCORES.map((score) => {
            const active = settings.correctThreshold === score;
            return (
              <button
                key={score}
                type="button"
                onClick={() => void handleThresholdChange(score)}
                className={[
                  'inline-flex h-10 min-w-16 items-center justify-center rounded-lg border px-3 text-sm font-semibold transition-colors',
                  active
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm dark:border-indigo-500 dark:bg-indigo-500'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700',
                ].join(' ')}
              >
                ≥ {score}
              </button>
            );
          })}
        </div>
      </section>

      {/* Editable 1–5 Scoring Rubric */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">1–5 Scoring Rubric Legend</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Shown as a quick reference popover during live interviews and optionally
              included in exported reports.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetRubricDraft}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset defaults
          </button>
        </div>

        <div className="mt-4 space-y-2.5">
          {SCORES.map((score) => (
            <label key={score} className="flex items-center gap-3">
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-sm font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                {score}
              </span>
              <input
                type="text"
                value={rubricDraft[score]}
                onChange={(e) => handleRubricFieldChange(score, e.target.value)}
                placeholder={DEFAULT_RUBRIC[score]}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
            </label>
          ))}
        </div>

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            disabled={!rubricDirty || savingRubric}
            onClick={() => void handleSaveRubric()}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            <Save className="h-4 w-4" />
            {savingRubric ? 'Saving…' : 'Save rubric'}
          </button>
        </div>
      </section>

      {/* Backup & Restore */}
      <TemplatesSection key={dataVersion} />

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">Backup & Restore</h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
              Export everything (topics, questions, interviews, responses, and settings)
              to a JSON file for safekeeping or moving to another browser.
            </p>
          </div>
          <span
            className={[
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium',
              backupStale
                ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
            ].join(' ')}
          >
            <Database className="h-3.5 w-3.5" />
            {settings.lastBackupAt
              ? `Last backup ${formatRelativeTime(settings.lastBackupAt)}`
              : 'Never backed up'}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-center sm:grid-cols-4 dark:border-slate-800 dark:bg-slate-950/60">
          <StatCell label="Topics" value={dataCounts.topics} />
          <StatCell label="Questions" value={dataCounts.questions} />
          <StatCell label="Interviews" value={dataCounts.interviews} />
          <StatCell label="Responses" value={dataCounts.responses} />
        </div>

        <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
          {formatDateTime(settings.lastBackupAt)}
          {backupStale ? ' — consider downloading a fresh backup.' : ''}
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void handleBackupDownload()}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            <Download className="h-4 w-4" />
            Download Backup (JSON)
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Upload className="h-4 w-4" />
            Restore from Backup…
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleBackupFileSelect(e)}
            className="hidden"
          />
        </div>

        {restoreError && (
          <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            {restoreError}
          </div>
        )}

        {pendingRestore && (
          <MergePanel
            payload={pendingRestore}
            onDone={async () => {
              await refreshSettings();
              setDataVersion((v) => v + 1);
              setPendingRestore(null);
            }}
          />
        )}

        {pendingRestore && (
          <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/50">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
              <div className="flex-1 text-sm">
                <p className="font-medium text-amber-900 dark:text-amber-200">
                  Replace all current local data with this backup?
                </p>
                <p className="mt-1 text-amber-800 dark:text-amber-300">
                  Exported {formatDateTime(pendingRestore.exportedAt)} ·{' '}
                  {pendingRestore.data.topics.length} topics,{' '}
                  {pendingRestore.data.questions.length} questions,{' '}
                  {pendingRestore.data.interviews.length} interviews,{' '}
                  {pendingRestore.data.responses.length} responses.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={restoring}
                    onClick={() => void handleConfirmRestore()}
                    className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 disabled:opacity-60"
                  >
                    {restoring ? 'Restoring…' : 'Confirm Restore'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingRestore(null)}
                    className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Starter sample data & reset */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Sample Data & Reset</h2>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Load a generic starter bank (3 topics, 13 questions with multi-level sub-questions)
          to explore the app, or wipe all local browser data.
        </p>

        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={loadingSample}
            onClick={() => void handleLoadSampleData()}
            className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-950"
          >
            <Sparkles className="h-4 w-4" />
            {loadingSample ? 'Loading…' : 'Load Sample Data'}
          </button>

          {!confirmClear ? (
            <button
              type="button"
              disabled={!hasAnyData}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-rose-200 bg-white px-4 py-2 text-sm font-medium text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-400 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-4 w-4" />
              Clear All Data
            </button>
          ) : (
            <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-sm dark:border-rose-800 dark:bg-rose-950/60">
              <span className="font-medium text-rose-800 dark:text-rose-200">
                Permanently delete everything?
              </span>
              <button
                type="button"
                disabled={clearing}
                onClick={() => void handleClearAllData()}
                className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {clearing ? 'Clearing…' : 'Yes, delete all'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

function StatCell({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-lg font-bold tabular-nums">{value}</div>
      <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
    </div>
  );
}
