import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Calendar,
  ClipboardList,
  Clock,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { StatusBadge, VerdictBadge } from '../components/Badges';
import { InterviewFormModal } from '../components/InterviewFormModal';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { loadSampleData } from '../data/sampleData';
import { db } from '../db/database';
import {
  INTERVIEW_VERDICTS,
  type Interview,
  type InterviewResponse,
  type InterviewStatus,
  type InterviewVerdict,
  type Question,
  type Topic,
} from '../types';
import { formatDuration } from '../utils/format';
import { computeInterviewReport } from '../utils/report';

export function InterviewsPage() {
  const navigate = useNavigate();
  const { settings, refreshCounts } = useSettings();
  const { showToast } = useToast();

  const [interviews, setInterviews] = useState<Interview[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [responses, setResponses] = useState<InterviewResponse[]>([]);
  const [loading, setLoading] = useState(true);

  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InterviewStatus>('all');
  const [verdictFilter, setVerdictFilter] = useState<'all' | InterviewVerdict>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState<Interview | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [loadingSample, setLoadingSample] = useState(false);

  const loadData = useCallback(async () => {
    const [loadedInterviews, loadedTopics, loadedQuestions, loadedResponses] =
      await Promise.all([
        db.interviews.toArray(),
        db.topics.orderBy('order').toArray(),
        db.questions.toArray(),
        db.responses.toArray(),
      ]);
    loadedInterviews.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    setInterviews(loadedInterviews);
    setTopics(loadedTopics);
    setQuestions(loadedQuestions);
    setResponses(loadedResponses);
    await refreshCounts();
    setLoading(false);
  }, [refreshCounts]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const responsesByInterview = useMemo(() => {
    const map = new Map<string, InterviewResponse[]>();
    for (const r of responses) {
      const list = map.get(r.interviewId) ?? [];
      list.push(r);
      map.set(r.interviewId, list);
    }
    return map;
  }, [responses]);

  const filteredInterviews = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return interviews.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (verdictFilter !== 'all' && item.verdict !== verdictFilter) return false;
      if (!q) return true;
      return (
        item.candidateName.toLowerCase().includes(q) ||
        item.role.toLowerCase().includes(q) ||
        item.interviewer.toLowerCase().includes(q)
      );
    });
  }, [interviews, searchQuery, statusFilter, verdictFilter]);

  async function handleDelete(interview: Interview) {
    await db.transaction('rw', [db.interviews, db.responses], async () => {
      await db.responses.where('interviewId').equals(interview.id).delete();
      await db.interviews.delete(interview.id);
    });
    setCompareIds((prev) => prev.filter((x) => x !== interview.id));
    setConfirmDeleteId(null);
    showToast(`Deleted interview for ${interview.candidateName}.`, 'info');
    await loadData();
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

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Loading interviews…
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Interviews</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Track candidate interviews, score asked questions (1–5), and generate
            per-topic reports. Correct threshold is currently{' '}
            <strong className="text-slate-900 dark:text-slate-100">
              ≥ {settings.correctThreshold}
            </strong>
            .
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingInterview(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
        >
          <Plus className="h-4 w-4" />
          New Interview
        </button>
      </div>

      {interviews.length > 1 && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          {compareIds.length >= 2 ? (
            <Link
              to={`/compare?ids=${compareIds.join(',')}`}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700"
            >
              Compare {compareIds.length} candidates
            </Link>
          ) : (
            <span className="text-slate-500 dark:text-slate-400">
              Tick 2–4 interviews to compare them.
            </span>
          )}
          {compareIds.length > 0 && (
            <button type="button" onClick={() => setCompareIds([])} className="text-indigo-600 dark:text-indigo-400">
              Clear selection
            </button>
          )}
        </div>
      )}

      {/* Filters */}
      {interviews.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="relative min-w-52 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search candidate, role, or interviewer…"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-sm outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:focus:bg-slate-950"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | InterviewStatus)
            }
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">All statuses</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
          </select>

          <select
            value={verdictFilter}
            onChange={(e) =>
              setVerdictFilter(e.target.value as 'all' | InterviewVerdict)
            }
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950"
          >
            <option value="all">All verdicts</option>
            {INTERVIEW_VERDICTS.map((v) => (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Empty state */}
      {interviews.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <ClipboardList className="mx-auto h-9 w-9 text-slate-400" />
          <h2 className="mt-3 text-base font-semibold">No interviews yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600 dark:text-slate-400">
            {questions.length === 0
              ? 'Start by loading the sample question bank (or adding your own in Question Bank), then kick off your first interview.'
              : `Your question bank has ${questions.length} question(s) across ${topics.length} topic(s). Start your first interview whenever you're ready.`}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setEditingInterview(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Plus className="h-4 w-4" />
              New Interview
            </button>
            {questions.length === 0 && (
              <>
                <button
                  type="button"
                  disabled={loadingSample}
                  onClick={() => void handleLoadSample()}
                  className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2 text-sm font-medium text-indigo-700 hover:bg-indigo-100 disabled:opacity-60 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  <Sparkles className="h-4 w-4" />
                  {loadingSample ? 'Loading…' : 'Load Sample Questions'}
                </button>
                <Link
                  to="/questions"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  Go to Question Bank
                </Link>
              </>
            )}
          </div>
        </div>
      ) : filteredInterviews.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          No interviews match your search or filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filteredInterviews.map((interview) => {
            const list = responsesByInterview.get(interview.id) ?? [];
            const summary = computeInterviewReport(
              interview,
              topics,
              questions,
              list,
              settings.correctThreshold,
            );
            const confirming = confirmDeleteId === interview.id;

            return (
              <div
                key={interview.id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300 sm:p-5 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {interviews.length > 1 && (
                        <input
                          type="checkbox"
                          aria-label={`Compare ${interview.candidateName}`}
                          checked={compareIds.includes(interview.id)}
                          disabled={compareIds.length >= 4 && !compareIds.includes(interview.id)}
                          onChange={(e) =>
                            setCompareIds((prev) =>
                              e.target.checked
                                ? [...prev, interview.id]
                                : prev.filter((x) => x !== interview.id),
                            )
                          }
                        />
                      )}
                      <Link
                        to={`/interviews/${interview.id}`}
                        className="text-base font-semibold tracking-tight hover:text-indigo-600 dark:hover:text-indigo-400"
                      >
                        {interview.candidateName}
                      </Link>
                      <StatusBadge status={interview.status} />
                      <VerdictBadge verdict={interview.verdict} />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {interview.role && <span>{interview.role}</span>}
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5" />
                        {interview.date}
                      </span>
                      {interview.interviewer && (
                        <span>Interviewer: {interview.interviewer}</span>
                      )}
                      {interview.elapsedSeconds > 0 && (
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="h-3.5 w-3.5" />
                          {formatDuration(interview.elapsedSeconds)}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick stats */}
                  <div className="flex items-center gap-5">
                    <div className="text-right">
                      <div className="text-sm font-semibold tabular-nums">
                        {summary.askedCount > 0
                          ? `${summary.correctCount} / ${summary.askedCount} (${summary.correctPct}%)`
                          : 'Not started'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {summary.averageScore !== null
                          ? `Avg ${summary.averageScore.toFixed(1)} / 5`
                          : '0 asked'}
                        {summary.hiddenResponseCount > 0
                          ? ` · ${summary.hiddenResponseCount} hidden`
                          : ''}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <Link
                        to={`/interviews/${interview.id}`}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {interview.status === 'completed' ? 'Review' : 'Continue'}
                      </Link>
                      <Link
                        to={`/interviews/${interview.id}/report`}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        <BarChart3 className="h-3.5 w-3.5" />
                        Report
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingInterview(interview);
                          setModalOpen(true);
                        }}
                        title="Edit interview details"
                        aria-label="Edit interview details"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteId(confirming ? null : interview.id)
                        }
                        title="Delete interview"
                        aria-label="Delete interview"
                        className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {confirming && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
                    <span>
                      Permanently delete interview and {list.length} saved response(s)
                      for <strong>{interview.candidateName}</strong>?
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleDelete(interview)}
                        className="rounded bg-rose-600 px-2.5 py-1 font-medium text-white hover:bg-rose-700"
                      >
                        Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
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
      )}

      <InterviewFormModal
        open={modalOpen}
        editingInterview={editingInterview}
        onClose={() => setModalOpen(false)}
        onSaved={async (interview, isNew) => {
          if (isNew) {
            showToast(`Interview created for ${interview.candidateName}.`);
            navigate(`/interviews/${interview.id}`);
          } else {
            showToast('Interview details updated.');
            await loadData();
          }
        }}
      />
    </div>
  );
}
