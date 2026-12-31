import { db } from '../db/database';
import { applyBulkImport, previewBulkImport, type BulkQuestionInput } from '../utils/bulkImport';

const SAMPLE_QUESTIONS: BulkQuestionInput[] = [
  // JavaScript Fundamentals
  {
    key: 'js-closures',
    topic: 'JavaScript Fundamentals',
    level: 'Basic',
    text: 'What is a closure in JavaScript, and give a practical use case.',
    notes:
      'Expect lexical scoping and a function retaining access to outer variables after the outer function returns (e.g., private state, factories, memoization, event handlers).',
    parentKey: null,
    order: 0,
  },
  {
    key: 'js-closures-memory',
    topic: 'JavaScript Fundamentals',
    level: 'Intermediate',
    text: 'How can closures accidentally cause memory leaks in long-lived applications?',
    notes:
      'Holding references to large objects or DOM nodes in event listeners, timers, or caches that are never cleaned up.',
    parentKey: 'js-closures',
    order: 1,
  },
  {
    key: 'js-closures-loop',
    topic: 'JavaScript Fundamentals',
    level: 'Advanced',
    text: 'Explain why classic `var` loops with `setTimeout` behave differently from `let` loops.',
    notes:
      '`var` is function-scoped (single binding shared across callbacks); `let` creates a fresh lexical binding per iteration.',
    parentKey: 'js-closures-memory',
    order: 2,
  },
  {
    key: 'js-event-loop',
    topic: 'JavaScript Fundamentals',
    level: 'Intermediate',
    text: 'Explain the difference between the microtask queue and macrotask queue.',
    notes:
      'Microtasks (Promise `.then`, `queueMicrotask`) run immediately after the current call stack clears, before the next macrotask (`setTimeout`, I/O, rendering).',
    parentKey: null,
    order: 3,
  },
  {
    key: 'js-event-loop-starvation',
    topic: 'JavaScript Fundamentals',
    level: 'Advanced',
    text: 'Can recursive microtasks starve the browser UI? Why?',
    notes:
      'Yes — the event loop drains the entire microtask queue before rendering or processing macrotasks, so infinite microtasks freeze painting and input events.',
    parentKey: 'js-event-loop',
    order: 4,
  },

  // React & Frontend
  {
    key: 'react-keys',
    topic: 'React & Frontend',
    level: 'Basic',
    text: 'Why are stable `key` props important when rendering lists in React?',
    notes:
      'Keys help React reconcile which items changed, moved, or were removed. Using array index fails when reordering or inserting/deleting items with local state.',
    parentKey: null,
    order: 0,
  },
  {
    key: 'react-useeffect',
    topic: 'React & Frontend',
    level: 'Intermediate',
    text: 'What are common pitfalls with `useEffect`, and when should you avoid it?',
    notes:
      'Missing/stale dependencies, missing cleanup (aborts/listeners), unnecessary derived state (compute during render instead), or event-driven logic that belongs in handlers.',
    parentKey: null,
    order: 1,
  },
  {
    key: 'react-useeffect-race',
    topic: 'React & Frontend',
    level: 'Advanced',
    text: 'How do you prevent race conditions when fetching data inside an effect?',
    notes:
      'Use `AbortController` in the cleanup function or a boolean `ignore` flag so out-of-order responses never overwrite newer state.',
    parentKey: 'react-useeffect',
    order: 2,
  },
  {
    key: 'fe-a11y-basics',
    topic: 'React & Frontend',
    level: 'Basic',
    text: 'Name a few essential practices for making a web form accessible.',
    notes:
      'Proper `<label htmlFor>` association, semantic HTML elements, keyboard navigation & visible focus states, clear error text linked via `aria-describedby`.',
    parentKey: null,
    order: 3,
  },

  // System Design
  {
    key: 'sys-caching',
    topic: 'System Design',
    level: 'Basic',
    text: 'Where can caching sit in a typical web application, and what trade-off does it introduce?',
    notes:
      'Browser, CDN, API/app memory, Redis/Memcached, DB query cache. Main trade-off is latency/load reduction vs. cache invalidation and staleness.',
    parentKey: null,
    order: 0,
  },
  {
    key: 'sys-caching-invalidation',
    topic: 'System Design',
    level: 'Intermediate',
    text: 'Compare TTL expiration, write-through, and cache-aside invalidation strategies.',
    notes:
      'Cache-aside: app loads on miss, flexible but risks brief staleness. Write-through: keeps cache fresh on write, higher write latency. TTL: simple bound on staleness.',
    parentKey: 'sys-caching',
    order: 1,
  },
  {
    key: 'sys-caching-stampede',
    topic: 'System Design',
    level: 'Advanced',
    text: 'What is a cache stampede (thundering herd), and how do you mitigate it?',
    notes:
      'Many concurrent requests miss a hot expired key and hit the DB simultaneously. Mitigate with request coalescing/singleflight locks, jittered TTLs, or stale-while-revalidate.',
    parentKey: 'sys-caching-invalidation',
    order: 2,
  },
  {
    key: 'sys-rate-limiting',
    topic: 'System Design',
    level: 'Intermediate',
    text: 'How would you design a basic API rate limiter?',
    notes:
      'Algorithms: fixed window, sliding window log/counter, token bucket, leaky bucket. Distributed enforcement with Redis atomic increments/Lua scripts.',
    parentKey: null,
    order: 3,
  },
];

export async function loadSampleData(): Promise<{
  topicsCreated: number;
  added: number;
  updated: number;
}> {
  const [topics, questions] = await Promise.all([
    db.topics.toArray(),
    db.questions.toArray(),
  ]);

  const preview = previewBulkImport(
    JSON.stringify(SAMPLE_QUESTIONS),
    topics,
    questions,
    'upsert',
  );

  if (preview.hasErrors) {
    throw new Error(preview.errors[0]?.message ?? 'Failed to validate sample data.');
  }
  if (!preview.canApply) {
    return { topicsCreated: 0, added: 0, updated: 0 };
  }

  return applyBulkImport(preview);
}
