import { useEffect, useState } from 'react';
import { useToast } from '../context/ToastContext';
import type { BackupPayload } from '../types';
import { applyMerge, planMerge, readLocalData, type MergeOptions } from '../utils/backupMerge';

export function MergePanel({ payload, onDone }: { payload: BackupPayload; onDone: () => Promise<void> }) {
  const { showToast } = useToast();
  const [local, setLocal] = useState<Awaited<ReturnType<typeof readLocalData>> | null>(null);
  const [options, setOptions] = useState<MergeOptions>({ bank: true, interviews: true, conflicts: 'mine' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void readLocalData().then(setLocal);
  }, [payload]);

  if (!local) return null;
  const { counts, writes } = planMerge(local, payload.data, options);
  const total = Object.values(writes).reduce((sum, rows) => sum + rows.length, 0);

  async function merge() {
    setBusy(true);
    try {
      await applyMerge(payload.data, options);
      showToast('Backup merged.');
      await onDone();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Merge failed. Nothing was changed.', 'error');
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-3 rounded-lg border border-indigo-200 p-4 text-sm dark:border-indigo-900">
      <p className="font-medium">Or merge the backup (nothing is deleted, settings stay as they are)</p>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={options.bank} onChange={(e) => setOptions({ ...options, bank: e.target.checked })} />
          Question bank and templates
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={options.interviews} onChange={(e) => setOptions({ ...options, interviews: e.target.checked })} />
          Interviews
        </label>
        <label className="flex items-center gap-2">
          On conflicts
          <select
            value={options.conflicts}
            onChange={(e) => setOptions({ ...options, conflicts: e.target.value as MergeOptions['conflicts'] })}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="mine">Keep mine</option>
            <option value="backup">Use backup</option>
          </select>
        </label>
      </div>
      <ul className="text-xs text-slate-600 dark:text-slate-400">
        {counts.map((c) => (
          <li key={c.label}>
            {c.label}: {c.add} new, {c.conflict} conflicting, {c.same} unchanged
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={busy || total === 0}
        onClick={() => void merge()}
        className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
      >
        {total === 0 ? 'Nothing to merge' : `Merge ${total} record(s)`}
      </button>
    </div>
  );
}
