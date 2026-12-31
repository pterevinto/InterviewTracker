import { describe, expect, it } from 'vitest';
import * as database from '../db/database';
import { loadSampleData } from '../data/sampleData';
import { applyBulkImport, exportQuestionsJson, previewBulkImport } from '../utils/bulkImport';
import { applyMerge, planMerge, readLocalData } from '../utils/backupMerge';
import { interview, question, response, topic } from './fixtures';

const { db } = database;
const rows = (list: unknown) => JSON.stringify(list);

describe('bulk import', () => {
  it('adds new questions, then reports them unchanged on re-import', async () => {
    const json = rows([
      { key: 'p', topic: 'JS', level: 'Basic', text: 'Parent' },
      { key: 'c', topic: 'JS', level: 'Advanced', text: 'Child', parentKey: 'p' },
    ]);
    await applyBulkImport(previewBulkImport(json, [], [], 'upsert'));
    const topics = await db.topics.toArray();
    const questions = await db.questions.toArray();
    expect(questions).toHaveLength(2);
    expect(questions.find((q) => q.key === 'c')?.parentId).toBe(questions.find((q) => q.key === 'p')?.id);
    const again = previewBulkImport(exportQuestionsJson(topics, questions), topics, questions, 'upsert');
    expect(again.toAdd).toHaveLength(0);
    expect(again.toUpdate).toHaveLength(0);
  });

  it('reports bad input', () => {
    expect(previewBulkImport('{', [], [], 'upsert').parseError).toBeTruthy();
    const orphan = rows([{ key: 'c', topic: 'JS', level: 'Basic', text: 'x', parentKey: 'missing' }]);
    expect(previewBulkImport(orphan, [], [], 'upsert').errors.length).toBeGreaterThan(0);
  });
});

describe('database', () => {
  it('round-trips a full backup and clears data', async () => {
    await db.topics.add(topic('t1'));
    await db.templates.add({ id: 'x', name: 'Junior', topics: [] });
    const payload = await database.buildBackupPayload();
    expect(database.validateBackupPayload(payload).error).toBeNull();
    await database.clearAllData();
    expect(await db.topics.count()).toBe(0);
    await database.restoreFullBackup(payload);
    expect(await db.topics.count()).toBe(1);
    expect(await db.templates.count()).toBe(1);
  });

  it('rejects unrecognized backups', () => {
    expect(database.validateBackupPayload({ app: 'other' }).payload).toBeNull();
  });

  it('loads sample data only once', async () => {
    expect((await loadSampleData()).added).toBeGreaterThan(0);
    expect((await loadSampleData()).added).toBe(0);
  });
});

describe('backup merge', () => {
  it('matches by key, remaps ids and respects the conflict choice', async () => {
    await db.topics.add(topic('t1', { key: 'js' }));
    await db.questions.add(question('q1', { key: 'a', text: 'mine' }));
    await db.interviews.add(interview());
    await db.responses.add(response('q1', 2));
    const data = {
      topics: [topic('T', { key: 'js', name: 'T1' })],
      questions: [question('Q', { key: 'a', topicId: 'T', text: 'theirs' })],
      interviews: [],
      responses: [response('Q', 5, { id: 'other', topicIdSnapshot: 'T' })],
      settings: await database.getOrInitSettings(),
    };
    const options = { bank: true, interviews: true, conflicts: 'mine' as const };
    expect(planMerge(await readLocalData(), data, options).writes.questions).toHaveLength(0);
    await applyMerge(data, { ...options, conflicts: 'backup' });
    expect((await db.questions.get('q1'))?.text).toBe('theirs');
    expect(await db.responses.toArray()).toMatchObject([{ id: 'r-q1', score: 5 }]);
  });
});
