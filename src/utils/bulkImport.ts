import {
  createId,
  db,
  ensureUniqueKey,
  slugifyKey,
} from '../db/database';
import {
  QUESTION_LEVELS,
  type Question,
  type QuestionLevel,
  type Topic,
} from '../types';

export type BulkImportMode = 'upsert' | 'replace_topic' | 'replace_all';

export interface BulkTopicInput {
  key?: string | null;
  name: string;
  description?: string;
  order?: number;
}

export interface BulkQuestionInput {
  key?: string | null;
  topic: string;
  level: QuestionLevel;
  text: string;
  notes?: string;
  parentKey?: string | null;
  order?: number;
}

export interface BulkImportError {
  row: number;
  key?: string;
  section?: 'topics' | 'questions';
  message: string;
}

export interface NormalizedTopicRow {
  key: string;
  name: string;
  description: string;
  order: number;
  hasExplicitOrder: boolean;
}

export interface NormalizedImportRow {
  row: number;
  key: string;
  topicName: string;
  topicKey: string;
  level: QuestionLevel;
  text: string;
  notes: string;
  parentKey: string | null;
  order: number;
  hasExplicitOrder: boolean;
}

export interface BulkImportPreview {
  mode: BulkImportMode;
  targetTopicId: string | null;
  parseError: string | null;
  errors: BulkImportError[];
  newTopics: NormalizedTopicRow[];
  topicsToUpdate: {
    row: NormalizedTopicRow;
    existing: Topic;
    changes: string[];
  }[];
  topicsToUnchanged: NormalizedTopicRow[];
  toAdd: NormalizedImportRow[];
  toUpdate: { row: NormalizedImportRow; existing: Question; changes: string[] }[];
  toUnchanged: NormalizedImportRow[];
  toDelete: Question[];
  hasErrors: boolean;
  canApply: boolean;
}

function normalizeLevel(raw: unknown): QuestionLevel | null {
  if (typeof raw !== 'string') return null;
  const lower = raw.trim().toLowerCase();
  const match = QUESTION_LEVELS.find((l) => l.toLowerCase() === lower);
  return match ?? null;
}

function detectPayloadCycles(rows: readonly NormalizedImportRow[]): string[] {
  const parentByKey = new Map<string, string | null>();
  for (const r of rows) {
    parentByKey.set(r.key, r.parentKey);
  }

  const cycleKeys: string[] = [];
  const state = new Map<string, 'visiting' | 'done'>();

  function dfs(key: string): boolean {
    const s = state.get(key);
    if (s === 'visiting') return true;
    if (s === 'done') return false;
    state.set(key, 'visiting');
    const parent = parentByKey.get(key) ?? null;
    if (parent && parentByKey.has(parent) && dfs(parent)) {
      cycleKeys.push(key);
      return true;
    }
    state.set(key, 'done');
    return false;
  }

  for (const r of rows) {
    if (!state.has(r.key)) {
      dfs(r.key);
    }
  }

  return cycleKeys;
}

export function previewBulkImport(
  rawJson: string,
  existingTopics: readonly Topic[],
  existingQuestions: readonly Question[],
  mode: BulkImportMode,
  targetTopicId: string | null = null,
): BulkImportPreview {
  const emptyPreview: BulkImportPreview = {
    mode,
    targetTopicId,
    parseError: null,
    errors: [],
    newTopics: [],
    topicsToUpdate: [],
    topicsToUnchanged: [],
    toAdd: [],
    toUpdate: [],
    toUnchanged: [],
    toDelete: [],
    hasErrors: false,
    canApply: false,
  };

  const trimmed = rawJson.trim();
  if (!trimmed) {
    return {
      ...emptyPreview,
      parseError: 'Paste JSON or upload a .json file to preview changes.',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch (err) {
    return {
      ...emptyPreview,
      parseError: `Invalid JSON: ${err instanceof Error ? err.message : 'parse failed'}`,
    };
  }

  let rawTopics: unknown[] = [];
  let items: unknown[] = [];

  if (Array.isArray(parsed)) {
    items = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    const hasTopics = 'topics' in obj;
    const hasQuestions = 'questions' in obj;

    if (!hasTopics && !hasQuestions) {
      return {
        ...emptyPreview,
        parseError:
          'Expected `[...]` questions array, or an object with `"topics"` and/or `"questions"` arrays.',
      };
    }
    if (hasTopics) {
      if (!Array.isArray(obj.topics)) {
        return {
          ...emptyPreview,
          parseError: 'Field `"topics"` must be a JSON array.',
        };
      }
      rawTopics = obj.topics;
    }
    if (hasQuestions) {
      if (!Array.isArray(obj.questions)) {
        return {
          ...emptyPreview,
          parseError: 'Field `"questions"` must be a JSON array.',
        };
      }
      items = obj.questions;
    }
  } else {
    return {
      ...emptyPreview,
      parseError:
        'Expected a JSON array `[...]` or an object `{ "topics": [...], "questions": [...] }`.',
    };
  }

  if (mode === 'replace_topic' && !targetTopicId) {
    return {
      ...emptyPreview,
      parseError: 'Select a target topic before using "Replace selected topic".',
    };
  }

  const errors: BulkImportError[] = [];
  const targetTopic = targetTopicId
    ? existingTopics.find((t) => t.id === targetTopicId) ?? null
    : null;

  const topicByKey = new Map<string, Topic>();
  const topicByNameLower = new Map<string, Topic>();
  for (const t of existingTopics) {
    topicByKey.set(t.key.toLowerCase(), t);
    topicByNameLower.set(t.name.toLowerCase(), t);
  }

  // 1) Parse & validate explicit topics[]
  const payloadTopicByKey = new Map<string, NormalizedTopicRow>();
  const payloadTopicByNameLower = new Map<string, NormalizedTopicRow>();
  const reservedTopicKeys = new Set(existingTopics.map((t) => t.key.toLowerCase()));
  const usedPayloadTopicKeys = new Set<string>();
  const nextTopicBaseOrder =
    existingTopics.reduce((max, t) => Math.max(max, t.order), -1) + 1;

  const newTopics: NormalizedTopicRow[] = [];
  const topicsToUpdate: BulkImportPreview['topicsToUpdate'] = [];
  const topicsToUnchanged: NormalizedTopicRow[] = [];

  for (let i = 0; i < rawTopics.length; i += 1) {
    const rowNum = i + 1;
    const rawItem = rawTopics[i];
    if (!rawItem || typeof rawItem !== 'object') {
      errors.push({
        row: rowNum,
        section: 'topics',
        message: 'Each topic entry must be a JSON object.',
      });
      continue;
    }

    const obj = rawItem as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    const hasDescription = typeof obj.description === 'string';
    const description = hasDescription ? (obj.description as string).trim() : '';
    const hasExplicitOrder =
      typeof obj.order === 'number' && Number.isFinite(obj.order);

    if (!name) {
      errors.push({
        row: rowNum,
        section: 'topics',
        message: 'Missing required topic "name" field.',
      });
      continue;
    }

    const explicitKey =
      typeof obj.key === 'string' && obj.key.trim()
        ? slugifyKey(obj.key.trim(), 'topic')
        : null;

    // Match existing topic by explicit key first, then case-insensitive name
    const existing =
      (explicitKey ? topicByKey.get(explicitKey.toLowerCase()) : undefined) ??
      topicByNameLower.get(name.toLowerCase());

    const key = existing
      ? existing.key
      : explicitKey ?? ensureUniqueKey(slugifyKey(name, 'topic'), reservedTopicKeys);

    if (usedPayloadTopicKeys.has(key.toLowerCase())) {
      errors.push({
        row: rowNum,
        section: 'topics',
        key,
        message: `Duplicate topic key "${key}" inside the import payload.`,
      });
      continue;
    }
    usedPayloadTopicKeys.add(key.toLowerCase());
    reservedTopicKeys.add(key.toLowerCase());

    if (mode === 'replace_topic' && targetTopic && existing?.id !== targetTopic.id) {
      errors.push({
        row: rowNum,
        section: 'topics',
        key,
        message: `Topic "${name}" does not match selected topic "${targetTopic.name}".`,
      });
      continue;
    }

    const effectiveOrder = hasExplicitOrder
      ? (obj.order as number)
      : existing
        ? existing.order
        : nextTopicBaseOrder + newTopics.length;

    const effectiveDescription =
      existing && !hasDescription ? existing.description : description;

    const row: NormalizedTopicRow = {
      key,
      name,
      description: effectiveDescription,
      order: effectiveOrder,
      hasExplicitOrder,
    };

    payloadTopicByKey.set(key.toLowerCase(), row);
    payloadTopicByNameLower.set(name.toLowerCase(), row);

    if (!existing) {
      newTopics.push(row);
    } else {
      const changes: string[] = [];
      if (existing.name !== row.name) changes.push('name');
      if (existing.description !== row.description) changes.push('description');
      if (existing.order !== row.order) changes.push('order');

      if (changes.length > 0) {
        topicsToUpdate.push({ row, existing, changes });
      } else {
        topicsToUnchanged.push(row);
      }
    }
  }

  // 2) Parse & validate questions[]
  const existingQuestionByKey = new Map<string, Question>();
  const existingQuestionById = new Map<string, Question>();
  for (const q of existingQuestions) {
    existingQuestionByKey.set(q.key, q);
    existingQuestionById.set(q.id, q);
  }

  const usedPayloadKeys = new Set<string>();
  const reservedKeys = new Set(existingQuestions.map((q) => q.key));
  const normalizedRows: NormalizedImportRow[] = [];

  for (let i = 0; i < items.length; i += 1) {
    const rowNum = i + 1;
    const rawItem = items[i];
    if (!rawItem || typeof rawItem !== 'object') {
      errors.push({
        row: rowNum,
        section: 'questions',
        message: 'Each item must be a JSON object.',
      });
      continue;
    }

    const obj = rawItem as Record<string, unknown>;
    const text = typeof obj.text === 'string' ? obj.text.trim() : '';
    const notes = typeof obj.notes === 'string' ? obj.notes.trim() : '';
    const level = normalizeLevel(obj.level);
    const rawTopic =
      typeof obj.topic === 'string' && obj.topic.trim()
        ? obj.topic.trim()
        : mode === 'replace_topic' && targetTopic
          ? targetTopic.name
          : '';

    if (!text) {
      errors.push({
        row: rowNum,
        section: 'questions',
        message: 'Missing required "text" field.',
      });
    }
    if (!level) {
      errors.push({
        row: rowNum,
        section: 'questions',
        message: 'Field "level" must be Basic, Intermediate, or Advanced.',
      });
    }
    if (!rawTopic) {
      errors.push({
        row: rowNum,
        section: 'questions',
        message: 'Missing required "topic" field.',
      });
    }

    let key: string;
    if (typeof obj.key === 'string' && obj.key.trim()) {
      key = obj.key.trim();
    } else if (text) {
      const topicPrefix = slugifyKey(rawTopic || 'q', 'q').slice(0, 16);
      const base = `${topicPrefix}-${slugifyKey(text, 'q').slice(0, 32)}`;
      key = ensureUniqueKey(base, reservedKeys);
    } else {
      key = `row-${rowNum}`;
    }

    if (usedPayloadKeys.has(key)) {
      errors.push({
        row: rowNum,
        section: 'questions',
        key,
        message: `Duplicate key "${key}" inside the import payload.`,
      });
      continue;
    }
    usedPayloadKeys.add(key);
    reservedKeys.add(key);

    if (!text || !level || !rawTopic) {
      continue;
    }

    const matchedPayloadTopic =
      payloadTopicByKey.get(rawTopic.toLowerCase()) ??
      payloadTopicByNameLower.get(rawTopic.toLowerCase());
    const matchedExistingTopic =
      topicByKey.get(rawTopic.toLowerCase()) ??
      topicByNameLower.get(rawTopic.toLowerCase());

    const resolvedTopicKey =
      matchedPayloadTopic?.key ??
      matchedExistingTopic?.key ??
      slugifyKey(rawTopic, 'topic');
    const resolvedTopicName =
      matchedPayloadTopic?.name ?? matchedExistingTopic?.name ?? rawTopic;

    if (mode === 'replace_topic' && targetTopic) {
      const isTarget =
        resolvedTopicKey.toLowerCase() === targetTopic.key.toLowerCase() ||
        rawTopic.toLowerCase() === targetTopic.name.toLowerCase() ||
        rawTopic.toLowerCase() === targetTopic.key.toLowerCase();
      if (!isTarget) {
        errors.push({
          row: rowNum,
          section: 'questions',
          key,
          message: `Topic "${rawTopic}" does not match selected topic "${targetTopic.name}".`,
        });
        continue;
      }
    }

    const parentKey =
      typeof obj.parentKey === 'string' && obj.parentKey.trim()
        ? obj.parentKey.trim()
        : null;

    if (parentKey === key) {
      errors.push({
        row: rowNum,
        section: 'questions',
        key,
        message: `Question "${key}" cannot be its own parent.`,
      });
      continue;
    }

    const hasExplicitOrder =
      typeof obj.order === 'number' && Number.isFinite(obj.order);
    const order = hasExplicitOrder ? (obj.order as number) : i;

    normalizedRows.push({
      row: rowNum,
      key,
      topicName: resolvedTopicName,
      topicKey: resolvedTopicKey,
      level,
      text,
      notes,
      parentKey,
      order,
      hasExplicitOrder,
    });
  }

  // Validate parentKey references and cross-topic constraints
  const payloadRowByKey = new Map<string, NormalizedImportRow>();
  for (const r of normalizedRows) {
    payloadRowByKey.set(r.key, r);
  }

  for (const r of normalizedRows) {
    if (!r.parentKey) continue;
    const parentInPayload = payloadRowByKey.get(r.parentKey);
    const parentInDb =
      mode === 'upsert' ? existingQuestionByKey.get(r.parentKey) : undefined;

    if (!parentInPayload && !parentInDb) {
      errors.push({
        row: r.row,
        section: 'questions',
        key: r.key,
        message: `Unknown parentKey "${r.parentKey}".`,
      });
      continue;
    }

    const parentTopicKey = parentInPayload
      ? parentInPayload.topicKey
      : existingTopics.find((t) => t.id === parentInDb?.topicId)?.key;

    if (parentTopicKey && parentTopicKey !== r.topicKey) {
      errors.push({
        row: r.row,
        section: 'questions',
        key: r.key,
        message: `Parent "${r.parentKey}" belongs to a different topic.`,
      });
    }
  }

  // Cycle detection inside payload (and combined with existing DB graph on upsert)
  const combinedRows = [...normalizedRows];
  if (mode === 'upsert') {
    for (const q of existingQuestions) {
      if (payloadRowByKey.has(q.key)) continue;
      const parentKey = q.parentId
        ? existingQuestionById.get(q.parentId)?.key ?? null
        : null;
      const topic = existingTopics.find((t) => t.id === q.topicId);
      combinedRows.push({
        row: 0,
        key: q.key,
        topicName: topic?.name ?? '',
        topicKey: topic?.key ?? '',
        level: q.level,
        text: q.text,
        notes: q.notes,
        parentKey,
        order: q.order,
        hasExplicitOrder: true,
      });
    }
  }

  const cycleKeys = detectPayloadCycles(combinedRows);
  if (cycleKeys.length > 0) {
    errors.push({
      row: 0,
      section: 'questions',
      message: `Circular parent relationship detected involving: ${cycleKeys.join(', ')}.`,
    });
  }

  // Auto-add any new topics referenced by questions (not already listed in explicit topics[])
  for (const r of normalizedRows) {
    const keyLower = r.topicKey.toLowerCase();
    if (
      !topicByKey.has(keyLower) &&
      !payloadTopicByKey.has(keyLower) &&
      !newTopics.some((t) => t.key.toLowerCase() === keyLower)
    ) {
      const autoRow: NormalizedTopicRow = {
        key: r.topicKey,
        name: r.topicName,
        description: '',
        order: nextTopicBaseOrder + newTopics.length,
        hasExplicitOrder: false,
      };
      newTopics.push(autoRow);
      payloadTopicByKey.set(keyLower, autoRow);
    }
  }

  // Compute question diff
  const toAdd: NormalizedImportRow[] = [];
  const toUpdate: BulkImportPreview['toUpdate'] = [];
  const toUnchanged: NormalizedImportRow[] = [];

  for (const r of normalizedRows) {
    const existing = existingQuestionByKey.get(r.key);
    const inReplaceScope =
      mode === 'replace_all' ||
      (mode === 'replace_topic' && existing?.topicId === targetTopicId);

    if (!existing) {
      toAdd.push(r);
      continue;
    }

    if (mode !== 'upsert' && !inReplaceScope) {
      errors.push({
        row: r.row,
        section: 'questions',
        key: r.key,
        message: `Key "${r.key}" already exists in another topic.`,
      });
      continue;
    }

    const existingTopic = existingTopics.find((t) => t.id === existing.topicId);
    const existingParentKey = existing.parentId
      ? existingQuestionById.get(existing.parentId)?.key ?? null
      : null;
    const effectiveOrder = r.hasExplicitOrder ? r.order : existing.order;

    const changes: string[] = [];
    if (existingTopic?.key !== r.topicKey) changes.push('topic');
    if (existing.level !== r.level) changes.push('level');
    if (existing.text !== r.text) changes.push('text');
    if (existing.notes !== r.notes) changes.push('notes');
    if (existingParentKey !== r.parentKey) changes.push('parent');
    if (existing.order !== effectiveOrder) changes.push('order');

    if (changes.length > 0) {
      toUpdate.push({
        row: { ...r, order: effectiveOrder },
        existing,
        changes,
      });
    } else {
      toUnchanged.push({ ...r, order: effectiveOrder });
    }
  }

  let toDelete: Question[] = [];
  if (mode === 'replace_all') {
    toDelete = existingQuestions.filter((q) => !payloadRowByKey.has(q.key));
  } else if (mode === 'replace_topic' && targetTopicId) {
    toDelete = existingQuestions.filter(
      (q) => q.topicId === targetTopicId && !payloadRowByKey.has(q.key),
    );
  }

  const hasErrors = errors.length > 0;
  const hasChanges =
    newTopics.length > 0 ||
    topicsToUpdate.length > 0 ||
    toAdd.length > 0 ||
    toUpdate.length > 0 ||
    toDelete.length > 0;

  return {
    mode,
    targetTopicId,
    parseError: null,
    errors,
    newTopics,
    topicsToUpdate,
    topicsToUnchanged,
    toAdd,
    toUpdate,
    toUnchanged,
    toDelete,
    hasErrors,
    canApply: !hasErrors && hasChanges,
  };
}

export async function applyBulkImport(preview: BulkImportPreview): Promise<{
  topicsCreated: number;
  topicsUpdated: number;
  added: number;
  updated: number;
  deleted: number;
}> {
  if (!preview.canApply) {
    throw new Error('Cannot apply import preview with errors or no changes.');
  }

  const now = new Date().toISOString();

  return db.transaction('rw', [db.topics, db.questions], async () => {
    const topics = await db.topics.toArray();
    const topicIdByKey = new Map<string, string>();
    for (const t of topics) {
      topicIdByKey.set(t.key, t.id);
    }

    for (const nt of preview.newTopics) {
      if (topicIdByKey.has(nt.key)) continue;
      const newTopic: Topic = {
        id: createId(),
        key: nt.key,
        name: nt.name,
        description: nt.description,
        order: nt.order,
      };
      await db.topics.add(newTopic);
      topicIdByKey.set(nt.key, newTopic.id);
    }

    for (const { row, existing } of preview.topicsToUpdate) {
      await db.topics.put({
        ...existing,
        name: row.name,
        description: row.description,
        order: row.order,
      });
      topicIdByKey.set(existing.key, existing.id);
    }

    if (preview.toDelete.length > 0) {
      await db.questions.bulkDelete(preview.toDelete.map((q) => q.id));
    }

    // Build complete key -> id mapping before resolving parentIds so array order doesn't matter
    const remainingQuestions = await db.questions.toArray();
    const questionIdByKey = new Map<string, string>();
    for (const q of remainingQuestions) {
      questionIdByKey.set(q.key, q.id);
    }

    const toPut: Question[] = [];

    for (const row of preview.toAdd) {
      const id = createId();
      questionIdByKey.set(row.key, id);
      toPut.push({
        id,
        key: row.key,
        topicId: topicIdByKey.get(row.topicKey)!,
        parentId: null, // resolved in second pass below
        level: row.level,
        text: row.text,
        notes: row.notes,
        order: row.order,
        createdAt: now,
        updatedAt: now,
      });
    }

    for (const { row, existing } of preview.toUpdate) {
      questionIdByKey.set(row.key, existing.id);
      toPut.push({
        ...existing,
        topicId: topicIdByKey.get(row.topicKey)!,
        parentId: null, // resolved in second pass below
        level: row.level,
        text: row.text,
        notes: row.notes,
        order: row.order,
        updatedAt: now,
      });
    }

    // Second pass: resolve parentId references cleanly regardless of order
    const rowByKey = new Map<string, NormalizedImportRow>();
    for (const row of preview.toAdd) rowByKey.set(row.key, row);
    for (const { row } of preview.toUpdate) rowByKey.set(row.key, row);

    for (const q of toPut) {
      const row = rowByKey.get(q.key);
      if (row?.parentKey) {
        q.parentId = questionIdByKey.get(row.parentKey) ?? null;
      } else {
        q.parentId = null;
      }
    }

    if (toPut.length > 0) {
      await db.questions.bulkPut(toPut);
    }

    return {
      topicsCreated: preview.newTopics.length,
      topicsUpdated: preview.topicsToUpdate.length,
      added: preview.toAdd.length,
      updated: preview.toUpdate.length,
      deleted: preview.toDelete.length,
    };
  });
}

export function exportQuestionsJson(
  topics: readonly Topic[],
  questions: readonly Question[],
  topicId?: string | null,
  includeTopics = false,
): string {
  const topicById = new Map<string, Topic>();
  for (const t of topics) topicById.set(t.id, t);

  const keyById = new Map<string, string>();
  for (const q of questions) keyById.set(q.id, q.key);

  const filteredTopics = topicId
    ? topics.filter((t) => t.id === topicId)
    : [...topics].sort((a, b) => a.order - b.order);

  const filteredQuestions = topicId
    ? questions.filter((q) => q.topicId === topicId)
    : [...questions];

  filteredQuestions.sort((a, b) => {
    const tA = topicById.get(a.topicId)?.order ?? 0;
    const tB = topicById.get(b.topicId)?.order ?? 0;
    if (tA !== tB) return tA - tB;
    return a.order - b.order;
  });

  const questionPayload: BulkQuestionInput[] = filteredQuestions.map((q) => ({
    key: q.key,
    topic: topicById.get(q.topicId)?.name ?? 'General',
    level: q.level,
    text: q.text,
    notes: q.notes,
    parentKey: q.parentId ? keyById.get(q.parentId) ?? null : null,
    order: q.order,
  }));

  if (!includeTopics) {
    return JSON.stringify(questionPayload, null, 2);
  }

  const topicPayload: BulkTopicInput[] = filteredTopics.map((t) => ({
    key: t.key,
    name: t.name,
    description: t.description,
    order: t.order,
  }));

  return JSON.stringify(
    {
      topics: topicPayload,
      questions: questionPayload,
    },
    null,
    2,
  );
}
