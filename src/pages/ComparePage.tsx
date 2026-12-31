import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { VerdictBadge } from '../components/Badges';
import { useSettings } from '../context/SettingsContext';
import { db } from '../db/database';
import { computeInterviewReport, type InterviewReport } from '../utils/report';

interface Stats {
  askedCount: number;
  correctCount: number;
  correctPct: number;
  averageScore: number | null;
}

function cell(stats: Stats | undefined) {
  if (!stats || stats.askedCount === 0) {
    return <span className="text-slate-400">Not asked</span>;
  }
  return (
    <>
      <span className="font-semibold">{stats.correctPct}%</span>
      <span className="block text-xs text-slate-500 dark:text-slate-400">
        {stats.correctCount}/{stats.askedCount} · avg {stats.averageScore?.toFixed(1)}
      </span>
    </>
  );
}

export function ComparePage() {
  const { settings } = useSettings();
  const [params] = useSearchParams();
  const ids = params.get('ids') ?? '';
  const [reports, setReports] = useState<InterviewReport[] | null>(null);

  useEffect(() => {
    async function load() {
      const [interviews, topics, questions, responses] = await Promise.all([
        db.interviews.bulkGet(ids.split(',').slice(0, 4)),
        db.topics.orderBy('order').toArray(),
        db.questions.toArray(),
        db.responses.toArray(),
      ]);
      setReports(
        interviews.flatMap((interview) =>
          interview
            ? [
                computeInterviewReport(
                  interview,
                  topics,
                  questions,
                  responses.filter((r) => r.interviewId === interview.id),
                  settings.correctThreshold,
                ),
              ]
            : [],
        ),
      );
    }
    void load();
  }, [ids, settings.correctThreshold]);

  if (!reports) return <p className="text-sm">Loading comparison…</p>;

  const topicRows = new Map<string, { name: string; order: number }>();
  for (const report of reports) {
    for (const t of report.topics) {
      if (t.askedCount > 0) topicRows.set(t.topicId, { name: t.topicName, order: t.order });
    }
  }
  const sortedTopics = [...topicRows].sort((a, b) => a[1].order - b[1].order);
  const td = 'border-t border-slate-200 px-4 py-2.5 align-top dark:border-slate-800';

  return (
    <div className="space-y-4">
      <Link to="/" className="text-sm text-indigo-600 dark:text-indigo-400">
        ← Back to interviews
      </Link>
      <h1 className="text-2xl font-bold tracking-tight">Compare candidates</h1>
      {reports.length < 2 ? (
        <p className="text-sm">Select 2–4 interviews on the Interviews page to compare them.</p>
      ) : (
        <>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Percentages are correct out of asked (score ≥ {settings.correctThreshold}). Candidates may have been asked different questions.
          </p>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <table className="w-full text-left text-sm tabular-nums">
              <thead>
                <tr>
                  <th className="px-4 py-3" />
                  {reports.map(({ interview }) => (
                    <th key={interview.id} className="min-w-36 px-4 py-3">
                      <Link to={`/interviews/${interview.id}/report`} className="hover:underline">
                        {interview.candidateName}
                      </Link>
                      <span className="block text-xs font-normal text-slate-500">
                        {interview.role} {interview.date}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th className={td}>Verdict</th>
                  {reports.map(({ interview }) => (
                    <td key={interview.id} className={td}>
                      <VerdictBadge verdict={interview.verdict} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <th className={td}>Overall</th>
                  {reports.map((report) => (
                    <td key={report.interview.id} className={td}>{cell(report)}</td>
                  ))}
                </tr>
                {sortedTopics.map(([topicId, topic]) => (
                  <tr key={topicId}>
                    <th className={`${td} font-medium`}>{topic.name}</th>
                    {reports.map((report) => (
                      <td key={report.interview.id} className={td}>
                        {cell(report.topics.find((t) => t.topicId === topicId))}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
