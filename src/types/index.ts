export type QuestionLevel = 'Basic' | 'Intermediate' | 'Advanced';

export const QUESTION_LEVELS: readonly QuestionLevel[] = [
  'Basic',
  'Intermediate',
  'Advanced',
] as const;

export type Score = 1 | 2 | 3 | 4 | 5;

export const SCORES: readonly Score[] = [1, 2, 3, 4, 5] as const;

export const SUB_QUESTION_UNLOCK_SCORE: Score = 3;

export type ThemeMode = 'system' | 'light' | 'dark';

export const THEME_STORAGE_KEY = 'interview-tracker-theme';

export type InterviewStatus = 'in_progress' | 'completed';

export type InterviewVerdict =
  | 'pending'
  | 'strong_hire'
  | 'hire'
  | 'leaning_no'
  | 'no_hire';

export const INTERVIEW_VERDICTS: readonly {
  value: InterviewVerdict;
  label: string;
}[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'strong_hire', label: 'Strong Hire' },
  { value: 'hire', label: 'Hire' },
  { value: 'leaning_no', label: 'Leaning No' },
  { value: 'no_hire', label: 'No Hire' },
] as const;

export type RubricMap = Record<Score, string>;

export const DEFAULT_RUBRIC: RubricMap = {
  1: 'No knowledge / unable to answer',
  2: 'Major gaps / mostly incorrect',
  3: 'Acceptable / covers the core idea',
  4: 'Solid / accurate with good depth',
  5: 'Expert / clear, thorough, and insightful',
};

export interface Topic {
  id: string;
  key: string;
  name: string;
  description: string;
  order: number;
}

export interface Question {
  /** Hidden from interviews unless already answered there */
  archived?: boolean;
  id: string;
  key: string;
  topicId: string;
  parentId: string | null;
  level: QuestionLevel;
  text: string;
  notes: string;
  order: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoleTemplate {
  id: string;
  name: string;
  topics: { topicId: string; level: QuestionLevel | null }[];
}

export interface Interview {
  /** Copy taken at selection time, so later template edits don't change past interviews */
  template?: RoleTemplate | null;
  id: string;
  candidateName: string;
  role: string;
  interviewer: string;
  date: string; // YYYY-MM-DD
  status: InterviewStatus;
  verdict: InterviewVerdict;
  candidateNotes: string;
  candidateQuestions: string;
  elapsedSeconds: number;
  targetDurationMinutes: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface InterviewResponse {
  id: string;
  interviewId: string;
  questionId: string;
  score: Score;
  note: string;
  answeredAt: string;
  updatedAt: string;
  // Snapshot fields keep historical reports accurate even if questions change later
  questionTextSnapshot: string;
  questionNotesSnapshot: string;
  topicIdSnapshot: string;
  topicNameSnapshot: string;
  levelSnapshot: QuestionLevel;
  parentIdSnapshot: string | null;
}

export interface AppSettings {
  id: 'app';
  correctThreshold: Score;
  theme: ThemeMode;
  lastBackupAt: string | null;
  rubric: RubricMap;
}

export const DEFAULT_SETTINGS: AppSettings = {
  id: 'app',
  correctThreshold: 3,
  theme: 'system',
  lastBackupAt: null,
  rubric: { ...DEFAULT_RUBRIC },
};

export interface BackupPayload {
  app: 'InterviewTracker';
  version: 1;
  exportedAt: string;
  data: {
    topics: Topic[];
    questions: Question[];
    interviews: Interview[];
    responses: InterviewResponse[];
    settings: AppSettings;
    templates?: RoleTemplate[];
  };
}
