import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { createId, db } from '../db/database';
import type { Interview, RoleTemplate } from '../types';
import { todayIsoDate } from '../utils/format';

interface InterviewFormModalProps {
  open: boolean;
  editingInterview: Interview | null;
  onClose: () => void;
  onSaved: (interview: Interview, isNew: boolean) => Promise<void> | void;
}

const DURATION_PRESETS = [30, 45, 60, 90] as const;

export function InterviewFormModal({
  open,
  editingInterview,
  onClose,
  onSaved,
}: InterviewFormModalProps) {
  const [candidateName, setCandidateName] = useState('');
  const [role, setRole] = useState('');
  const [templates, setTemplates] = useState<RoleTemplate[]>([]);
  const [template, setTemplate] = useState<RoleTemplate | null>(null);
  const [interviewer, setInterviewer] = useState('');
  const [date, setDate] = useState(todayIsoDate());
  const [targetDuration, setTargetDuration] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    void db.templates.orderBy('name').toArray().then(setTemplates);
    setTemplate(editingInterview?.template ?? null);
    if (editingInterview) {
      setCandidateName(editingInterview.candidateName);
      setRole(editingInterview.role);
      setInterviewer(editingInterview.interviewer);
      setDate(editingInterview.date);
      setTargetDuration(
        editingInterview.targetDurationMinutes !== null
          ? String(editingInterview.targetDurationMinutes)
          : '',
      );
    } else {
      setCandidateName('');
      setRole('');
      setInterviewer('');
      setDate(todayIsoDate());
      setTargetDuration('45');
    }
  }, [open, editingInterview]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedName = candidateName.trim();
    if (!trimmedName) {
      setError('Candidate name is required.');
      return;
    }

    let parsedDuration: number | null = null;
    if (targetDuration.trim() !== '') {
      const n = Number(targetDuration);
      if (!Number.isFinite(n) || n <= 0 || n > 480) {
        setError('Target duration must be between 1 and 480 minutes.');
        return;
      }
      parsedDuration = Math.round(n);
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      if (editingInterview) {
        const updated: Interview = {
          ...editingInterview,
          template,
          candidateName: trimmedName,
          role: role.trim(),
          interviewer: interviewer.trim(),
          date: date || todayIsoDate(),
          targetDurationMinutes: parsedDuration,
          updatedAt: now,
        };
        await db.interviews.put(updated);
        await onSaved(updated, false);
      } else {
        const created: Interview = {
          id: createId(),
          template,
          candidateName: trimmedName,
          role: role.trim(),
          interviewer: interviewer.trim(),
          date: date || todayIsoDate(),
          status: 'in_progress',
          verdict: 'pending',
          candidateNotes: '',
          candidateQuestions: '',
          elapsedSeconds: 0,
          targetDurationMinutes: parsedDuration,
          createdAt: now,
          updatedAt: now,
        };
        await db.interviews.add(created);
        await onSaved(created, true);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save interview.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold">
            {editingInterview ? 'Edit Interview Details' : 'New Interview'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4 p-5">
          {(templates.length > 0 || template) && (
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              Role template
              <select
                value={template?.id ?? ''}
                onChange={(e) => {
                  const next = templates.find((t) => t.id === e.target.value) ?? null;
                  // Fill the role unless the interviewer typed their own
                  if (!role.trim() || role === template?.name) setRole(next?.name ?? '');
                  setTemplate(next ?? (e.target.value ? template : null));
                }}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
              >
                <option value="">None (all topics)</option>
                {template && !templates.some((t) => t.id === template.id) && (
                  <option value={template.id}>{template.name} (deleted)</option>
                )}
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Candidate Name *
            </label>
            <input
              type="text"
              value={candidateName}
              onChange={(e) => setCandidateName(e.target.value)}
              placeholder="e.g., Alex Rivera"
              required
              autoFocus
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Role / Position (optional)
              </label>
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder="e.g., Senior Frontend Engineer"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Interviewer (optional)
              </label>
              <input
                type="text"
                value={interviewer}
                onChange={(e) => setInterviewer(e.target.value)}
                placeholder="Your name"
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Target Duration (min, optional)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={480}
                  value={targetDuration}
                  onChange={(e) => setTargetDuration(e.target.value)}
                  placeholder="None"
                  className="w-24 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
                />
                <div className="flex flex-wrap gap-1">
                  {DURATION_PRESETS.map((mins) => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => setTargetDuration(String(mins))}
                      className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                        targetDuration === String(mins)
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                      }`}
                    >
                      {mins}m
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              {saving
                ? 'Saving…'
                : editingInterview
                  ? 'Save Changes'
                  : 'Start Interview'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
