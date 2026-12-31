import { db } from '../db/database';
import type { BackupPayload } from '../types';

export interface MergeOptions {
  bank: boolean; // topics, questions, role templates
  interviews: boolean; // interviews and their responses
  conflicts: 'mine' | 'backup';
}

export interface MergeCounts {
  label: string;
  add: number;
  conflict: number;
  same: number;
}

type Row = { id: string };
type LocalData = Omit<BackupPayload['data'], 'settings'>;

function stable(value: unknown): string {
  return JSON.stringify(value, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

/** Maps backup ids to local ids for records that are the same thing under another id */
function idMap<T extends Row>(
  local: readonly T[],
  incoming: readonly T[],
  identity: (row: T) => string,
) {
  const byIdentity = new Map(local.map((r) => [identity(r), r.id]));
  return new Map(incoming.map((r) => [r.id, byIdentity.get(identity(r)) ?? r.id]));
}

/** Works out what a merge would write. It never deletes anything. */
export function planMerge(local: LocalData, data: BackupPayload['data'], options: MergeOptions) {
  const topicIds = idMap(local.topics, data.topics, (t) => t.key);
  const questionIds = idMap(local.questions, data.questions, (q) => q.key);
  const topicId = (id: string) => topicIds.get(id) ?? id;
  const questionId = (id: string) => questionIds.get(id) ?? id;
  const parent = (id: string | null) => (id ? questionId(id) : null);
  const template = <T extends { topics: { topicId: string }[] }>(t: T): T => ({
    ...t,
    topics: t.topics.map((x) => ({ ...x, topicId: topicId(x.topicId) })),
  });

  const counts: MergeCounts[] = [];
  function plan<T extends Row>(label: string, mine: readonly T[], incoming: T[], include: boolean): T[] {
    if (!include) return [];
    const byId = new Map(mine.map((r) => [r.id, r]));
    const count = { label, add: 0, conflict: 0, same: 0 };
    const writes: T[] = [];
    for (const row of incoming) {
      const existing = byId.get(row.id);
      if (!existing) {
        count.add += 1;
        writes.push(row);
      } else if (stable(existing) === stable(row)) {
        count.same += 1;
      } else {
        count.conflict += 1;
        if (options.conflicts === 'backup') writes.push(row);
      }
    }
    counts.push(count);
    return writes;
  }

  // A response is identified by interview + question, not by its own id
  const responseIds = idMap(
    local.responses,
    data.responses.map((r) => ({ ...r, questionId: questionId(r.questionId) })),
    (r) => `${r.interviewId}|${r.questionId}`,
  );

  const writes = {
    topics: plan('Topics', local.topics, data.topics.map((t) => ({ ...t, id: topicId(t.id) })), options.bank),
    questions: plan(
      'Questions',
      local.questions,
      data.questions.map((q) => ({
        ...q,
        id: questionId(q.id),
        topicId: topicId(q.topicId),
        parentId: parent(q.parentId),
      })),
      options.bank,
    ),
    templates: plan('Role templates', local.templates ?? [], (data.templates ?? []).map(template), options.bank),
    interviews: plan(
      'Interviews',
      local.interviews,
      data.interviews.map((i) => (i.template ? { ...i, template: template(i.template) } : i)),
      options.interviews,
    ),
    responses: plan(
      'Responses',
      local.responses,
      data.responses.map((r) => ({
        ...r,
        id: responseIds.get(r.id) ?? r.id,
        questionId: questionId(r.questionId),
        topicIdSnapshot: topicId(r.topicIdSnapshot),
        parentIdSnapshot: parent(r.parentIdSnapshot),
      })),
      options.interviews,
    ),
  };
  return { writes, counts };
}

export async function readLocalData(): Promise<LocalData> {
  const [topics, questions, interviews, responses, templates] = await Promise.all([
    db.topics.toArray(),
    db.questions.toArray(),
    db.interviews.toArray(),
    db.responses.toArray(),
    db.templates.toArray(),
  ]);
  return { topics, questions, interviews, responses, templates };
}

export async function applyMerge(data: BackupPayload['data'], options: MergeOptions) {
  await db.transaction('rw', [db.topics, db.questions, db.interviews, db.responses, db.templates], async () => {
    const { writes } = planMerge(await readLocalData(), data, options);
    await db.topics.bulkPut(writes.topics);
    await db.questions.bulkPut(writes.questions);
    await db.templates.bulkPut(writes.templates);
    await db.interviews.bulkPut(writes.interviews);
    await db.responses.bulkPut(writes.responses);
  });
}
