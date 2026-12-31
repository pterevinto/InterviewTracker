import Dexie, { type EntityTable } from 'dexie';
import {
  DEFAULT_RUBRIC,
  DEFAULT_SETTINGS,
  THEME_STORAGE_KEY,
  type AppSettings,
  type BackupPayload,
  type Interview,
  type InterviewResponse,
  type Question,
  type RoleTemplate,
  type Topic,
} from '../types';

export class InterviewTrackerDB extends Dexie {
  topics!: EntityTable<Topic, 'id'>;
  questions!: EntityTable<Question, 'id'>;
  interviews!: EntityTable<Interview, 'id'>;
  responses!: EntityTable<InterviewResponse, 'id'>;
  settings!: EntityTable<AppSettings, 'id'>;
  templates!: EntityTable<RoleTemplate, 'id'>;

  constructor() {
    super('InterviewTrackerDB');
    this.version(1).stores({
      topics: 'id, &key, order, name',
      questions: 'id, &key, topicId, parentId, level, order',
      interviews: 'id, date, status, verdict, candidateName, updatedAt',
      responses: 'id, &[interviewId+questionId], interviewId, questionId, answeredAt',
      settings: 'id',
    });
    this.version(2).stores({ templates: 'id, name' });
  }
}

export const db = new InterviewTrackerDB();

export function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function slugifyKey(input: string, fallbackPrefix = 'item'): string {
  const base = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || `${fallbackPrefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ensureUniqueKey(
  desired: string,
  existingKeys: ReadonlySet<string>,
): string {
  if (!existingKeys.has(desired)) return desired;
  let counter = 2;
  while (existingKeys.has(`${desired}-${counter}`)) {
    counter += 1;
  }
  return `${desired}-${counter}`;
}

export async function getOrInitSettings(): Promise<AppSettings> {
  const existing = await db.settings.get('app');
  if (existing) {
    return {
      ...DEFAULT_SETTINGS,
      ...existing,
      rubric: { ...DEFAULT_RUBRIC, ...(existing.rubric ?? {}) },
    };
  }
  const initial: AppSettings = {
    ...DEFAULT_SETTINGS,
    rubric: { ...DEFAULT_RUBRIC },
  };
  await db.settings.put(initial);
  return initial;
}

export async function updateSettings(
  patch: Partial<Omit<AppSettings, 'id'>>,
): Promise<AppSettings> {
  const current = await getOrInitSettings();
  const next: AppSettings = {
    ...current,
    ...patch,
    id: 'app',
    rubric: patch.rubric ? { ...current.rubric, ...patch.rubric } : current.rubric,
  };
  await db.settings.put(next);
  if (patch.theme && typeof localStorage !== 'undefined') {
    localStorage.setItem(THEME_STORAGE_KEY, patch.theme);
  }
  return next;
}

export async function buildBackupPayload(): Promise<BackupPayload> {
  const [topics, questions, interviews, responses, settings] = await Promise.all([
    db.topics.orderBy('order').toArray(),
    db.questions.toArray(),
    db.interviews.toArray(),
    db.responses.toArray(),
    getOrInitSettings(),
  ]);

  const exportedAt = new Date().toISOString();
  const updatedSettings = await updateSettings({ lastBackupAt: exportedAt });

  return {
    app: 'InterviewTracker',
    version: 1,
    exportedAt,
    data: {
      topics,
      questions,
      interviews,
      responses,
      settings: updatedSettings ?? settings,
      templates: await db.templates.toArray(),
    },
  };
}

export async function downloadFullBackup(): Promise<BackupPayload> {
  const payload = await buildBackupPayload();
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const dateStamp = payload.exportedAt.slice(0, 10);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `interview-tracker-backup-${dateStamp}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
  return payload;
}

export function validateBackupPayload(raw: unknown): {
  payload: BackupPayload | null;
  error: string | null;
} {
  if (!raw || typeof raw !== 'object') {
    return { payload: null, error: 'Backup file must be a JSON object.' };
  }
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'InterviewTracker' || obj.version !== 1) {
    return {
      payload: null,
      error: 'Unrecognized backup format (expected InterviewTracker version 1).',
    };
  }
  const data = obj.data as Record<string, unknown> | undefined;
  if (
    !data ||
    !Array.isArray(data.topics) ||
    !Array.isArray(data.questions) ||
    !Array.isArray(data.interviews) ||
    !Array.isArray(data.responses)
  ) {
    return {
      payload: null,
      error: 'Backup is missing one or more required data arrays.',
    };
  }
  return { payload: obj as unknown as BackupPayload, error: null };
}

export async function restoreFullBackup(payload: BackupPayload): Promise<void> {
  const { topics, questions, interviews, responses, settings } = payload.data;
  await db.transaction(
    'rw',
    [db.topics, db.questions, db.interviews, db.responses, db.settings, db.templates],
    async () => {
      await Promise.all([
        db.topics.clear(),
        db.questions.clear(),
        db.interviews.clear(),
        db.responses.clear(),
        db.templates.clear(),
      ]);
      if (topics.length) await db.topics.bulkPut(topics);
      if (questions.length) await db.questions.bulkPut(questions);
      if (interviews.length) await db.interviews.bulkPut(interviews);
      if (responses.length) await db.responses.bulkPut(responses);
      if (payload.data.templates?.length) {
        await db.templates.bulkPut(payload.data.templates);
      }

      const mergedSettings: AppSettings = {
        ...DEFAULT_SETTINGS,
        ...(settings ?? {}),
        id: 'app',
        rubric: { ...DEFAULT_RUBRIC, ...(settings?.rubric ?? {}) },
      };
      await db.settings.put(mergedSettings);
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(THEME_STORAGE_KEY, mergedSettings.theme);
      }
    },
  );
}

export async function clearAllData(): Promise<void> {
  const current = await getOrInitSettings();
  await db.transaction(
    'rw',
    [db.topics, db.questions, db.interviews, db.responses, db.settings, db.templates],
    async () => {
      await Promise.all([
        db.topics.clear(),
        db.questions.clear(),
        db.interviews.clear(),
        db.responses.clear(),
        db.templates.clear(),
      ]);
      await db.settings.put({
        ...DEFAULT_SETTINGS,
        theme: current.theme,
        rubric: { ...DEFAULT_RUBRIC },
      });
    },
  );
}
