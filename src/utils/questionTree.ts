import {
  SUB_QUESTION_UNLOCK_SCORE,
  type InterviewResponse,
  type Question,
  type Score,
} from '../types';

export interface QuestionTreeNode {
  question: Question;
  depth: number;
  children: QuestionTreeNode[];
}

function sortQuestions(a: Question, b: Question): number {
  if (a.order !== b.order) return a.order - b.order;
  return a.createdAt.localeCompare(b.createdAt);
}

/**
 * Builds an indented forest from a flat list of questions.
 * Any question whose parentId is missing from the list (or part of a cycle)
 * is safely placed at the root so no data disappears silently.
 */
export function buildQuestionTree(questions: readonly Question[]): QuestionTreeNode[] {
  const byId = new Map<string, Question>();
  const childrenMap = new Map<string, Question[]>();

  for (const q of questions) {
    byId.set(q.id, q);
  }

  const roots: Question[] = [];
  for (const q of questions) {
    if (q.parentId && byId.has(q.parentId) && q.parentId !== q.id) {
      const list = childrenMap.get(q.parentId) ?? [];
      list.push(q);
      childrenMap.set(q.parentId, list);
    } else {
      roots.push(q);
    }
  }

  roots.sort(sortQuestions);
  for (const list of childrenMap.values()) {
    list.sort(sortQuestions);
  }

  const visited = new Set<string>();

  function buildNode(question: Question, depth: number): QuestionTreeNode {
    visited.add(question.id);
    const rawChildren = childrenMap.get(question.id) ?? [];
    const children: QuestionTreeNode[] = [];
    for (const child of rawChildren) {
      if (!visited.has(child.id)) {
        children.push(buildNode(child, depth + 1));
      }
    }
    return { question, depth, children };
  }

  const nodes = roots.map((root) => buildNode(root, 0));

  // Safety pass in case an isolated cycle existed among non-root nodes
  for (const q of questions) {
    if (!visited.has(q.id)) {
      nodes.push(buildNode(q, 0));
    }
  }

  return nodes;
}

export function flattenQuestionTree(
  nodes: readonly QuestionTreeNode[],
): QuestionTreeNode[] {
  const result: QuestionTreeNode[] = [];
  function walk(list: readonly QuestionTreeNode[]) {
    for (const node of list) {
      result.push(node);
      if (node.children.length > 0) {
        walk(node.children);
      }
    }
  }
  walk(nodes);
  return result;
}

export function getDescendantIds(
  questions: readonly Question[],
  rootQuestionId: string,
): Set<string> {
  const childrenMap = new Map<string, string[]>();
  for (const q of questions) {
    if (!q.parentId) continue;
    const list = childrenMap.get(q.parentId) ?? [];
    list.push(q.id);
    childrenMap.set(q.parentId, list);
  }

  const descendants = new Set<string>();
  const stack = [...(childrenMap.get(rootQuestionId) ?? [])];

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (id === rootQuestionId || descendants.has(id)) continue;
    descendants.add(id);
    const next = childrenMap.get(id);
    if (next) {
      stack.push(...next);
    }
  }

  return descendants;
}

export function getAncestorIds(
  parentLookup: ReadonlyMap<string, string | null>,
  questionId: string,
): string[] {
  const ancestors: string[] = [];
  const visited = new Set<string>([questionId]);
  let current = parentLookup.get(questionId) ?? null;

  while (current) {
    if (visited.has(current)) break;
    visited.add(current);
    ancestors.push(current);
    current = parentLookup.get(current) ?? null;
  }

  return ancestors;
}

export function wouldCreateCycle(
  questions: readonly Question[],
  questionId: string,
  candidateParentId: string | null,
): boolean {
  if (!candidateParentId) return false;
  if (candidateParentId === questionId) return true;
  const descendants = getDescendantIds(questions, questionId);
  return descendants.has(candidateParentId);
}

export function isQuestionUnlocked(
  questionId: string,
  parentLookup: ReadonlyMap<string, string | null>,
  responseByQuestionId: ReadonlyMap<string, InterviewResponse>,
  unlockScore: Score = SUB_QUESTION_UNLOCK_SCORE,
): boolean {
  const ancestors = getAncestorIds(parentLookup, questionId);
  for (const ancestorId of ancestors) {
    const response = responseByQuestionId.get(ancestorId);
    if (!response || response.score < unlockScore) {
      return false;
    }
  }
  return true;
}

export interface EvaluatedResponses {
  /** Active responses eligible for display & report calculations */
  activeResponses: InterviewResponse[];
  /** Saved responses currently hidden because an ancestor is unasked or scored < unlockScore */
  hiddenResponses: InterviewResponse[];
  /** For each parent questionId, count of saved descendant responses currently hidden under it */
  hiddenDescendantsByParentId: Map<string, number>;
  /** Effective parent mapping used (live question parent if present, otherwise snapshot) */
  parentLookup: Map<string, string | null>;
  /** Quick lookup map from questionId -> response */
  responseByQuestionId: Map<string, InterviewResponse>;
}

/**
 * Splits an interview's responses into active vs. hidden (under a locked/unasked/<3 ancestor)
 * while preserving historical responses whose source question may have been deleted.
 */
export function evaluateInterviewResponses(
  questions: readonly Question[],
  responses: readonly InterviewResponse[],
  unlockScore: Score = SUB_QUESTION_UNLOCK_SCORE,
): EvaluatedResponses {
  const parentLookup = new Map<string, string | null>();
  for (const q of questions) {
    parentLookup.set(q.id, q.parentId);
  }

  const responseByQuestionId = new Map<string, InterviewResponse>();
  for (const r of responses) {
    responseByQuestionId.set(r.questionId, r);
    // Fall back to snapshot parent chain when question no longer exists in the bank
    if (!parentLookup.has(r.questionId)) {
      parentLookup.set(r.questionId, r.parentIdSnapshot);
    }
  }

  const activeResponses: InterviewResponse[] = [];
  const hiddenResponses: InterviewResponse[] = [];
  const hiddenDescendantsByParentId = new Map<string, number>();

  for (const response of responses) {
    const ancestors = getAncestorIds(parentLookup, response.questionId);
    let lockedByParent: string | null = null;

    // Find the closest ancestor (or highest blocking ancestor) that locks this response
    for (const ancestorId of ancestors) {
      const ancestorResp = responseByQuestionId.get(ancestorId);
      if (!ancestorResp || ancestorResp.score < unlockScore) {
        lockedByParent = ancestorId;
      }
    }

    if (lockedByParent) {
      hiddenResponses.push(response);
      // Attribute hidden descendant count to every blocking ancestor so warnings show cleanly
      for (const ancestorId of ancestors) {
        const ancestorResp = responseByQuestionId.get(ancestorId);
        if (!ancestorResp || ancestorResp.score < unlockScore) {
          hiddenDescendantsByParentId.set(
            ancestorId,
            (hiddenDescendantsByParentId.get(ancestorId) ?? 0) + 1,
          );
        }
      }
    } else {
      activeResponses.push(response);
    }
  }

  return {
    activeResponses,
    hiddenResponses,
    hiddenDescendantsByParentId,
    parentLookup,
    responseByQuestionId,
  };
}

/**
 * Returns visible question tree nodes for a single topic during a live interview,
 * hiding any sub-questions whose ancestor chain is not yet unlocked (>= unlockScore).
 */
export function getVisibleTopicNodes(
  topicQuestions: readonly Question[],
  responseByQuestionId: ReadonlyMap<string, InterviewResponse>,
  unlockScore: Score = SUB_QUESTION_UNLOCK_SCORE,
): QuestionTreeNode[] {
  const fullTree = buildQuestionTree(topicQuestions);

  function filterUnlocked(nodes: readonly QuestionTreeNode[]): QuestionTreeNode[] {
    const visible: QuestionTreeNode[] = [];
    for (const node of nodes) {
      const resp = responseByQuestionId.get(node.question.id);
      const childrenUnlocked = resp !== undefined && resp.score >= unlockScore;
      visible.push({
        question: node.question,
        depth: node.depth,
        children: childrenUnlocked ? filterUnlocked(node.children) : [],
      });
    }
    return visible;
  }

  return filterUnlocked(fullTree);
}

/**
 * Hides archived questions and everything under them, but keeps any already
 * answered in this interview (and their parents) so history stays visible.
 */
export function withoutArchived(
  questions: readonly Question[],
  responseByQuestionId: ReadonlyMap<string, InterviewResponse>,
): Question[] {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const parentLookup = new Map(questions.map((q) => [q.id, q.parentId]));
  const keep = new Set<string>();
  for (const id of responseByQuestionId.keys()) {
    keep.add(id);
    for (const ancestor of getAncestorIds(parentLookup, id)) keep.add(ancestor);
  }
  return questions.filter(
    (q) =>
      keep.has(q.id) ||
      ![q.id, ...getAncestorIds(parentLookup, q.id)].some((id) => byId.get(id)?.archived),
  );
}
