import type { Interview, InterviewResponse, Question, Score, Topic } from '../types';

export const topic = (id: string, extra: Partial<Topic> = {}): Topic => ({
  id, key: id, name: id.toUpperCase(), description: '', order: 0, ...extra,
});

export const question = (id: string, extra: Partial<Question> = {}): Question => ({
  id, key: id, topicId: 't1', parentId: null, level: 'Basic', text: `Question ${id}`,
  notes: '', order: 0, createdAt: '2026-01-01', updatedAt: '2026-01-01', ...extra,
});

export const interview = (extra: Partial<Interview> = {}): Interview => ({
  id: 'i1', candidateName: 'Sam', role: 'Dev', interviewer: '', date: '2026-01-02',
  status: 'in_progress', verdict: 'pending', candidateNotes: '', candidateQuestions: '',
  elapsedSeconds: 0, targetDurationMinutes: null, createdAt: '2026-01-02',
  updatedAt: '2026-01-02', ...extra,
});

export const response = (
  questionId: string,
  score: Score,
  extra: Partial<InterviewResponse> = {},
): InterviewResponse => ({
  id: `r-${questionId}`, interviewId: 'i1', questionId, score, note: '',
  answeredAt: '2026-01-02', updatedAt: '2026-01-02',
  questionTextSnapshot: `Question ${questionId}`, questionNotesSnapshot: '',
  topicIdSnapshot: 't1', topicNameSnapshot: 'T1', levelSnapshot: 'Basic',
  parentIdSnapshot: null, ...extra,
});

export const byQuestion = (...list: InterviewResponse[]) =>
  new Map(list.map((r) => [r.questionId, r]));
