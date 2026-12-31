# InterviewTracker — Plan & Progress

> Browser-only web app for tracking technical/structured interviews across topics, with conditional sub-questions, difficulty levels, JSON bulk import/export, interviewee notes, light/dark mode, and shareable topic-summary reports. Designed to deploy cleanly on **GitHub Pages** as a static site.

## Current Status

- **Phase**: v1 Complete — all 7 steps verified, `README.md` added
- **Last completed**: Step 7 — Full typecheck, production build, `dist/` GitHub Pages check, domain tests, and `README.md`
- **Next up**: Ready to use / push to GitHub Pages (or pick items from Future Roadmap)

---

## 1. Tech Stack & Hosting

- **Framework**: React + Vite + TypeScript
- **Styling**: Tailwind CSS (`dark:` class-based theme + `@media print` light-mode PDF layout) + `lucide-react` icons
- **Routing**: `HashRouter` (`/#/interviews`, `/#/questions`, `/#/interviews/:id/report`, etc.) so deep links and refreshes never 404 on GitHub Pages
- **Persistence**: IndexedDB via `dexie` (structured local storage with schema versioning and transactions; no backend server)
- **Backup / Portability**: Full JSON backup & restore + question-bank JSON import/export
- **GitHub Pages setup**:
  - Vite `base: './'` so assets resolve under both `/<repo-name>/` and custom domains
  - `.github/workflows/deploy.yml` using `actions/upload-pages-artifact` + `actions/deploy-pages`
- **Privacy note (public repo)**: Only static app code lives in GitHub. All topics, questions, notes, and candidate interview data stay strictly in each user's local browser IndexedDB. Built-in sample data will be purely generic.

---

## 2. Requirements Checklist

### In Scope (v1)
- [x] Track interview responses across multiple topics
- [x] Topics CRUD (name, description, order)
- [x] Questions CRUD (prompt, topic, level, notes, parent question, order)
- [x] Question **level**: `Basic` | `Intermediate` | `Advanced`
- [x] Question **notes**: details, expected answer, follow-up hints
- [x] **Conditional sub-questions** with **unlimited nesting**:
  - Unlocked/shown when parent question is scored **≥ 3**
  - If a parent score is later lowered **< 3**, hide and exclude its descendants from the report **while keeping saved responses** (with a clear warning); restoring the parent to ≥ 3 reveals and re-includes them
- [x] Not every question needs to be asked in an interview
- [x] Score asked questions on a **1–5** scale
- [x] **Bulk JSON import & export** for mass adding/editing questions:
  - Upload a `.json` file **or** paste JSON into a large textarea
  - Modes: **Upsert by stable `key`** (default), **Replace selected topic**, or **Replace all**
  - **Dry-run preview** showing Add / Update / Unchanged / Delete / Errors before applying
  - Validates missing fields, duplicate keys, unknown parent keys, and circular parent references
- [x] **Interviewee notes** on each interview:
  - Attitude, communication style & general notes
  - Questions the candidate asked
- [x] Optional collapsed candidate response note per asked question *(default assumption — adjustable)*
- [x] **Interviewee Report**:
  - Summary of correct answers per topic (counting only **asked & active** questions)
  - Configurable **"correct" threshold** in Settings (default **`3`**)
  - Level breakdown (`Basic` / `Intermediate` / `Advanced`) and average score
  - Warning note if any scored sub-questions are hidden under a `< 3` parent
  - Expected-answer `notes` excluded from exported reports by default, with a toggle to include them *(default assumption — adjustable)*
  - **Copyable Markdown** summary
  - **Print / Save as PDF** layout (`@media print` always renders light mode)
- [x] **Light / Dark mode** (System / Light / Dark toggle, respects `prefers-color-scheme`, persisted locally)
- [x] **Last-backup reminder badge** (shows e.g. *"Last backup: 12 days ago"* or *"Never backed up"* with a one-click Download Backup button)
- [x] **Configurable 1–5 scoring rubric legend** (editable in Settings, compact hint/popover during live interviews, optional toggle on the report)
- [x] **Final recommendation / verdict pill** per interview (`Pending` | `Strong Hire` | `Hire` | `Leaning No` | `No Hire`) shown on Interviews list & report header
- [x] **Live interview timer** (start/pause/reset stopwatch in the live interview header, with optional target duration e.g. 45m / 60m)
- [x] **Keyboard shortcuts in Live Interview** (`1`–`5` to score focused question, `0`/`Backspace` to clear, `J`/`K` or arrow keys to move between questions; ignored while typing in inputs/textareas)
- [x] Optional **"Load sample data"** button in Settings / empty state (starts clean instead of forcing dummy data)
- [x] Store `answeredAt` / `updatedAt` timestamps on responses and keep tree-eligibility helpers modular to support future adaptive suggestions

### Out of Scope (v1)
- Backend server / cloud sync / multi-user authentication
- Everything listed under [Future Roadmap](#6-future-roadmap) below

---

## 3. Data Model (IndexedDB via Dexie)

### `topics`
- `id` (UUID, PK)
- `key` (unique slug, e.g. `react-hooks`)
- `name` (string)
- `description` (string, optional)
- `order` (number)

### `questions`
- `id` (UUID, PK)
- `key` (unique stable string used for JSON upserts; auto-generated if omitted)
- `topicId` (FK → `topics.id`)
- `parentId` (`string | null`, FK → `questions.id`, supports unlimited nesting)
- `level` (`'Basic' | 'Intermediate' | 'Advanced'`)
- `text` (string)
- `notes` (string — details / expected answer / follow-up hints)
- `order` (number)
- `createdAt` (ISO string)
- `updatedAt` (ISO string)

### `interviews`
- `id` (UUID, PK)
- `candidateName` (string)
- `role` (string, optional)
- `interviewer` (string, optional)
- `date` (ISO date string)
- `status` (`'in_progress' | 'completed'`)
- `verdict` (`'pending' | 'strong_hire' | 'hire' | 'leaning_no' | 'no_hire'`, default `'pending'`)
- `candidateNotes` (string — attitude, communication style, general impression)
- `candidateQuestions` (string — questions asked by the candidate)
- `elapsedSeconds` (number, default `0` — persisted live interview timer)
- `targetDurationMinutes` (`number | null`, optional e.g. `45` or `60`)
- `createdAt` (ISO string)
- `updatedAt` (ISO string)

### `responses`
One record per asked/scored question in an interview (unasked questions have no row):
- `id` (UUID, PK)
- `interviewId` (FK → `interviews.id`)
- `questionId` (FK → `questions.id`)
- `score` (`1 | 2 | 3 | 4 | 5`)
- `note` (string, optional — candidate-specific note for this question)
- `answeredAt` (ISO string — first scored)
- `updatedAt` (ISO string — last modified)
- **Snapshot fields** (preserve historical reports even if questions are edited/deleted later):
  - `questionTextSnapshot`
  - `questionNotesSnapshot`
  - `topicIdSnapshot`
  - `topicNameSnapshot`
  - `levelSnapshot`
  - `parentIdSnapshot`

### `settings`
- `id` (`'app'`, singleton PK)
- `correctThreshold` (`1 | 2 | 3 | 4 | 5`, default `3`)
- `theme` (`'system' | 'light' | 'dark'`, default `'system'`)
- `lastBackupAt` (`string | null`, ISO timestamp — powers the backup reminder badge)
- `rubric` (`Record<1 | 2 | 3 | 4 | 5, string>` — editable 1–5 definitions with sensible defaults)

---

## 4. Views & Features

1. **Interviews (Home — `/#/`)**
   - List of interviews with candidate name, role, date, status, **verdict pill**, asked count, and pass rate
   - Search & filter by name, role, status, verdict
   - Actions: New Interview, Continue, View Report, Delete
2. **Question Bank (`/#/questions`)**
   - Topic list/sidebar with CRUD, ordering, and question counts
   - Indented recursive question tree per topic showing level badge, notes toggle/preview, and child count
   - Search and filter by `level`
   - Create/edit modal with parent selector (prevents circular references) + quick "Add sub-question" button on any question
   - **Bulk Import / Export panel**:
     - Export JSON (all questions or single topic) + copy to clipboard
     - Import via `.json` file upload or large pasted textarea
     - Mode toggle: Upsert by `key` | Replace selected topic | Replace all
     - Dry-run preview table & diff summary (Add / Update / Unchanged / Delete / Errors) before applying
3. **Live Interview Runner (`/#/interviews/:id`)**
   - Header with candidate metadata, status toggle, **verdict selector**, **live interview timer** (start/pause/reset + optional target duration), live asked/correct counters, **1–5 rubric legend popover**, and topic switcher
   - Filter by topic/level + toggle to show/hide unasked questions
   - Expandable **Interviewee Notes** panel (Attitude/Communication/General + Questions They Asked)
   - Question cards with prompt, level badge, collapsible expected-answer `notes`, **1–5** score buttons + clear ("mark unasked"), and optional collapsed candidate note
   - **Keyboard shortcuts**: `J`/`K` or `↑`/`↓` to navigate visible questions, `1`–`5` to score, `0`/`Backspace` to clear (disabled while typing inside text fields)
   - Dynamic recursive sub-questions: hidden until parent is scored `>= 3`; inline warning banner if a parent with scored descendants drops `< 3`
4. **Interviewee Report (`/#/interviews/:id/report`)**
   - Counts only asked & active questions (excludes unasked and descendants under `< 3` parents)
   - Displays **verdict pill**, active `correctThreshold` badge, and warning if hidden sub-question responses exist
   - Per-topic summary: Correct / Asked (`%`), progress bar, average score (`1–5`), breakdown by `level`, and score distribution
   - Interviewee Notes section (shown if non-empty; toggleable for export)
   - Toggle to include/exclude expected-answer question `notes` (default: excluded) and **1–5 rubric legend**
   - Tree-indented question-by-question breakdown
   - **Copy Markdown** + **Print / Save as PDF**
5. **Settings & Backup (`/#/settings`)**
   - Theme selector (System / Light / Dark)
   - Configurable **correct answer threshold** (default `3`)
   - Editable **1–5 scoring rubric legend**
   - **Last-backup reminder badge** + one-click **Download Backup** (and basic full JSON restore)
   - "Load sample data" button (generic non-sensitive sample topics & nested questions)
   - Clear all data option (with confirmation)

---

## 5. JSON Bulk Import Format

Accepts either a top-level array `[...]` or `{ "questions": [...] }`. Missing topics are created automatically, `key` is auto-generated if omitted for new questions, and parent ordering is resolved regardless of array order.

```json
[
  {
    "key": "js-closures",
    "topic": "JavaScript",
    "level": "Basic",
    "text": "What is a closure?",
    "notes": "Expect mention of lexical scope and retaining access to outer variables.",
    "parentKey": null
  },
  {
    "key": "js-closures-memory",
    "topic": "JavaScript",
    "level": "Intermediate",
    "text": "How can closures cause memory leaks?",
    "notes": "Unintended references keeping large objects alive in event listeners or timers.",
    "parentKey": "js-closures"
  }
]
```

---

## 6. Future Roadmap

### Adaptive Next-Question Suggestions *(design only — not in v1)*
Goal: suggest the top 1–3 most appropriate unasked questions in the current topic based on how the candidate is performing so far, using deterministic client-side rules (no AI or backend needed):

1. **Eligible pool**: Unasked questions in the current topic whose ancestors are all unlocked (scored `>= 3`, or root question).
2. **Ability band estimation**: Weighted average of active scores in the topic (optionally weighting recent `answeredAt` responses and higher `level` questions slightly more):
   - `< 2.5` → drop one level / confirm `Basic` fundamentals
   - `2.5` to `< 4.0` → stay at current level or step up gently (`Basic → Intermediate`)
   - `>= 4.0` → step up (`Intermediate → Advanced`) and favor deep-dive follow-ups
3. **Ranking signals** (with short "Why suggested" labels):
   - **Flow boost**: Unlocked direct sub-questions of a just-answered `>= 3` question
   - **Level match**: Closest `level` to the estimated target level
   - **Optional diversity boost**: Slightly favor untouched branches when several questions in one branch were already asked
   - **Exhaustion cue**: Prompt switching to an untested topic when capped out or struggling consistently
4. **Possible future schema additions**: sub-skill tags, estimated duration per question.
5. **v1 hooks kept ready**: `responses.answeredAt` / `responses.updatedAt` timestamps and pure, modular tree-eligibility helpers so `suggestNextQuestions()` can be added later without refactoring.

### Other Planned Future Features
- **Role / Interview Templates**: Save presets (e.g., *Junior Frontend*, *Senior Backend*) selecting relevant topics and optional target levels so new interviews stay focused.
- **Side-by-Side Candidate Comparison**: Select 2–4 interviews and compare per-topic `% correct`, average score, and verdict in a compact matrix.
- **AI Recruiter-Summary Prompt Generator**: Add a *"Copy AI Summary Prompt"* button (with word/token estimate) alongside Copy Markdown in the report, packaging active scores, notes, and verdict into a ready-to-paste prompt for any LLM (inspired by `bunlongheng/score-card`).
- **Archive Questions (Soft Hide)**: Mark outdated questions as `archived` so they stay out of new interviews while keeping keys and historical references intact.
- **Enhanced Backup Import**: Upgrade backup import beyond basic full restore to support dry-run diff preview, conflict resolution, and selective merge (e.g., import interviews without overwriting your current question bank).
- **Public Community Question Bank Repo & One-Click Import**: Maintain a separate/public GitHub repo (or curated JSON packs folder) with open topic question sets anyone can browse, plus an easy **Import from Community Bank** button (and/or `?pack=<url>` link support) directly inside the app.

---

## 7. Implementation Checklist

- [x] **Step 1 — Scaffold project**
  - Vite + React + TypeScript + Tailwind CSS + `react-router-dom` (`HashRouter`) + `dexie` + `lucide-react`
  - Configure Vite `base: './'`, `@media print` CSS, `.gitignore`, `public/.nojekyll`, and `.github/workflows/deploy.yml`
- [x] **Step 2 — Data layer & domain helpers**
  - Types, Dexie DB schema, settings/theme helpers
  - Recursive tree utilities (tree building, cycle detection, unlock/active-node evaluation, hidden descendant detection)
  - Report aggregation (topic summary, level breakdown, overall stats) & Markdown exporter
  - Bulk JSON parser, validator, cycle checker, and dry-run diff builder
  - Generic sample dataset generator
- [x] **Step 3 — App shell, Theme & Settings**
  - Persistent layout & header with Light/Dark/System toggle and **Last-backup reminder badge** + quick Download Backup
  - Settings page (correct threshold, **editable 1–5 scoring rubric legend**, full backup/restore, load sample data, reset)
- [x] **Step 4 — Question Bank CRUD & Bulk JSON Import/Export**
  - Topic CRUD sidebar
  - Nested question tree view, level/search filters, add/edit/delete modal, quick add sub-question
  - Bulk JSON import/export panel with file upload, textarea paste, mode toggle, and dry-run preview
- [x] **Step 5 — Interviews & Live Interview Runner**
  - Interviews home list (with **verdict pill** & filter), create/edit/delete interview
  - Live runner with topic/level filters, **verdict selector**, **live interview timer**, **1–5 rubric legend popover**, Interviewee Notes panel, 1–5 scoring, optional per-question note, snapshot saving
  - **Keyboard shortcuts** (`J`/`K`/arrows, `1`–`5`, `0`/`Backspace`)
  - Dynamic recursive sub-question unlock (`>= 3`) + hidden-descendant warning (`< 3`)
- [x] **Step 6 — Interviewee Report**
  - On-screen summary per topic, **verdict pill**, level breakdown, score distribution, hidden-response banner, Interviewee Notes section
  - Toggles for expected-answer notes, interviewee notes, and **1–5 rubric legend**
  - Copy Markdown + Print / Save as PDF styling
- [x] **Step 7 — Verification**
  - `npm run typecheck` & `npm run build` passed
  - Verified deep nesting, lowering parent `< 3` and raising back `>= 3`
  - Verified JSON bulk import (add, update, replace mode, topics-only/combined, cycle & missing-parent errors)
  - Verified report threshold changes, Markdown output, dark mode config, and print CSS
  - Verified relative `./assets/...` paths, `dist/.nojekyll`, `HashRouter`, and `.github/workflows/deploy.yml` for GitHub Pages
  - Added `README.md`
