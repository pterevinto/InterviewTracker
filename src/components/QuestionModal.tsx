import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import {
  createId,
  db,
  ensureUniqueKey,
  slugifyKey,
} from '../db/database';
import {
  QUESTION_LEVELS,
  type Question,
  type QuestionLevel,
  type Topic,
} from '../types';
import {
  buildQuestionTree,
  flattenQuestionTree,
  wouldCreateCycle,
} from '../utils/questionTree';

interface QuestionModalProps {
  open: boolean;
  topics: readonly Topic[];
  allQuestions: readonly Question[];
  editingQuestion: Question | null;
  defaultTopicId: string;
  defaultParentId: string | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
}

export function QuestionModal({
  open,
  topics,
  allQuestions,
  editingQuestion,
  defaultTopicId,
  defaultParentId,
  onClose,
  onSaved,
}: QuestionModalProps) {
  const [topicId, setTopicId] = useState(defaultTopicId);
  const [parentId, setParentId] = useState<string>(defaultParentId ?? '');
  const [level, setLevel] = useState<QuestionLevel>('Basic');
  const [text, setText] = useState('');
  const [notes, setNotes] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [archived, setArchived] = useState(false);
  useEffect(() => {
    if (open) setArchived(editingQuestion?.archived ?? false);
  }, [open, editingQuestion]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingQuestion) {
      setTopicId(editingQuestion.topicId);
      setParentId(editingQuestion.parentId ?? '');
      setLevel(editingQuestion.level);
      setText(editingQuestion.text);
      setNotes(editingQuestion.notes);
      setKeyInput(editingQuestion.key);
    } else {
      setTopicId(defaultTopicId || topics[0]?.id || '');
      setParentId(defaultParentId ?? '');
      setLevel('Basic');
      setText('');
      setNotes('');
      setKeyInput('');
    }
  }, [open, editingQuestion, defaultTopicId, defaultParentId, topics]);

  const parentOptions = useMemo(() => {
    const topicQuestions = allQuestions.filter((q) => q.topicId === topicId);
    const flat = flattenQuestionTree(buildQuestionTree(topicQuestions));
    return flat.filter(({ question }) => {
      if (!editingQuestion) return true;
      return !wouldCreateCycle(allQuestions, editingQuestion.id, question.id);
    });
  }, [allQuestions, topicId, editingQuestion]);

  // If topic changes and selected parent doesn't belong to new topic, reset parent
  useEffect(() => {
    if (!parentId) return;
    const valid = parentOptions.some((opt) => opt.question.id === parentId);
    if (!valid) {
      setParentId('');
    }
  }, [parentOptions, parentId]);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const trimmedText = text.trim();
    if (!topicId) {
      setError('Please select a topic.');
      return;
    }
    if (!trimmedText) {
      setError('Question text is required.');
      return;
    }

    const otherKeys = new Set(
      allQuestions
        .filter((q) => q.id !== editingQuestion?.id)
        .map((q) => q.key),
    );

    const rawKey = keyInput.trim();
    let finalKey: string;
    if (rawKey) {
      const normalized = rawKey.replace(/\s+/g, '-');
      if (otherKeys.has(normalized)) {
        setError(`Key "${normalized}" is already used by another question.`);
        return;
      }
      finalKey = normalized;
    } else {
      const topic = topics.find((t) => t.id === topicId);
      const prefix = slugifyKey(topic?.key ?? 'q', 'q').slice(0, 16);
      const base = `${prefix}-${slugifyKey(trimmedText, 'q').slice(0, 32)}`;
      finalKey = ensureUniqueKey(base, otherKeys);
    }

    const resolvedParentId = parentId || null;
    if (
      editingQuestion &&
      wouldCreateCycle(allQuestions, editingQuestion.id, resolvedParentId)
    ) {
      setError('Selected parent would create a circular reference.');
      return;
    }

    setSaving(true);
    try {
      const now = new Date().toISOString();
      if (editingQuestion) {
        await db.questions.put({
          ...editingQuestion,
          archived,
          key: finalKey,
          topicId,
          parentId: resolvedParentId,
          level,
          text: trimmedText,
          notes: notes.trim(),
          updatedAt: now,
        });
        await onSaved('Question updated.');
      } else {
        const siblings = allQuestions.filter(
          (q) => q.topicId === topicId && q.parentId === resolvedParentId,
        );
        const nextOrder =
          siblings.reduce((max, q) => Math.max(max, q.order), -1) + 1;

        const newQuestion: Question = {
          id: createId(),
          archived,
          key: finalKey,
          topicId,
          parentId: resolvedParentId,
          level,
          text: trimmedText,
          notes: notes.trim(),
          order: nextOrder,
          createdAt: now,
          updatedAt: now,
        };
        await db.questions.add(newQuestion);
        await onSaved(
          resolvedParentId ? 'Sub-question added.' : 'Question added.',
        );
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save question.');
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
      <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h2 className="text-base font-semibold">
            {editingQuestion
              ? 'Edit Question'
              : defaultParentId
                ? 'New Sub-Question'
                : 'New Question'}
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Topic *
              </label>
              <select
                value={topicId}
                onChange={(e) => setTopicId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              >
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Level *
              </label>
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value as QuestionLevel)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
              >
                {QUESTION_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Parent Question (optional — unlocks when parent is scored ≥ 3)
            </label>
            <select
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="">None (top-level question)</option>
              {parentOptions.map(({ question, depth }) => (
                <option key={question.id} value={question.id}>
                  {'— '.repeat(depth)}
                  {question.text.length > 72
                    ? `${question.text.slice(0, 72)}…`
                    : question.text}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Question *
            </label>
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="e.g., What is a closure in JavaScript, and give a practical use case?"
              required
              autoFocus
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Notes / Expected Answer (optional)
            </label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Key concepts, ideal answer cues, follow-up hints, or red flags..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Stable Key (optional — used for JSON bulk upsert)
            </label>
            <input
              type="text"
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
              placeholder="Auto-generated if left blank (e.g., js-closures)"
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950"
            />
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
            Archived (hide this question and its sub-questions from interviews)
          </label>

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
                : editingQuestion
                  ? 'Save Changes'
                  : 'Add Question'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
