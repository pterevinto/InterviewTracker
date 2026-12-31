import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Play,
  Printer,
  Settings,
  XCircle,
} from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { LevelBadge, StatusBadge, VerdictBadge } from '../components/Badges';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { db } from '../db/database';
import {
  QUESTION_LEVELS,
  SCORES,
  type Interview,
  type InterviewResponse,
  type Question,
  type Topic,
} from '../types';
import { formatDuration } from '../utils/format';
import { computeInterviewReport, generateAiSummaryPrompt, generateReportMarkdown } from '../utils/report';

export function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const { settings } = useSettings();
  const { showToast } = useToast();

  const [interview, setInterview] = useState<Interview | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [responses, setResponses] = useState<InterviewResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Report display/export toggles
  const [includeExpectedNotes, setIncludeExpectedNotes] = useState(false);
  const [includeIntervieweeNotes, setIncludeIntervieweeNotes] = useState(true);
  const [includeRubric, setIncludeRubric] = useState(false);
  const [showMarkdownPreview, setShowMarkdownPreview] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failedPrompt, setFailedPrompt] = useState('');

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
    setTopics(loadedTopics);
    setQuestions(loadedQuestions);
    setResponses(loadedResponses);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const report = useMemo(() => {
    if (!interview) return null;
    return computeInterviewReport(
      interview,
      topics,
      questions,
      responses,
      settings.correctThreshold,
    );
  }, [interview, topics, questions, responses, settings.correctThreshold]);

  const markdown = useMemo(() => {
    if (!report) return '';
    return generateReportMarkdown(report, {
      includeExpectedNotes,
      includeIntervieweeNotes,
      includeRubric,
      rubric: settings.rubric,
    });
  }, [
    report,
    includeExpectedNotes,
    includeIntervieweeNotes,
    includeRubric,
    settings.rubric,
  ]);

  const aiPrompt = useMemo(
    () =>
      report
        ? generateAiSummaryPrompt(report, {
            includeExpectedNotes,
            includeIntervieweeNotes,
            rubric: settings.rubric,
          })
        : '',
    [report, includeExpectedNotes, includeIntervieweeNotes, settings.rubric],
  );

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(aiPrompt);
      setFailedPrompt('');
      showToast('AI summary prompt copied to clipboard.');
    } catch {
      setFailedPrompt(aiPrompt);
      showToast('Clipboard copy failed. Copy the prompt from the box below.', 'error');
    }
  }

  async function handleCopyMarkdown() {
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      showToast('Markdown report copied to clipboard.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setShowMarkdownPreview(true);
      showToast('Clipboard copy failed — copy from the preview below.', 'error');
    }
  }

  function handlePrint() {
    window.print();
  }

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900">
        Loading report…
      </div>
    );
  }

  if (notFound || !interview || !report) {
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

  const hasIntervieweeNotes =
    interview.candidateNotes.trim().length > 0 ||
    interview.candidateQuestions.trim().length > 0;
  const maxDistCount = Math.max(
    1,
    ...SCORES.map((s) => report.scoreDistribution[s]),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {failedPrompt && (
        <textarea
          readOnly
          rows={10}
          value={failedPrompt}
          aria-label="AI summary prompt"
          className="no-print w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
        />
      )}

      {/* Toolbar (hidden in print) */}
      <div className="no-print space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              All interviews
            </Link>
            <span className="text-slate-300 dark:text-slate-700">|</span>
            <Link
              to={`/interviews/${interview.id}`}
              className="inline-flex items-center gap-1 text-indigo-600 hover:underline dark:text-indigo-400"
            >
              <Play className="h-3.5 w-3.5" />
              Back to Live Interview
            </Link>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowMarkdownPreview((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Eye className="h-3.5 w-3.5" />
              {showMarkdownPreview ? 'Hide Markdown' : 'Preview Markdown'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyMarkdown()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? 'Copied!' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopyPrompt()}
              title="Includes candidate details and notes. Check before pasting into an external AI tool."
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy AI Summary Prompt
              <span className="font-normal opacity-70">
                {aiPrompt.trim().split(/\s+/).length} words · ~{Math.ceil(aiPrompt.length / 4)} tokens
              </span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              <Printer className="h-3.5 w-3.5" />
              Print / Save PDF
            </button>
          </div>
        </div>

        {/* Display & export toggles */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeIntervieweeNotes}
                onChange={(e) => setIncludeIntervieweeNotes(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Include interviewee notes
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeExpectedNotes}
                onChange={(e) => setIncludeExpectedNotes(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Include expected-answer notes
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={includeRubric}
                onChange={(e) => setIncludeRubric(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              Include 1–5 rubric legend
            </label>
          </div>

          <Link
            to="/settings"
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400"
          >
            <Settings className="h-3 w-3" />
            Threshold: ≥ {report.correctThreshold}
          </Link>
        </div>

        {showMarkdownPreview && (
          <textarea
            rows={12}
            readOnly
            value={markdown}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed outline-none dark:border-slate-700 dark:bg-slate-950"
          />
        )}
      </div>

      {/* Report header */}
      <section className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              Interview Report
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight">
              {interview.candidateName}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
              {interview.role && <span>{interview.role}</span>}
              <span>{interview.date}</span>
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

          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={interview.status} />
            <VerdictBadge verdict={interview.verdict} />
            <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Correct = ≥ {report.correctThreshold} / 5
            </span>
          </div>
        </div>

        {/* Hidden sub-question warning */}
        {report.hiddenResponseCount > 0 && (
          <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong>{report.hiddenResponseCount}</strong> saved sub-question
              response{report.hiddenResponseCount === 1 ? ' is' : 's are'} currently
              hidden and excluded from this report because a parent question is scored
              below {report.unlockScore}. Saved data is preserved in the live interview.
            </span>
          </div>
        )}

        {/* Overall stats */}
        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Overall Correct (Active Asked)
            </div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-2xl font-bold tabular-nums">
                {report.correctCount} / {report.askedCount}
              </span>
              <span className="text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {report.correctPct}%
              </span>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${report.correctPct}%` }}
              />
            </div>
            <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Avg score:{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {report.averageScore !== null
                  ? `${report.averageScore.toFixed(2)} / 5`
                  : '—'}
              </strong>
            </div>
          </div>

          {/* Level breakdown */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              By Difficulty Level
            </div>
            <div className="mt-2.5 space-y-2">
              {QUESTION_LEVELS.map((lvl) => {
                const st = report.levelBreakdown[lvl];
                return (
                  <div
                    key={lvl}
                    className="flex items-center justify-between text-xs"
                  >
                    <LevelBadge level={lvl} />
                    <span className="tabular-nums text-slate-700 dark:text-slate-300">
                      {st.asked > 0 ? (
                        <>
                          <strong>
                            {st.correct}/{st.asked}
                          </strong>{' '}
                          ({st.correctPct}%)
                        </>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Score distribution */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Score Distribution
            </div>
            <div className="mt-2 space-y-1.5">
              {SCORES.map((s) => {
                const count = report.scoreDistribution[s];
                const pct = Math.round((count / maxDistCount) * 100);
                const isPassing = s >= report.correctThreshold;
                return (
                  <div key={s} className="flex items-center gap-2 text-xs">
                    <span className="w-3 font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                      {s}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          isPassing ? 'bg-emerald-500' : 'bg-rose-400'
                        }`}
                        style={{ width: count > 0 ? `${pct}%` : '0%' }}
                      />
                    </div>
                    <span className="w-5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Interviewee notes */}
      {includeIntervieweeNotes && hasIntervieweeNotes && (
        <section className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold">Interviewee Notes</h2>
          <div className="mt-3 grid gap-4 sm:grid-cols-2">
            {interview.candidateNotes.trim() && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Attitude, Communication & General Notes
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {interview.candidateNotes.trim()}
                </p>
              </div>
            )}
            {interview.candidateQuestions.trim() && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  Questions They Asked
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {interview.candidateQuestions.trim()}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Summary per topic */}
      <section className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Summary by Topic</h2>
        {report.topics.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            No active scored questions yet. Go back to the live interview to score
            questions.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[540px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="py-2 pr-4">Topic</th>
                  <th className="px-3 py-2 text-center">Correct / Asked</th>
                  <th className="w-40 px-3 py-2">Pass Rate</th>
                  <th className="px-3 py-2 text-center">Avg</th>
                  <th className="px-3 py-2 text-center">Basic</th>
                  <th className="px-3 py-2 text-center">Int.</th>
                  <th className="py-2 pl-3 text-center">Adv.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {report.topics.map((topic) => (
                  <tr key={topic.topicId}>
                    <td className="py-3 pr-4 font-medium">{topic.topicName}</td>
                    <td className="px-3 py-3 text-center font-semibold tabular-nums">
                      {topic.correctCount} / {topic.askedCount}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${topic.correctPct}%` }}
                          />
                        </div>
                        <span className="w-9 text-right text-xs font-semibold tabular-nums">
                          {topic.correctPct}%
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-center text-xs font-medium tabular-nums text-slate-600 dark:text-slate-300">
                      {topic.averageScore !== null
                        ? topic.averageScore.toFixed(2)
                        : '—'}
                    </td>
                    {QUESTION_LEVELS.map((lvl) => {
                      const s = topic.levelBreakdown[lvl];
                      return (
                        <td
                          key={lvl}
                          className="px-3 py-3 text-center text-xs tabular-nums text-slate-600 dark:text-slate-400"
                        >
                          {s.asked > 0 ? `${s.correct}/${s.asked}` : '—'}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Question-by-question breakdown */}
      {report.topics.length > 0 && (
        <div className="space-y-4">
          <h2 className="px-1 text-base font-semibold">Question Breakdown</h2>
          {report.topics.map((topic) => (
            <section
              key={topic.topicId}
              className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                <h3 className="text-sm font-semibold">{topic.topicName}</h3>
                <span className="text-xs font-medium tabular-nums text-slate-500 dark:text-slate-400">
                  {topic.correctCount}/{topic.askedCount} correct ({topic.correctPct}%)
                  {topic.averageScore !== null
                    ? ` · Avg ${topic.averageScore.toFixed(2)}`
                    : ''}
                </span>
              </div>

              <div className="mt-3 space-y-2.5">
                {topic.items.map((item) => (
                  <div
                    key={item.responseId}
                    style={{ marginLeft: `${Math.min(item.depth, 5) * 20}px` }}
                    className="rounded-lg border border-slate-100 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-950/50"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-start gap-2">
                        {item.isCorrect ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <LevelBadge level={item.level} />
                            {item.isOrphan && (
                              <span className="text-[11px] italic text-slate-400">
                                deleted from bank
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-slate-900 dark:text-slate-100">
                            {item.questionText}
                          </p>
                          {item.candidateNote.trim() && (
                            <p className="mt-1.5 whitespace-pre-wrap text-xs text-slate-600 dark:text-slate-300">
                              <span className="font-semibold">Candidate note:</span>{' '}
                              {item.candidateNote.trim()}
                            </p>
                          )}
                          {includeExpectedNotes && item.questionNotes.trim() && (
                            <p className="mt-1.5 whitespace-pre-wrap rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                              <span className="font-semibold">Expected answer:</span>{' '}
                              {item.questionNotes.trim()}
                            </p>
                          )}
                        </div>
                      </div>

                      <span
                        className={[
                          'shrink-0 rounded-md px-2 py-0.5 text-xs font-bold tabular-nums',
                          item.isCorrect
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
                        ].join(' ')}
                      >
                        {item.score} / 5
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Optional rubric legend */}
      {includeRubric && (
        <section className="print-break-inside-avoid rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold">1–5 Scoring Rubric</h2>
          <div className="mt-3 grid gap-2 text-xs sm:grid-cols-5">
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
        </section>
      )}
    </div>
  );
}
