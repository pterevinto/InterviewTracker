import { describe, expect, it } from 'vitest';
import * as tree from '../utils/questionTree';
import { suggestNextQuestions } from '../utils/suggestions';
import { computeInterviewReport, generateAiSummaryPrompt, generateReportMarkdown } from '../utils/report';
import { formatDateTime, formatDuration, formatRelativeTime, daysSince } from '../utils/format';
import { applyTheme, readStoredTheme, resolveThemeIsDark } from '../utils/theme';
import { ensureUniqueKey, slugifyKey } from '../db/database';
import { DEFAULT_RUBRIC } from '../types';
import { byQuestion, interview, question, response, topic } from './fixtures';

const bank = [
  question('a'),
  question('a1', { parentId: 'a', level: 'Intermediate' }),
  question('b', { order: 1 }),
  question('c', { order: 2, level: 'Intermediate' }),
  question('d', { order: 3, level: 'Advanced' }),
];
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe('question tree', () => {
  it('nests sub-questions and detects cycles', () => {
    const flat = tree.flattenQuestionTree(tree.buildQuestionTree(bank));
    expect(flat.map((n) => [n.question.id, n.depth])).toContainEqual(['a1', 1]);
    expect(tree.wouldCreateCycle(bank, 'a', 'a1')).toBe(true);
    expect(tree.wouldCreateCycle(bank, 'b', 'a')).toBe(false);
  });

  it('hides sub-question responses when the parent is below 3', () => {
    const result = tree.evaluateInterviewResponses(bank, [response('a', 2), response('a1', 5)]);
    expect(result.activeResponses.map((r) => r.questionId)).toEqual(['a']);
    expect(result.hiddenDescendantsByParentId.get('a')).toBe(1);
  });

  it('hides archived branches unless already answered', () => {
    const archived = [question('a', { archived: true }), bank[1], bank[2]];
    expect(ids(tree.withoutArchived(archived, new Map()))).toEqual(['b']);
    expect(ids(tree.withoutArchived(archived, byQuestion(response('a', 4))))).toEqual(['a', 'b']);
  });
});

describe('suggestions', () => {
  const pick = (...r: ReturnType<typeof response>[]) =>
    suggestNextQuestions(bank, byQuestion(...r)).suggestions.map((s) => s.question.id);

  it('starts basic, or at the template level', () => {
    expect(pick()[0]).toBe('a');
    const advanced = suggestNextQuestions(bank, new Map(), 3, 'Advanced');
    expect(advanced.suggestions[0].question.id).toBe('d');
  });

  it('puts the follow-up first after a strong answer and skips it after a weak one', () => {
    expect(pick(response('a', 5))[0]).toBe('a1');
    expect(pick(response('a', 1))).not.toContain('a1');
  });

  it('cues a topic switch when nothing is left', () => {
    const all = byQuestion(...bank.map((q) => response(q.id, 4)));
    expect(suggestNextQuestions(bank, all).switchCue).toMatch(/No unasked/);
  });
});

describe('report', () => {
  const report = computeInterviewReport(
    interview(), [topic('t1')], bank, [response('a', 4), response('b', 2)], 3,
  );
  const options = { includeExpectedNotes: false, includeIntervieweeNotes: true, rubric: DEFAULT_RUBRIC };

  it('totals correct answers and averages', () => {
    expect(report).toMatchObject({ askedCount: 2, correctCount: 1, correctPct: 50, averageScore: 3 });
  });

  it('exports Markdown and an AI prompt', () => {
    expect(generateReportMarkdown(report, { ...options, includeRubric: false })).toContain('Sam');
    const prompt = generateAiSummaryPrompt(report, options);
    expect(prompt).toContain('<report>');
    expect(prompt).toContain('Scoring Rubric');
  });
});

describe('helpers', () => {
  it('formats values', () => {
    expect(formatDuration(65)).toContain('05');
    expect(formatRelativeTime(null)).toBe('Never');
    expect(formatDateTime('nope')).toBe('Unknown');
    expect(daysSince(null)).toBeNull();
  });

  it('makes unique slugs', () => {
    expect(slugifyKey('  Hello, World! ')).toBe('hello-world');
    expect(ensureUniqueKey('a', new Set(['a', 'a-2']))).toBe('a-3');
  });

  it('applies and remembers the theme', () => {
    applyTheme('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(readStoredTheme()).toBe('dark');
    expect(resolveThemeIsDark('system')).toBe(false);
  });
});
