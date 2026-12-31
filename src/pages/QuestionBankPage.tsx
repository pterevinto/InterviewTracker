import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  FileJson,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Sparkles,
  StickyNote,
  Trash2,
} from 'lucide-react';
import { BulkJsonModal } from '../components/BulkJsonModal';
import { LevelBadge } from '../components/Badges';
import { QuestionModal } from '../components/QuestionModal';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { loadSampleData } from '../data/sampleData';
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
  getDescendantIds,
  type QuestionTreeNode,
} from '../utils/questionTree';

export function QuestionBankPage() {
  const { refreshCounts } = useSettings();
  const { showToast } = useToast();

  const [topics, setTopics] = useState<Topic[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'All' | QuestionLevel>('All');

  // Expanded expected-answer notes per question
  const [expandedNotes, setExpandedNotes] = useState<Set<string>>(() => new Set());

  // Topic create/edit inline state
  const [topicFormOpen, setTopicFormOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<Topic | null>(null);
  const [topicName, setTopicName] = useState('');
  const [topicDesc, setTopicDesc] = useState('');
  const [confirmDeleteTopicId, setConfirmDeleteTopicId] = useState<string | null>(null);

  // Question modal state
  const [qModalOpen, setQModalOpen] = useState(false);
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [defaultParentId, setDefaultParentId] = useState<string | null>(null);
  const [confirmDeleteQuestionId, setConfirmDeleteQuestionId] = useState<string | null>(null);

  // Bulk JSON modal
  const [bulkOpen, setBulkOpen] = useState(false);
  const [loadingSample, setLoadingSample] = useState(false);

  const loadData = useCallback(async () => {
    const [loadedTopics, loadedQuestions] = await Promise.all([
      db.topics.orderBy('order').toArray(),
      db.questions.toArray(),
    ]);
    setTopics(loadedTopics);
    setQuestions(loadedQuestions);
    setSelectedTopicId((prev) => {
      if (prev && loadedTopics.some((t) => t.id === prev)) return prev;
      return loadedTopics[0]?.id ?? null;
    });
    await refreshCounts();
    setLoading(false);
  }, [refreshCounts]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const questionCountByTopic = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of questions) {
      map.set(q.topicId, (map.get(q.topicId) ?? 0) + 1);
    }
    return map;
  }, [questions]);

  const activeTopic = useMemo(
    () => topics.find((t) => t.id === selectedTopicId) ?? null,
    [topics, selectedTopicId],
  );

  const filteredTree = useMemo(() => {
    const topicQuestions = selectedTopicId
      ? questions.filter((q) => q.topicId === selectedTopicId)
      : [];
    const tree = buildQuestionTree(topicQuestions);
    const query = searchQuery.trim().toLowerCase();

    if (!query && levelFilter === 'All') return tree;

    function filterNodes(nodes: readonly QuestionTreeNode[]): QuestionTreeNode[] {
      const result: QuestionTreeNode[] = [];
      for (const node of nodes) {
        const filteredChildren = filterNodes(node.children);
        const matchesLevel =
          levelFilter === 'All' || node.question.level === levelFilter;
        const matchesQuery =
          !query ||
          node.question.text.toLowerCase().includes(query) ||
          node.question.notes.toLowerCase().includes(query) ||
          node.question.key.toLowerCase().includes(query);

        if ((matchesLevel && matchesQuery) || filteredChildren.length > 0) {
          result.push({ ...node, children: filteredChildren });
        }
      }
      return result;
    }

    return filterNodes(tree);
  }, [questions, selectedTopicId, searchQuery, levelFilter]);

  function openNewTopicForm() {
    setEditingTopic(null);
    setTopicName('');
    setTopicDesc('');
    setTopicFormOpen(true);
  }

  function openEditTopicForm(topic: Topic) {
    setEditingTopic(topic);
    setTopicName(topic.name);
    setTopicDesc(topic.description);
    setTopicFormOpen(true);
  }

  async function handleSaveTopic(e: React.FormEvent) {
    e.preventDefault();
    const trimmedName = topicName.trim();
    if (!trimmedName) return;

    if (editingTopic) {
      await db.topics.put({
        ...editingTopic,
        name: trimmedName,
        description: topicDesc.trim(),
      });
      showToast('Topic updated.');
    } else {
      const existingKeys = new Set(topics.map((t) => t.key));
      const key = ensureUniqueKey(slugifyKey(trimmedName, 'topic'), existingKeys);
      const nextOrder = topics.reduce((max, t) => Math.max(max, t.order), -1) + 1;
      const newTopic: Topic = {
        id: createId(),
        key,
        name: trimmedName,
        description: topicDesc.trim(),
        order: nextOrder,
      };
      await db.topics.add(newTopic);
      setSelectedTopicId(newTopic.id);
      showToast('Topic created.');
    }

    setTopicFormOpen(false);
    setEditingTopic(null);
    await loadData();
  }

  async function handleMoveTopic(topic: Topic, direction: -1 | 1) {
    const idx = topics.findIndex((t) => t.id === topic.id);
    const swapIdx = idx + direction;
    if (idx < 0 || swapIdx < 0 || swapIdx >= topics.length) return;

    const other = topics[swapIdx];
    await db.transaction('rw', db.topics, async () => {
      await db.topics.update(topic.id, { order: other.order });
      await db.topics.update(other.id, { order: topic.order });
    });
    await loadData();
  }

  async function handleDeleteTopic(topicId: string) {
    const topicQuestions = questions.filter((q) => q.topicId === topicId);
    await db.transaction('rw', [db.topics, db.questions], async () => {
      if (topicQuestions.length > 0) {
        await db.questions.bulkDelete(topicQuestions.map((q) => q.id));
      }
      await db.topics.delete(topicId);
    });
    setConfirmDeleteTopicId(null);
    showToast(
      `Deleted topic and ${topicQuestions.length} question(s). Past reports remain preserved.`,
      'info',
    );
    await loadData();
  }

  async function handleDeleteQuestion(question: Question) {
    const descendants = getDescendantIds(questions, question.id);
    const idsToDelete = [question.id, ...descendants];
    await db.questions.bulkDelete(idsToDelete);
    setConfirmDeleteQuestionId(null);
    showToast(
      descendants.size > 0
        ? `Deleted question and ${descendants.size} sub-question(s).`
        : 'Question deleted.',
      'info',
    );
    await loadData();
  }

  function openNewQuestion(parentId: string | null = null) {
    setEditingQuestion(null);
    setDefaultParentId(parentId);
    setQModalOpen(true);
  }

  function openEditQuestion(question: Question) {
    setEditingQuestion(question);
    setDefaultParentId(question.parentId);
    setQModalOpen(true);
  }

  function toggleNote(questionId: string) {
    setExpandedNotes((prev) => {
      const next = new Set(prev);
      if (next.has(questionId)) next.delete(questionId);
      else next.add(questionId);
      return next;
    });
  }

  async function handleLoadSample() {
    setLoadingSample(true);
    try {
      const res = await loadSampleData();
      await loadData();
      showToast(
        `Loaded ${res.topicsCreated} sample topic(s) and ${res.added} question(s).`,
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Failed to load sample data.',
        'error',
      );
    } finally {
      setLoadingSample(false);
    }
  }

  function renderTreeNodes(nodes: readonly QuestionTreeNode[]) {
    return nodes.map((node) => {
      const { question, depth, children } = node;
      const isNoteOpen = expandedNotes.has(question.id);
      const isConfirmingDelete = confirmDeleteQuestionId === question.id;
      const descendantCount = getDescendantIds(questions, question.id).size;

      return (
        <div key={question.id} className={depth > 0 ? 'mt-2' : 'mt-3 first:mt-0'}>
          <div
            style={{ marginLeft: `${Math.min(depth, 5) * 24}px` }}
            className="rounded-lg border border-slate-200 bg-white p-3.5 transition-colors hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {depth > 0 && (
                    <span
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400"
                      title="Conditional sub-question (unlocks when parent score ≥ 3)"
                    >
                      <CornerDownRight className="h-3.5 w-3.5" />
                      Sub (≥3)
                    </span>
                  )}
                  <LevelBadge level={question.level} />
                  {question.archived && (
                    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      Archived
                    </span>
                  )}
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    {question.key}
                  </span>
                  {descendantCount > 0 && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {descendantCount} follow-up{descendantCount === 1 ? '' : 's'}
                    </span>
                  )}
                </div>

                <p className="mt-2 text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                  {question.text}
                </p>

                {question.notes && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={() => toggleNote(question.id)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
                    >
                      {isNoteOpen ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <StickyNote className="h-3 w-3" />
                      Expected answer notes
                    </button>
                    {isNoteOpen && (
                      <div className="mt-1.5 whitespace-pre-wrap rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300">
                        {question.notes}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => openNewQuestion(question.id)}
                  title="Add conditional sub-question (unlocked when score ≥ 3)"
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-xs font-medium text-slate-600 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:text-slate-300 dark:hover:border-indigo-800 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
                >
                  <Plus className="h-3 w-3" />
                  Sub
                </button>
                <button
                  type="button"
                  onClick={() => openEditQuestion(question)}
                  title="Edit question"
                  aria-label="Edit question"
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeleteQuestionId(
                      isConfirmingDelete ? null : question.id,
                    )
                  }
                  title="Delete question"
                  aria-label="Delete question"
                  className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {isConfirmingDelete && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                <span>
                  Delete this question
                  {descendantCount > 0
                    ? ` and ${descendantCount} sub-question(s)`
                    : ''}
                  ? Past interview reports keep their snapshots.
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void handleDeleteQuestion(question)}
                    className="rounded bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-700"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteQuestionId(null)}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>

          {children.length > 0 && renderTreeNodes(children)}
        </div>
      );
    });
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Loading question bank…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Question Bank</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Organize topics, difficulty levels, expected-answer notes, and conditional
            sub-questions (unlocked at score ≥ 3).
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setBulkOpen(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <FileJson className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Bulk JSON
          </button>
          <button
            type="button"
            disabled={!activeTopic}
            onClick={() => openNewQuestion(null)}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            <Plus className="h-4 w-4" />
            Add Question
          </button>
        </div>
      </div>

      {topics.length === 0 && !topicFormOpen ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <FolderPlus className="mx-auto h-9 w-9 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold">No topics yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
            Create your first topic, bulk import questions from JSON, or load our generic
            starter set to try things out right away.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={openNewTopicForm}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Plus className="h-4 w-4" />
              Create Topic
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FileJson className="h-4 w-4" />
              Import JSON
            </button>
            <button
              type="button"
              disabled={loadingSample}
              onClick={() => void handleLoadSample()}
              className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
            >
              <Sparkles className="h-4 w-4" />
              {loadingSample ? 'Loading…' : 'Load Sample Data'}
            </button>
          </div>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
          {/* Topics sidebar */}
          <aside className="space-y-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="mb-2 flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Topics ({topics.length})
                </h2>
                <button
                  type="button"
                  onClick={openNewTopicForm}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/60"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New
                </button>
              </div>

              {topicFormOpen && (
                <form
                  onSubmit={(e) => void handleSaveTopic(e)}
                  className="mb-3 space-y-2 rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5 dark:border-indigo-900 dark:bg-indigo-950/30"
                >
                  <input
                    type="text"
                    value={topicName}
                    onChange={(e) => setTopicName(e.target.value)}
                    placeholder="Topic name *"
                    required
                    autoFocus
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <input
                    type="text"
                    value={topicDesc}
                    onChange={(e) => setTopicDesc(e.target.value)}
                    placeholder="Short description (optional)"
                    className="w-full rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTopicFormOpen(false)}
                      className="rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500"
                    >
                      {editingTopic ? 'Save' : 'Create'}
                    </button>
                  </div>
                </form>
              )}

              <div className="space-y-1">
                {topics.map((topic, index) => {
                  const active = topic.id === selectedTopicId;
                  const count = questionCountByTopic.get(topic.id) ?? 0;
                  const confirming = confirmDeleteTopicId === topic.id;

                  return (
                    <div
                      key={topic.id}
                      className={[
                        'rounded-lg border transition-colors',
                        active
                          ? 'border-indigo-200 bg-indigo-50/80 dark:border-indigo-800/80 dark:bg-indigo-950/50'
                          : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/70',
                      ].join(' ')}
                    >
                      <div className="flex items-center gap-1 px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => setSelectedTopicId(topic.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`truncate text-sm font-medium ${
                                active
                                  ? 'text-indigo-700 dark:text-indigo-300'
                                  : 'text-slate-800 dark:text-slate-200'
                              }`}
                            >
                              {topic.name}
                            </span>
                            <span className="shrink-0 rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {count}
                            </span>
                          </div>
                        </button>
                      </div>

                      {active && (
                        <div className="flex items-center justify-between border-t border-indigo-200/70 px-2.5 py-1.5 dark:border-indigo-900/70">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => void handleMoveTopic(topic, -1)}
                              title="Move up"
                              aria-label="Move topic up"
                              className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={index === topics.length - 1}
                              onClick={() => void handleMoveTopic(topic, 1)}
                              title="Move down"
                              aria-label="Move topic down"
                              className="rounded p-1 text-slate-500 hover:bg-white disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                          </div>
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => openEditTopicForm(topic)}
                              title="Edit topic"
                              aria-label="Edit topic"
                              className="rounded p-1 text-slate-500 hover:bg-white hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setConfirmDeleteTopicId(confirming ? null : topic.id)
                              }
                              title="Delete topic"
                              aria-label="Delete topic"
                              className="rounded p-1 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      )}

                      {confirming && (
                        <div className="space-y-2 border-t border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                          <p>
                            Delete <strong>{topic.name}</strong> and its {count}{' '}
                            question(s)?
                          </p>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleDeleteTopic(topic.id)}
                              className="rounded bg-rose-600 px-2 py-1 font-medium text-white hover:bg-rose-700"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTopicId(null)}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </aside>

          {/* Main question tree */}
          <section className="space-y-4">
            {activeTopic && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-lg font-semibold">{activeTopic.name}</h2>
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                        {activeTopic.key}
                      </span>
                    </div>
                    {activeTopic.description && (
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {activeTopic.description}
                      </p>
                    )}
                  </div>

                  {/* Search & level filter */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search text, notes, key…"
                        className="w-48 rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-indigo-500 focus:bg-white sm:w-56 dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-950"
                      />
                    </div>
                    <select
                      value={levelFilter}
                      onChange={(e) =>
                        setLevelFilter(e.target.value as 'All' | QuestionLevel)
                      }
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
                    >
                      <option value="All">All levels</option>
                      {QUESTION_LEVELS.map((lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            )}

            {filteredTree.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                {searchQuery || levelFilter !== 'All'
                  ? 'No questions match your current filter.'
                  : 'No questions in this topic yet. Click "Add Question" or use "Bulk JSON" to add some.'}
              </div>
            ) : (
              <div>{renderTreeNodes(filteredTree)}</div>
            )}
          </section>
        </div>
      )}

      <QuestionModal
        open={qModalOpen}
        topics={topics}
        allQuestions={questions}
        editingQuestion={editingQuestion}
        defaultTopicId={selectedTopicId ?? topics[0]?.id ?? ''}
        defaultParentId={defaultParentId}
        onClose={() => setQModalOpen(false)}
        onSaved={async (message) => {
          showToast(message);
          await loadData();
        }}
      />

      <BulkJsonModal
        open={bulkOpen}
        topics={topics}
        questions={questions}
        activeTopicId={selectedTopicId}
        onClose={() => setBulkOpen(false)}
        onImported={loadData}
      />
    </div>
  );
}
