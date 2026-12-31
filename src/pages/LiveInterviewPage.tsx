import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock,
  CornerDownRight,
  Keyboard,
  MessageSquarePlus,
  Pause,
  Pencil,
  Play,
  RotateCcw,
  StickyNote,
  UserCheck,
  X,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { LevelBadge } from '../components/Badges';
import { InterviewFormModal } from '../components/InterviewFormModal';
import { SuggestionsPanel } from '../components/SuggestionsPanel';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { createId, db } from '../db/database';
import {
  INTERVIEW_VERDICTS,
  QUESTION_LEVELS,
  SCORES,
  SUB_QUESTION_UNLOCK_SCORE,
  type Interview,
  type InterviewResponse,
  type InterviewVerdict,
  type Question,
  type QuestionLevel,
  type Score,
  type Topic,
} from '../types';
import { formatDuration } from '../utils/format';
import {
  evaluateInterviewResponses,
  flattenQuestionTree,
  getDescendantIds,
  getVisibleTopicNodes,
  withoutArchived,
  type QuestionTreeNode,
} from '../utils/questionTree';
import { suggestNextQuestions } from '../utils/suggestions';

export function LiveInterviewPage() {
  const { id } = useParams<{ id: string }>();
  const { settings, refreshCounts } = useSettings();
  const { showToast } = useToast();

  const [interview, setInterview] = useState<Interview | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [responses, setResponses] = useState<InterviewResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [selectedTopicId, setSelectedTopicId] = useState<string>('');
  const [levelFilter, setLevelFilter] = useState<'All' | QuestionLevel>('All');
  const [show, setShow] = useState<'All' | 'Answered' | 'Unanswered'>('All');

  const [notesPanelOpen, setNotesPanelOpen] = useState(false);
  const [rubricOpen, setRubricOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);

  const [expandedExpectedNotes, setExpandedExpectedNotes] = useState<Set<string>>(
    () => new Set(),
  );
  const [expandedResponseNotes, setExpandedResponseNotes] = useState<Set<string>>(
    () => new Set(),
  );
  const [focusedQuestionId, setFocusedQuestionId] = useState<string | null>(null);

  // Interviewee notes drafts (debounced save)
  const [candidateNotesDraft, setCandidateNotesDraft] = useState('');
  const [candidateQuestionsDraft, setCandidateQuestionsDraft] = useState('');
  const [notesSavedAt, setNotesSavedAt] = useState<'idle' | 'saving' | 'saved'>('idle');
  const notesTimerRef = useRef<number | null>(null);

  // Per-question response note drafts (debounced save)
  const responseNoteTimersRef = useRef<Map<string, number>>(new Map());
  const responsesRef = useRef<InterviewResponse[]>([]);
  responsesRef.current = responses;

  // Timer state
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const elapsedRef = useRef(0);
  elapsedRef.current = elapsedSeconds;
  const interviewIdRef = useRef<string | undefined>(id);
  interviewIdRef.current = id;

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const loadData = useCallback(async () => {
    if (!id) return;
    const [loadedInterview, loadedTopics, loadedQuestions, loadedResponses] =
      await Promise.all([
        db.interviews.get(id),
        db.topics.orderBy('order').toArray(),
        db.questions.toArray(),
        db.responses.where('interviewId').equals(id).toArray(),
      ]);

    if (!loadedInterview) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    setInterview(loadedInterview);
    setCandidateNotesDraft(loadedInterview.candidateNotes);
    setCandidateQuestionsDraft(loadedInterview.candidateQuestions);
    setElapsedSeconds(loadedInterview.elapsedSeconds ?? 0);
    setTopics(loadedTopics);
    setQuestions(loadedQuestions);
    setResponses(loadedResponses);
    setSelectedTopicId((prev) => {
      if (prev && loadedTopics.some((t) => t.id === prev)) return prev;
      return loadedTopics[0]?.id ?? '';
    });
    setExpandedResponseNotes((prev) => {
      const next = new Set(prev);
      for (const r of loadedResponses) {
        if (r.note.trim()) next.add(r.questionId);
      }
      return next;
    });
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Timer tick & periodic persistence
  useEffect(() => {
    if (!timerRunning || !id) return;
    const tickId = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    const saveId = window.setInterval(() => {
      void db.interviews.update(id, {
        elapsedSeconds: elapsedRef.current,
        updatedAt: new Date().toISOString(),
      });
    }, 10_000);
    return () => {
      window.clearInterval(tickId);
      window.clearInterval(saveId);
    };
  }, [timerRunning, id]);

  // Flush elapsedSeconds on unmount
  useEffect(() => {
    return () => {
      if (interviewIdRef.current) {
        void db.interviews.update(interviewIdRef.current, {
          elapsedSeconds: elapsedRef.current,
        });
      }
    };
  }, []);

  const persistElapsed = useCallback(
    async (seconds: number) => {
      if (!id) return;
      await db.interviews.update(id, {
        elapsedSeconds: seconds,
        updatedAt: new Date().toISOString(),
      });
      setInterview((prev) => (prev ? { ...prev, elapsedSeconds: seconds } : prev));
    },
    [id],
  );

  function toggleTimer() {
    if (timerRunning) {
      setTimerRunning(false);
      void persistElapsed(elapsedRef.current);
    } else {
      setTimerRunning(true);
    }
  }

  function resetTimer() {
    setTimerRunning(false);
    setElapsedSeconds(0);
    void persistElapsed(0);
  }

  const evaluated = useMemo(
    () =>
      evaluateInterviewResponses(questions, responses, SUB_QUESTION_UNLOCK_SCORE),
    [questions, responses],
  );

  const askableQuestions = useMemo(
    () => withoutArchived(questions, evaluated.responseByQuestionId),
    [questions, evaluated.responseByQuestionId],
  );

  const topicById = useMemo(() => {
    const map = new Map<string, Topic>();
    for (const t of topics) map.set(t.id, t);
    return map;
  }, [topics]);

  const activeCorrectCount = useMemo(
    () =>
      evaluated.activeResponses.filter(
        (r) => r.score >= settings.correctThreshold,
      ).length,
    [evaluated.activeResponses, settings.correctThreshold],
  );

  const topicStats = useMemo(() => {
    const map = new Map<string, { asked: number; correct: number }>();
    const qById = new Map(questions.map((q) => [q.id, q]));
    for (const r of evaluated.activeResponses) {
      const topicId = qById.get(r.questionId)?.topicId ?? r.topicIdSnapshot;
      const cur = map.get(topicId) ?? { asked: 0, correct: 0 };
      cur.asked += 1;
      if (r.score >= settings.correctThreshold) cur.correct += 1;
      map.set(topicId, cur);
    }
    return map;
  }, [evaluated.activeResponses, questions, settings.correctThreshold]);

  const visibleTopicTree = useMemo(() => {
    if (!selectedTopicId) return [];
    const topicQuestions = askableQuestions.filter((q) => q.topicId === selectedTopicId);
    const unlockedTree = getVisibleTopicNodes(
      topicQuestions,
      evaluated.responseByQuestionId,
      SUB_QUESTION_UNLOCK_SCORE,
    );

    if (levelFilter === 'All' && show === 'All') return unlockedTree;

    function applyFilters(nodes: readonly QuestionTreeNode[]): QuestionTreeNode[] {
      const result: QuestionTreeNode[] = [];
      for (const node of nodes) {
        const filteredChildren = applyFilters(node.children);
        const matchesLevel =
          levelFilter === 'All' || node.question.level === levelFilter;
        const isAsked = evaluated.responseByQuestionId.has(node.question.id);
        const matchesAsked = show === 'All' || isAsked === (show === 'Answered');

        if ((matchesLevel && matchesAsked) || filteredChildren.length > 0) {
          result.push({ ...node, children: filteredChildren });
        }
      }
      return result;
    }

    return applyFilters(unlockedTree);
  }, [
    askableQuestions,
    selectedTopicId,
    evaluated.responseByQuestionId,
    levelFilter,
    show,
  ]);

  const flatVisibleQuestions = useMemo(
    () => flattenQuestionTree(visibleTopicTree),
    [visibleTopicTree],
  );

  // Topics in this interview's template; all topics if there is none or they were deleted
  const [showAllTopics, setShowAllTopics] = useState(false);
  const templateTopics = topics.filter((t) =>
    interview?.template?.topics.some((x) => x.topicId === t.id),
  );
  const shownTopics = showAllTopics || templateTopics.length === 0 ? topics : templateTopics;
  const shownTopicIds = shownTopics.map((t) => t.id).join();
  const startLevel =
    interview?.template?.topics.find((x) => x.topicId === selectedTopicId)?.level ?? null;

  useEffect(() => {
    const ids = shownTopicIds.split(',');
    setSelectedTopicId((prev) => (ids.includes(prev) ? prev : ids[0]));
  }, [shownTopicIds]);

  const suggestionResult = useMemo(
    () =>
      suggestNextQuestions(
        askableQuestions.filter((q) => q.topicId === selectedTopicId),
        evaluated.responseByQuestionId,
        3,
        startLevel,
      ),
    [askableQuestions, selectedTopicId, evaluated.responseByQuestionId, startLevel],
  );

  const nextUntestedTopic = shownTopics.find(
    (t) =>
      t.id !== selectedTopicId &&
      !topicStats.has(t.id) &&
      askableQuestions.some((q) => q.topicId === t.id),
  );

  // Reveal a suggested question, changing only the filters that would hide it
  function handlePickSuggestion(questionId: string) {
    const level = questions.find((q) => q.id === questionId)?.level;
    setLevelFilter((prev) => (prev === 'All' || prev === level ? prev : 'All'));
    // Suggestions are always unanswered, so only "Answered" hides them
    setShow((prev) => (prev === 'Answered' ? 'Unanswered' : prev));
    setFocusedQuestionId(questionId);
    window.requestAnimationFrame(() => {
      cardRefs.current
        .get(questionId)
        ?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }

  // Keep focused question inside current visible list
  useEffect(() => {
    if (flatVisibleQuestions.length === 0) {
      setFocusedQuestionId(null);
      return;
    }
    setFocusedQuestionId((prev) => {
      if (prev && flatVisibleQuestions.some((n) => n.question.id === prev)) {
        return prev;
      }
      return flatVisibleQuestions[0].question.id;
    });
  }, [flatVisibleQuestions]);

  // Schedule save for interviewee notes
  const scheduleIntervieweeNotesSave = useCallback(
    (nextGeneral: string, nextQuestions: string) => {
      if (!id) return;
      setNotesSavedAt('saving');
      if (notesTimerRef.current) {
        window.clearTimeout(notesTimerRef.current);
      }
      notesTimerRef.current = window.setTimeout(async () => {
        const now = new Date().toISOString();
        await db.interviews.update(id, {
          candidateNotes: nextGeneral,
          candidateQuestions: nextQuestions,
          updatedAt: now,
        });
        setInterview((prev) =>
          prev
            ? {
                ...prev,
                candidateNotes: nextGeneral,
                candidateQuestions: nextQuestions,
                updatedAt: now,
              }
            : prev,
        );
        setNotesSavedAt('saved');
      }, 450);
    },
    [id],
  );

  const handleScore = useCallback(
    async (question: Question, score: Score) => {
      if (!id) return;
      const now = new Date().toISOString();
      const existing = evaluated.responseByQuestionId.get(question.id);

      if (existing) {
        const updated: InterviewResponse = {
          ...existing,
          score,
          updatedAt: now,
        };
        await db.responses.put(updated);
        setResponses((prev) =>
          prev.map((r) => (r.id === updated.id ? updated : r)),
        );
      } else {
        const topicName = topicById.get(question.topicId)?.name ?? 'General';
        const created: InterviewResponse = {
          id: createId(),
          interviewId: id,
          questionId: question.id,
          score,
          note: '',
          answeredAt: now,
          updatedAt: now,
          questionTextSnapshot: question.text,
          questionNotesSnapshot: question.notes,
          topicIdSnapshot: question.topicId,
          topicNameSnapshot: topicName,
          levelSnapshot: question.level,
          parentIdSnapshot: question.parentId,
        };
        await db.responses.add(created);
        setResponses((prev) => [...prev, created]);
      }

      await db.interviews.update(id, { updatedAt: now });
      await refreshCounts();
    },
    [id, evaluated.responseByQuestionId, topicById, refreshCounts],
  );

  const handleClearScore = useCallback(
    async (questionId: string) => {
      if (!id) return;
      const existing = evaluated.responseByQuestionId.get(questionId);
      if (!existing) return;

      await db.responses.delete(existing.id);
      setResponses((prev) => prev.filter((r) => r.id !== existing.id));
      await db.interviews.update(id, { updatedAt: new Date().toISOString() });
      await refreshCounts();
    },
    [id, evaluated.responseByQuestionId, refreshCounts],
  );

  const handleResponseNoteChange = useCallback(
    (questionId: string, nextNote: string) => {
      setResponses((prev) =>
        prev.map((r) =>
          r.questionId === questionId ? { ...r, note: nextNote } : r,
        ),
      );
      const timers = responseNoteTimersRef.current;
      const prevTimer = timers.get(questionId);
      if (prevTimer) window.clearTimeout(prevTimer);
      const t = window.setTimeout(async () => {
        const existing = responsesRef.current.find((r) => r.questionId === questionId);
        if (!existing) return;
        await db.responses.update(existing.id, {
          note: nextNote,
          updatedAt: new Date().toISOString(),
        });
      }, 450);
      timers.set(questionId, t);
    },
    [],
  );

  // Keyboard shortcuts: J/K or arrows to move, 1-5 to score, 0/Backspace to clear
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (editModalOpen || flatVisibleQuestions.length === 0) return;

      const idx = flatVisibleQuestions.findIndex(
        (n) => n.question.id === focusedQuestionId,
      );

      if (e.key === 'j' || e.key === 'J' || e.key === 'ArrowDown') {
        e.preventDefault();
        const nextIdx = idx < 0 ? 0 : Math.min(flatVisibleQuestions.length - 1, idx + 1);
        const nextId = flatVisibleQuestions[nextIdx].question.id;
        setFocusedQuestionId(nextId);
        cardRefs.current.get(nextId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }

      if (e.key === 'k' || e.key === 'K' || e.key === 'ArrowUp') {
        e.preventDefault();
        const prevIdx = idx <= 0 ? 0 : idx - 1;
        const prevId = flatVisibleQuestions[prevIdx].question.id;
        setFocusedQuestionId(prevId);
        cardRefs.current.get(prevId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        return;
      }

      if (focusedQuestionId && ['1', '2', '3', '4', '5'].includes(e.key)) {
        const node = flatVisibleQuestions[idx];
        if (node) {
          e.preventDefault();
          void handleScore(node.question, Number(e.key) as Score);
        }
        return;
      }

      if (focusedQuestionId && (e.key === '0' || e.key === 'Backspace')) {
        e.preventDefault();
        void handleClearScore(focusedQuestionId);
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    editModalOpen,
    flatVisibleQuestions,
    focusedQuestionId,
    handleScore,
    handleClearScore,
  ]);

  async function handleStatusToggle() {
    if (!interview) return;
    const nextStatus =
      interview.status === 'completed' ? 'in_progress' : 'completed';
    const now = new Date().toISOString();
    await db.interviews.update(interview.id, { status: nextStatus, updatedAt: now });
    setInterview({ ...interview, status: nextStatus, updatedAt: now });
    showToast(
      nextStatus === 'completed'
        ? 'Interview marked completed.'
        : 'Interview reopened.',
      'info',
    );
  }

  async function handleVerdictChange(verdict: InterviewVerdict) {
    if (!interview) return;
    const now = new Date().toISOString();
    await db.interviews.update(interview.id, { verdict, updatedAt: now });
    setInterview({ ...interview, verdict, updatedAt: now });
  }

  function renderScoreButtonStyle(score: Score, selected: boolean): string {
    if (!selected) {
      return 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-700 dark:hover:bg-indigo-950/60';
    }
    if (score >= settings.correctThreshold) {
      return 'border-emerald-600 bg-emerald-600 text-white shadow-sm dark:border-emerald-500 dark:bg-emerald-500';
    }
    if (score === 2) {
      return 'border-amber-500 bg-amber-500 text-white shadow-sm';
    }
    return 'border-rose-600 bg-rose-600 text-white shadow-sm';
  }

  function renderQuestionNodes(nodes: readonly QuestionTreeNode[]) {
    return nodes.map((node) => {
      const { question, depth, children } = node;
      const response = evaluated.responseByQuestionId.get(question.id);
      const isFocused = focusedQuestionId === question.id;
      const isExpectedOpen = expandedExpectedNotes.has(question.id);
      const isRespNoteOpen = expandedResponseNotes.has(question.id);
      const hiddenDescendants =
        evaluated.hiddenDescendantsByParentId.get(question.id) ?? 0;
      const totalSubCount = getDescendantIds(askableQuestions, question.id).size;
      const unlocked =
        response !== undefined && response.score >= SUB_QUESTION_UNLOCK_SCORE;

      return (
        <div key={question.id} className={depth > 0 ? 'mt-2.5' : 'mt-3 first:mt-0'}>
          <div
            ref={(el) => {
              if (el) cardRefs.current.set(question.id, el);
              else cardRefs.current.delete(question.id);
            }}
            onClick={() => setFocusedQuestionId(question.id)}
            style={{ marginLeft: `${Math.min(depth, 5) * 24}px` }}
            className={[
              'rounded-xl border bg-white p-4 transition-all dark:bg-slate-900',
              isFocused
                ? 'border-indigo-500 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:ring-indigo-400/20'
                : 'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700',
            ].join(' ')}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {depth > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      <CornerDownRight className="h-3.5 w-3.5" />
                      Follow-up
                    </span>
                  )}
                  <LevelBadge level={question.level} />
                  {totalSubCount > 0 && !unlocked && (
                    <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                      {totalSubCount} follow-up{totalSubCount === 1 ? '' : 's'} unlock at ≥ {SUB_QUESTION_UNLOCK_SCORE}
                    </span>
                  )}
                </div>

                <p className="mt-2 text-sm font-medium leading-relaxed text-slate-900 dark:text-slate-100">
                  {question.text}
                </p>

                {/* Collapsible expected answer notes */}
                {question.notes && (
                  <div className="mt-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedExpectedNotes((prev) => {
                          const next = new Set(prev);
                          if (next.has(question.id)) next.delete(question.id);
                          else next.add(question.id);
                          return next;
                        });
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
                    >
                      {isExpectedOpen ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      <StickyNote className="h-3 w-3" />
                      Expected answer notes
                    </button>
                    {isExpectedOpen && (
                      <div className="mt-1.5 whitespace-pre-wrap rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300">
                        {question.notes}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 1–5 scoring controls */}
              <div
                className="flex shrink-0 flex-col items-end gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-1">
                  {SCORES.map((s) => (
                    <button
                      key={s}
                      type="button"
                      title={`${s}: ${settings.rubric[s]}`}
                      aria-label={`Score ${s} out of 5`}
                      aria-pressed={response?.score === s}
                      onClick={() => void handleScore(question, s)}
                      className={`h-9 w-9 rounded-lg border text-sm font-semibold tabular-nums transition-colors ${renderScoreButtonStyle(
                        s,
                        response?.score === s,
                      )}`}
                    >
                      {s}
                    </button>
                  ))}
                  {response && (
                    <button
                      type="button"
                      onClick={() => void handleClearScore(question.id)}
                      title="Clear score (mark as not asked)"
                      aria-label="Clear score"
                      className="ml-0.5 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {response && (
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedResponseNotes((prev) => {
                        const next = new Set(prev);
                        if (next.has(question.id)) next.delete(question.id);
                        else next.add(question.id);
                        return next;
                      })
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
                  >
                    <MessageSquarePlus className="h-3 w-3" />
                    {response.note.trim()
                      ? isRespNoteOpen
                        ? 'Hide note'
                        : 'Edit candidate note'
                      : isRespNoteOpen
                        ? 'Hide note'
                        : '+ Candidate note'}
                  </button>
                )}
              </div>
            </div>

            {/* Warning when parent lowered < 3 hides saved descendant responses */}
            {hiddenDescendants > 0 && (
              <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  {hiddenDescendants} saved sub-question response
                  {hiddenDescendants === 1 ? ' is' : 's are'} hidden and excluded
                  from the report while this score is below{' '}
                  {SUB_QUESTION_UNLOCK_SCORE}. Data is preserved — score ≥{' '}
                  {SUB_QUESTION_UNLOCK_SCORE} to restore.
                </span>
              </div>
            )}

            {/* Optional candidate note per asked question */}
            {response && isRespNoteOpen && (
              <div className="mt-3" onClick={(e) => e.stopPropagation()}>
                <textarea
                  rows={2}
                  value={response.note}
                  onChange={(e) =>
                    handleResponseNoteChange(question.id, e.target.value)
                  }
                  placeholder="Optional note on what the candidate actually said…"
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-950"
                />
              </div>
            )}
          </div>

          {children.length > 0 && renderQuestionNodes(children)}
        </div>
      );
    });
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Loading interview…
      </div>
    );
  }

  if (notFound || !interview) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-lg font-semibold">Interview not found</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          This interview may have been deleted.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Interviews
        </Link>
      </div>
    );
  }

  const targetSec =
    interview.targetDurationMinutes !== null
      ? interview.targetDurationMinutes * 60
      : null;
  const timerOver = targetSec !== null && elapsedSeconds > targetSec;
  const timerWarn =
    targetSec !== null && !timerOver && elapsedSeconds >= targetSec * 0.9;
  const activePct =
    evaluated.activeResponses.length > 0
      ? Math.round((activeCorrectCount / evaluated.activeResponses.length) * 100)
      : 0;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
      {/* Side column: stays on screen and scrolls separately from the questions */}
      <aside className="min-w-0 space-y-4 lg:sticky lg:top-18 lg:max-h-[calc(100dvh-5.5rem)] lg:overflow-y-auto lg:overscroll-contain lg:p-1">
      {/* Top workspace bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All interviews
            </Link>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight">
                {interview.candidateName}
              </h1>
              <button
                type="button"
                onClick={() => setEditModalOpen(true)}
                title="Edit interview details"
                aria-label="Edit interview details"
                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {[interview.role, interview.date, interview.interviewer]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Timer */}
            <div
              className={[
                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold tabular-nums',
                timerOver
                  ? 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                  : timerWarn
                    ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
              ].join(' ')}
            >
              <Clock className="h-3.5 w-3.5" />
              <span>{formatDuration(elapsedSeconds)}</span>
              {interview.targetDurationMinutes !== null && (
                <span className="font-normal opacity-70">
                  / {interview.targetDurationMinutes}m
                </span>
              )}
              <button
                type="button"
                onClick={toggleTimer}
                title={timerRunning ? 'Pause timer' : 'Start timer'}
                aria-label={timerRunning ? 'Pause timer' : 'Start timer'}
                className="ml-1 rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
              >
                {timerRunning ? (
                  <Pause className="h-3.5 w-3.5" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={resetTimer}
                title="Reset timer"
                aria-label="Reset timer"
                className="rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>

            {/* Verdict selector */}
            <select
              value={interview.verdict}
              onChange={(e) =>
                void handleVerdictChange(e.target.value as InterviewVerdict)
              }
              aria-label="Interview verdict"
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
            >
              {INTERVIEW_VERDICTS.map((v) => (
                <option key={v.value} value={v.value}>
                  Verdict: {v.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void handleStatusToggle()}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                interview.status === 'completed'
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {interview.status === 'completed' ? 'Completed' : 'Mark Completed'}
            </button>

            <Link
              to={`/interviews/${interview.id}/report`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Report
            </Link>
          </div>
        </div>

        {/* Live counters & utility buttons */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold tabular-nums">
              {evaluated.activeResponses.length} asked
            </span>
            <span className="text-slate-500 dark:text-slate-400">·</span>
            <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {activeCorrectCount} correct ({activePct}%)
            </span>
            <span className="text-slate-400">(≥ {settings.correctThreshold})</span>
            {evaluated.hiddenResponses.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                <AlertTriangle className="h-3 w-3" />
                {evaluated.hiddenResponses.length} hidden
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setNotesPanelOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                notesPanelOpen ||
                candidateNotesDraft.trim() ||
                candidateQuestionsDraft.trim()
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <UserCheck className="h-3.5 w-3.5" />
              Interviewee Notes
            </button>
            <button
              type="button"
              onClick={() => {
                setRubricOpen((prev) => !prev);
                setShortcutsOpen(false);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                rubricOpen
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" />
              Rubric
            </button>
            <button
              type="button"
              onClick={() => {
                setShortcutsOpen((prev) => !prev);
                setRubricOpen(false);
              }}
              className={`hidden items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors sm:inline-flex ${
                shortcutsOpen
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              <Keyboard className="h-3.5 w-3.5" />
              Shortcuts
            </button>
          </div>
        </div>

        {/* Rubric legend panel */}
        {rubricOpen && (
          <div className="mt-3 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:grid-cols-5 lg:grid-cols-1 dark:border-slate-800 dark:bg-slate-950/70">
            {SCORES.map((s) => (
              <div key={s} className="flex items-start gap-2">
                <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded bg-slate-200 font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                  {s}
                </span>
                <span className="leading-snug text-slate-600 dark:text-slate-300">
                  {settings.rubric[s]}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Keyboard shortcuts panel */}
        {shortcutsOpen && (
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/70 dark:text-slate-300">
            <span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                J
              </kbd>{' '}
              /{' '}
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                ↓
              </kbd>{' '}
              Next question
            </span>
            <span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                K
              </kbd>{' '}
              /{' '}
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                ↑
              </kbd>{' '}
              Previous question
            </span>
            <span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                1
              </kbd>
              –
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                5
              </kbd>{' '}
              Score focused question
            </span>
            <span>
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                0
              </kbd>{' '}
              /{' '}
              <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono text-[11px] dark:border-slate-700 dark:bg-slate-800">
                Backspace
              </kbd>{' '}
              Clear score
            </span>
          </div>
        )}

        {/* Collapsible Interviewee Notes */}
        {notesPanelOpen && (
          <div className="mt-3 grid gap-3 border-t border-slate-100 pt-3 sm:grid-cols-2 lg:grid-cols-1 dark:border-slate-800">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Attitude, Communication & General Notes
                </label>
                {notesSavedAt !== 'idle' && (
                  <span className="text-[11px] text-slate-400">
                    {notesSavedAt === 'saving' ? 'Saving…' : 'Saved'}
                  </span>
                )}
              </div>
              <textarea
                rows={4}
                value={candidateNotesDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setCandidateNotesDraft(val);
                  scheduleIntervieweeNotesSave(val, candidateQuestionsDraft);
                }}
                placeholder="Demeanor, communication clarity, how they handled feedback, strengths, concerns…"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-950"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Questions They Asked
              </label>
              <textarea
                rows={4}
                value={candidateQuestionsDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setCandidateQuestionsDraft(val);
                  scheduleIntervieweeNotesSave(candidateNotesDraft, val);
                }}
                placeholder="Questions about the team, architecture, growth, engineering culture…"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-950"
              />
            </div>
          </div>
        )}
      </div>

      {topics.length > 0 && (
      <SuggestionsPanel
        result={suggestionResult}
        nextTopic={nextUntestedTopic}
        onPick={handlePickSuggestion}
        onSwitchTopic={setSelectedTopicId}
      />
      )}
      </aside>

      <div className="min-w-0 space-y-4">
      {/* Empty question bank prompt */}
      {topics.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          Your question bank is empty.{' '}
          <Link
            to="/questions"
            className="font-medium text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Add questions or load sample data
          </Link>{' '}
          to begin scoring.
        </div>
      ) : (
        <>
          {/* Topic switcher & filters */}
          {templateTopics.length > 0 && (
            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={showAllTopics}
                onChange={(e) => setShowAllTopics(e.target.checked)}
              />
              Show topics outside the {interview?.template?.name} template
            </label>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {shownTopics.map((topic) => {
                const active = topic.id === selectedTopicId;
                const st = topicStats.get(topic.id) ?? { asked: 0, correct: 0 };
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => setSelectedTopicId(topic.id)}
                    className={[
                      'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors',
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm dark:border-indigo-500 dark:bg-indigo-500'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800',
                    ].join(' ')}
                  >
                    <span>{topic.name}</span>
                    {st.asked > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {st.correct}/{st.asked}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={levelFilter}
                onChange={(e) =>
                  setLevelFilter(e.target.value as 'All' | QuestionLevel)
                }
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900"
              >
                <option value="All">All levels</option>
                {QUESTION_LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>

              <div
                role="group"
                aria-label="Show questions"
                className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900"
              >
                <span className="px-2 text-slate-500 dark:text-slate-400">Show:</span>
                {(['All', 'Answered', 'Unanswered'] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={show === option}
                    onClick={() => setShow(option)}
                    className={`rounded-md px-2 py-1 ${
                      show === option
                        ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                    }`}
                  >
                    {option}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Question tree */}
          {visibleTopicTree.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
              {show !== 'All' || levelFilter !== 'All'
                ? 'No questions match your current filter in this topic.'
                : 'No questions in this topic yet.'}
            </div>
          ) : (
            <div>{renderQuestionNodes(visibleTopicTree)}</div>
          )}
        </>
      )}

      </div>

      <InterviewFormModal
        open={editModalOpen}
        editingInterview={interview}
        onClose={() => setEditModalOpen(false)}
        onSaved={(updated) => {
          setInterview(updated);
          showToast('Interview details updated.');
        }}
      />
    </div>
  );
}
