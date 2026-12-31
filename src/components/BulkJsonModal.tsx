import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Download,
  FileJson,
  Upload,
  X,
} from 'lucide-react';
import type { Question, Topic } from '../types';
import {
  applyBulkImport,
  exportQuestionsJson,
  previewBulkImport,
  type BulkImportMode,
} from '../utils/bulkImport';
import { useToast } from '../context/ToastContext';

const EXAMPLE_JSON = JSON.stringify(
  {
    topics: [
      {
        key: 'databases',
        name: 'Databases',
        description: 'SQL, indexing, transactions, and data modeling',
        order: 0,
      },
      {
        key: 'apis',
        name: 'APIs & Networking',
        description: 'REST, GraphQL, HTTP, auth, and caching',
        order: 1,
      },
    ],
    questions: [
      {
        key: 'sql-indexes',
        topic: 'Databases',
        level: 'Basic',
        text: 'What is a database index and why does it speed up reads?',
        notes:
          'B-tree / hash lookup avoids full table scans; trade-off is slower writes and extra disk space.',
        parentKey: null,
      },
      {
        key: 'sql-composite-index',
        topic: 'Databases',
        level: 'Intermediate',
        text: 'How does column order matter in a composite index?',
        notes:
          'Leftmost prefix rule: index (a, b) helps queries on (a) and (a, b), not (b) alone.',
        parentKey: 'sql-indexes',
      },
    ],
  },
  null,
  2,
);

interface BulkJsonModalProps {
  open: boolean;
  topics: readonly Topic[];
  questions: readonly Question[];
  activeTopicId: string | null;
  onClose: () => void;
  onImported: () => Promise<void>;
}

export function BulkJsonModal({
  open,
  topics,
  questions,
  activeTopicId,
  onClose,
  onImported,
}: BulkJsonModalProps) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'import' | 'export'>('import');
  const [rawJson, setRawJson] = useState('');
  const [mode, setMode] = useState<BulkImportMode>('upsert');
  const [targetTopicId, setTargetTopicId] = useState<string>('');
  const [exportScope, setExportScope] = useState<string>('all');
  const [includeTopicsInExport, setIncludeTopicsInExport] = useState(true);
  const [applying, setApplying] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setTargetTopicId(activeTopicId ?? topics[0]?.id ?? '');
    setExportScope(activeTopicId ?? 'all');
  }, [open, activeTopicId, topics]);

  const preview = useMemo(() => {
    if (!open || tab !== 'import' || !rawJson.trim()) return null;
    return previewBulkImport(
      rawJson,
      topics,
      questions,
      mode,
      mode === 'replace_topic' ? targetTopicId || null : null,
    );
  }, [open, tab, rawJson, topics, questions, mode, targetTopicId]);

  const exportedJson = useMemo(() => {
    if (!open || tab !== 'export') return '';
    return exportQuestionsJson(
      topics,
      questions,
      exportScope === 'all' ? null : exportScope,
      includeTopicsInExport,
    );
  }, [open, tab, topics, questions, exportScope, includeTopicsInExport]);

  if (!open) return null;

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setRawJson(text);
      showToast(`Loaded "${file.name}" for preview.`, 'info');
    } catch {
      showToast('Could not read file.', 'error');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleApply() {
    if (!preview || !preview.canApply) return;
    setApplying(true);
    try {
      const res = await applyBulkImport(preview);
      await onImported();
      setRawJson('');
      showToast(
        `Import applied: ${res.topicsCreated} topic(s) added, ${res.topicsUpdated} updated · ${res.added} question(s) added, ${res.updated} updated, ${res.deleted} deleted.`,
      );
      onClose();
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to apply import.',
        'error',
      );
    } finally {
      setApplying(false);
    }
  }

  async function handleCopyExport() {
    try {
      await navigator.clipboard.writeText(exportedJson);
      showToast('Questions JSON copied to clipboard.');
    } catch {
      showToast('Clipboard copy failed — select and copy manually.', 'error');
    }
  }

  function handleDownloadExport() {
    const blob = new Blob([exportedJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const topicSlug =
      exportScope === 'all'
        ? 'all-topics'
        : topics.find((t) => t.id === exportScope)?.key ?? 'topic';
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `interview-questions-${topicSlug}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast('Questions JSON downloaded.');
  }

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <FileJson className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-semibold">Bulk JSON Import / Export</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-200 px-5 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('import')}
            className={[
              'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === 'import'
                ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
            ].join(' ')}
          >
            Import JSON
          </button>
          <button
            type="button"
            onClick={() => setTab('export')}
            className={[
              'border-b-2 px-4 py-2.5 text-sm font-medium transition-colors',
              tab === 'export'
                ? 'border-indigo-600 text-indigo-600 dark:border-indigo-400 dark:text-indigo-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200',
            ].join(' ')}
          >
            Export JSON
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {tab === 'import' ? (
            <div className="space-y-4">
              {/* Controls row */}
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Import Mode
                    </label>
                    <select
                      value={mode}
                      onChange={(e) => setMode(e.target.value as BulkImportMode)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="upsert">Upsert by key (safe default)</option>
                      <option value="replace_topic">Replace selected topic</option>
                      <option value="replace_all">Replace all questions</option>
                    </select>
                  </div>

                  {mode === 'replace_topic' && (
                    <div>
                      <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                        Target Topic
                      </label>
                      <select
                        value={targetTopicId}
                        onChange={(e) => setTargetTopicId(e.target.value)}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                      >
                        {topics.length === 0 ? (
                          <option value="">No topics yet</option>
                        ) : (
                          topics.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setRawJson(EXAMPLE_JSON)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    Insert example
                  </button>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Upload .json
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => void handleFileUpload(e)}
                    className="hidden"
                  />
                </div>
              </div>

              <textarea
                rows={10}
                value={rawJson}
                onChange={(e) => setRawJson(e.target.value)}
                spellCheck={false}
                placeholder='Paste `{ "topics": [...], "questions": [...] }`, `{ "topics": [...] }` (topics only), or a flat `[...]` questions array.'
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-950"
              />

              {/* Dry-run preview */}
              {preview && (
                <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">Dry-Run Preview</h3>
                    {preview.parseError || preview.hasErrors ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                        <AlertCircle className="h-3.5 w-3.5" />
                        Fix errors before applying
                      </span>
                    ) : preview.canApply ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Ready to apply
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        No changes detected
                      </span>
                    )}
                  </div>

                  {preview.parseError ? (
                    <p className="text-sm text-rose-700 dark:text-rose-300">
                      {preview.parseError}
                    </p>
                  ) : (
                    <>
                      <div className="flex flex-wrap gap-2 text-xs font-medium">
                        <SummaryPill label="Topics +Add" count={preview.newTopics.length} tone="indigo" />
                        <SummaryPill label="Topics ~Upd" count={preview.topicsToUpdate.length} tone="amber" />
                        <SummaryPill label="Q +Add" count={preview.toAdd.length} tone="emerald" />
                        <SummaryPill label="Q ~Upd" count={preview.toUpdate.length} tone="amber" />
                        <SummaryPill label="Unchanged" count={preview.toUnchanged.length + preview.topicsToUnchanged.length} tone="slate" />
                        <SummaryPill label="Delete" count={preview.toDelete.length} tone="rose" />
                        <SummaryPill label="Errors" count={preview.errors.length} tone="rose" />
                      </div>

                      {preview.errors.length > 0 && (
                        <div className="max-h-40 space-y-1 overflow-y-auto rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                          {preview.errors.map((err, idx) => (
                            <div key={idx}>
                              <span className="font-semibold">
                                {err.section === 'topics' ? 'Topic ' : ''}
                                {err.row > 0 ? `Row ${err.row}` : 'Validation'}
                              </span>
                              {err.key ? ` (${err.key})` : ''}: {err.message}
                            </div>
                          ))}
                        </div>
                      )}

                      {!preview.hasErrors && preview.canApply && (
                        <div className="max-h-48 space-y-2 overflow-y-auto text-xs">
                          {preview.newTopics.map((t) => (
                            <div
                              key={`new-topic-${t.key}`}
                              className="flex flex-wrap items-center gap-2 rounded bg-white px-2.5 py-1.5 dark:bg-slate-900"
                            >
                              <span className="shrink-0 font-semibold text-indigo-700 dark:text-indigo-400">
                                + TOPIC
                              </span>
                              <span className="font-mono text-slate-500">{t.key}</span>
                              <span className="font-medium">{t.name}</span>
                              {t.description && (
                                <span className="truncate text-slate-500">
                                  — {t.description}
                                </span>
                              )}
                            </div>
                          ))}
                          {preview.topicsToUpdate.map(({ row, changes }) => (
                            <div
                              key={`upd-topic-${row.key}`}
                              className="flex flex-wrap items-center gap-2 rounded bg-white px-2.5 py-1.5 dark:bg-slate-900"
                            >
                              <span className="shrink-0 font-semibold text-indigo-700 dark:text-indigo-400">
                                ~ TOPIC
                              </span>
                              <span className="font-mono text-slate-500">{row.key}</span>
                              <span className="font-medium">{row.name}</span>
                              <span className="ml-auto rounded bg-indigo-100 px-1.5 py-0.5 text-[11px] text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
                                {changes.join(', ')}
                              </span>
                            </div>
                          ))}
                          {preview.toAdd.map((r) => (
                            <div
                              key={`add-${r.key}`}
                              className="flex items-start gap-2 rounded bg-white px-2.5 py-1.5 dark:bg-slate-900"
                            >
                              <span className="shrink-0 font-semibold text-emerald-700 dark:text-emerald-400">
                                + ADD
                              </span>
                              <span className="font-mono text-slate-500">{r.key}</span>
                              <span className="truncate">{r.text}</span>
                            </div>
                          ))}
                          {preview.toUpdate.map(({ row, changes }) => (
                            <div
                              key={`upd-${row.key}`}
                              className="flex flex-wrap items-center gap-2 rounded bg-white px-2.5 py-1.5 dark:bg-slate-900"
                            >
                              <span className="shrink-0 font-semibold text-amber-700 dark:text-amber-400">
                                ~ UPD
                              </span>
                              <span className="font-mono text-slate-500">{row.key}</span>
                              <span className="truncate">{row.text}</span>
                              <span className="ml-auto rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                                {changes.join(', ')}
                              </span>
                            </div>
                          ))}
                          {preview.toDelete.map((q) => (
                            <div
                              key={`del-${q.id}`}
                              className="flex items-start gap-2 rounded bg-white px-2.5 py-1.5 dark:bg-slate-900"
                            >
                              <span className="shrink-0 font-semibold text-rose-700 dark:text-rose-400">
                                - DEL
                              </span>
                              <span className="font-mono text-slate-500">{q.key}</span>
                              <span className="truncate">{q.text}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Export Scope
                    </label>
                    <select
                      value={exportScope}
                      onChange={(e) => setExportScope(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="all">
                        All topics ({topics.length} topics, {questions.length} questions)
                      </option>
                      {topics.map((t) => {
                        const count = questions.filter((q) => q.topicId === t.id).length;
                        return (
                          <option key={t.id} value={t.id}>
                            {t.name} ({count})
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={includeTopicsInExport}
                      onChange={(e) => setIncludeTopicsInExport(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Include topics metadata
                  </label>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleCopyExport()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Copy JSON
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadExport}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .json
                  </button>
                </div>
              </div>

              <textarea
                rows={16}
                readOnly
                value={exportedJson}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed outline-none dark:border-slate-700 dark:bg-slate-950"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Tip: Export your questions, bulk edit them in any editor, then paste or
                upload them back on the <strong>Import JSON</strong> tab to preview and
                apply updates by <code>key</code>.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Close
          </button>
          {tab === 'import' && (
            <button
              type="button"
              disabled={!preview?.canApply || applying}
              onClick={() => void handleApply()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              {applying ? 'Applying…' : 'Apply Import'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function SummaryPill({
  label,
  count,
  tone,
}: {
  label: string;
  count: number;
  tone: 'indigo' | 'emerald' | 'amber' | 'slate' | 'rose';
}) {
  const palette = {
    indigo: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300',
    emerald:
      'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
    amber: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
    slate: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    rose: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  }[tone];

  return (
    <span
      className={`rounded-full px-2.5 py-0.5 tabular-nums ${
        count === 0 ? 'opacity-50' : ''
      } ${palette}`}
    >
      {label}: {count}
    </span>
  );
}
