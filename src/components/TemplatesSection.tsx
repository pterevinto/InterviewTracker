import { useEffect, useState } from 'react';
import { createId, db } from '../db/database';
import { QUESTION_LEVELS, type QuestionLevel, type RoleTemplate, type Topic } from '../types';

const BOX =
  'rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950';

export function TemplatesSection() {
  const [templates, setTemplates] = useState<RoleTemplate[]>([]);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [draft, setDraft] = useState<RoleTemplate | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState('');

  async function load() {
    setTemplates(await db.templates.orderBy('name').toArray());
    setTopics(await db.topics.orderBy('order').toArray());
  }

  useEffect(() => {
    void load();
  }, []);

  async function save() {
    if (!draft) return;
    await db.templates.put({ ...draft, name: draft.name.trim() });
    setDraft(null);
    await load();
  }

  async function remove(id: string) {
    await db.templates.delete(id);
    setDraft(null);
    await load();
  }

  function toggleTopic(topicId: string, on: boolean) {
    if (!draft) return;
    const others = draft.topics.filter((t) => t.topicId !== topicId);
    setDraft({ ...draft, topics: on ? [...others, { topicId, level: null }] : others });
  }

  function setLevel(topicId: string, level: QuestionLevel | null) {
    if (!draft) return;
    setDraft({
      ...draft,
      topics: draft.topics.map((t) => (t.topicId === topicId ? { ...t, level } : t)),
    });
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-base font-semibold">Role Templates</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
        Presets of topics and starting levels to choose when creating an interview.
      </p>

      <ul className="mt-3 space-y-1.5">
        {templates.map((template) => (
          <li key={template.id} className="flex items-center gap-3 text-sm">
            <span className="mr-auto">{template.name}</span>
            <button type="button" className="text-indigo-600 dark:text-indigo-400" onClick={() => setDraft(template)}>
              Edit
            </button>
            <button
              type="button"
              className="text-rose-600 dark:text-rose-400"
              onClick={() =>
                confirmDeleteId === template.id
                  ? void remove(template.id)
                  : setConfirmDeleteId(template.id)
              }
            >
              {confirmDeleteId === template.id ? 'Confirm delete' : 'Delete'}
            </button>
          </li>
        ))}
      </ul>

      {draft ? (
        <div className="mt-4 space-y-3">
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="e.g. Junior Frontend"
            aria-label="Template name"
            className={`${BOX} w-full`}
          />
          {topics.length === 0 && <p className="text-sm">Add topics in the Question Bank first.</p>}
          {topics.map((topic) => {
            const chosen = draft.topics.find((t) => t.topicId === topic.id);
            return (
              <div key={topic.id} className="flex items-center gap-2 text-sm">
                <label className="mr-auto flex items-center gap-2">
                  <input type="checkbox" checked={!!chosen} onChange={(e) => toggleTopic(topic.id, e.target.checked)} />
                  {topic.name}
                </label>
                {chosen && (
                  <select
                    value={chosen.level ?? ''}
                    onChange={(e) => setLevel(topic.id, (e.target.value || null) as QuestionLevel | null)}
                    aria-label={`Starting level for ${topic.name}`}
                    className={BOX}
                  >
                    <option value="">Any level</option>
                    {QUESTION_LEVELS.map((level) => (
                      <option key={level}>{level}</option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!draft.name.trim() || draft.topics.length === 0}
              onClick={() => void save()}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            >
              Save template
            </button>
            <button type="button" onClick={() => setDraft(null)} className={BOX}>
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setDraft({ id: createId(), name: '', topics: [] })}
          className={`${BOX} mt-4`}
        >
          New template
        </button>
      )}
    </section>
  );
}
