import {
  QUESTION_LEVELS,
  SUB_QUESTION_UNLOCK_SCORE,
  type InterviewResponse,
  type Question,
  type QuestionLevel,
} from '../types';
import {
  buildQuestionTree,
  flattenQuestionTree,
  getAncestorIds,
  isQuestionUnlocked,
} from './questionTree';

export interface Suggestion {
  question: Question;
  reasons: string[];
}

export interface SuggestionResult {
  suggestions: Suggestion[];
  /** Weighted average score for the topic, or null if nothing is scored yet */
  ability: number | null;
  /** Why the interviewer might move to another topic, if they should */
  switchCue: string | null;
}

const LEVEL_WEIGHT = [1, 1.15, 1.3];

export function suggestNextQuestions(
  topicQuestions: readonly Question[],
  responseByQuestionId: ReadonlyMap<string, InterviewResponse>,
  limit = 3,
  startLevel: QuestionLevel | null = null,
): SuggestionResult {
  const parentLookup = new Map(topicQuestions.map((q) => [q.id, q.parentId]));
  const ordered = flattenQuestionTree(buildQuestionTree(topicQuestions)).map(
    (n) => n.question,
  );
  const unlocked = (id: string) =>
    isQuestionUnlocked(id, parentLookup, responseByQuestionId);
  const levelOf = (q: Question) => QUESTION_LEVELS.indexOf(q.level);

  // Active scores only, oldest first
  const asked = ordered
    .flatMap((question) => {
      const response = responseByQuestionId.get(question.id);
      return response && unlocked(question.id) ? [{ question, response }] : [];
    })
    .sort((a, b) => a.response.answeredAt.localeCompare(b.response.answeredAt));

  // Recent and higher-level answers count slightly more
  let total = 0;
  let weights = 0;
  asked.forEach(({ question, response }, i) => {
    const recency = 1 + (0.5 * i) / Math.max(1, asked.length - 1);
    const weight = recency * LEVEL_WEIGHT[levelOf(question)];
    total += response.score * weight;
    weights += weight;
  });
  const ability = weights > 0 ? total / weights : null;

  const latest = asked[asked.length - 1];
  let target = startLevel ? QUESTION_LEVELS.indexOf(startLevel) : 0;
  if (latest && ability !== null) {
    const current = levelOf(latest.question);
    if (ability < 2.5) target = current - 1;
    else if (ability >= 4) target = current + 1;
    else target = current === 0 && ability >= 3 ? 1 : current;
    target = Math.min(QUESTION_LEVELS.length - 1, Math.max(0, target));
  }

  const rootOf = (id: string) => getAncestorIds(parentLookup, id).pop() ?? id;
  const touchedBranches = new Set(asked.map((a) => rootOf(a.question.id)));

  const ranked = ordered
    .filter((q) => !responseByQuestionId.has(q.id) && unlocked(q.id))
    .map((question) => {
      const reasons: string[] = [];
      const distance = Math.abs(levelOf(question) - target);
      let rank = 3 - 1.5 * distance;
      if (distance === 0) {
        reasons.push(latest ? 'Matches current level' : 'Good starting point');
      }

      const parent = question.parentId
        ? responseByQuestionId.get(question.parentId)
        : undefined;
      if (parent && parent.score >= SUB_QUESTION_UNLOCK_SCORE) {
        const justAnswered = question.parentId === latest?.question.id;
        rank += justAnswered ? 3 : 1;
        reasons.unshift(justAnswered ? 'Follows the last answer' : 'Unlocked follow-up');
      }

      if (latest && !touchedBranches.has(rootOf(question.id))) {
        rank += 0.5;
        reasons.push('New area');
      }
      return { question, reasons, rank };
    })
    // Stable sort, so ties keep question bank order
    .sort((a, b) => b.rank - a.rank);

  let switchCue: string | null = null;
  if (ordered.length > 0 && ranked.length === 0) {
    switchCue = 'No unasked questions are available in this topic.';
  } else if (asked.length >= 3 && ability !== null && ability < 2) {
    switchCue = 'Scores here are consistently low. Consider another topic.';
  }

  return {
    suggestions: ranked
      .slice(0, limit)
      .map(({ question, reasons }) => ({ question, reasons })),
    ability,
    switchCue,
  };
}
