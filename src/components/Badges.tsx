import {
  INTERVIEW_VERDICTS,
  type InterviewStatus,
  type InterviewVerdict,
  type QuestionLevel,
} from '../types';

const LEVEL_STYLES: Record<QuestionLevel, string> = {
  Basic:
    'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800/80',
  Intermediate:
    'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800/80',
  Advanced:
    'bg-purple-50 text-purple-700 ring-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:ring-purple-800/80',
};

export function LevelBadge({ level }: { level: QuestionLevel }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${LEVEL_STYLES[level]}`}
    >
      {level}
    </span>
  );
}

const VERDICT_STYLES: Record<InterviewVerdict, string> = {
  pending:
    'bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700',
  strong_hire:
    'bg-emerald-100 text-emerald-800 ring-emerald-300 dark:bg-emerald-950/80 dark:text-emerald-300 dark:ring-emerald-700',
  hire:
    'bg-teal-50 text-teal-700 ring-teal-200 dark:bg-teal-950/70 dark:text-teal-300 dark:ring-teal-800',
  leaning_no:
    'bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:ring-amber-800',
  no_hire:
    'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/70 dark:text-rose-300 dark:ring-rose-800',
};

export function VerdictBadge({ verdict }: { verdict: InterviewVerdict }) {
  const label =
    INTERVIEW_VERDICTS.find((v) => v.value === verdict)?.label ?? 'Pending';
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${VERDICT_STYLES[verdict]}`}
    >
      {label}
    </span>
  );
}

export function StatusBadge({ status }: { status: InterviewStatus }) {
  const styles =
    status === 'completed'
      ? 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:ring-indigo-800'
      : 'bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:ring-sky-800';
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ${styles}`}
    >
      {status === 'completed' ? 'Completed' : 'In Progress'}
    </span>
  );
}
