# <img src="./public/favicon.svg" width="32" height="32" align="absmiddle" alt="InterviewTracker icon" /> InterviewTracker

A lightweight, **browser-only** web app for running structured interviews across topics — with conditional follow-up sub-questions, difficulty levels, bulk JSON import/export, interviewee notes, light/dark mode, and printable/Markdown topic reports.

Designed to host effortlessly on **GitHub Pages** with **zero backend**.

## Privacy (Safe for a Public Repo)

All topics, questions, notes, and candidate interview data are stored strictly in **your browser's local IndexedDB** (`InterviewTrackerDB`). Nothing you enter is ever sent to a server or committed to this repository — the public repo only contains the static app code.

Use **Settings → Backup & Restore** (or the backup badge in the header) to download regular JSON backups. `.gitignore` already excludes `backup*.json` and `interview-export*.json` to help prevent accidental commits.

## Features

- **Question Bank (`/#/questions`)**
  - Topics CRUD with descriptions and reordering
  - **Archive** outdated questions: they and their sub-questions are hidden from interviews (already answered ones stay), with keys and past reports intact
  - Questions CRUD with `Basic` / `Intermediate` / `Advanced` levels and **expected-answer notes**
  - **Unlimited nested conditional sub-questions** unlocked when a parent is scored **≥ 3**
  - **Bulk JSON Import / Export** (file upload or pasted textarea, upsert by `key` or replace topic/all, dry-run diff preview, cycle & parent validation) — supports both questions and topics metadata
- **Interviews (`/#/`) & Live Interview Runner (`/#/interviews/:id`)**
  - Not every question needs to be asked — score only what you ask on a **1–5** scale
  - **Suggested next questions**: up to three unasked questions in the current topic, chosen by client-side rules from the candidate’s scores, with a short reason for each and a cue to switch topics
  - **Show: All | Answered | Unanswered** filter (parents stay visible when a follow-up matches)
  - On wide screens, the interview header and suggestions sit in a side column that scrolls separately from the questions
  - Dynamic follow-up unlocking (`≥ 3`); lowering a parent score **< 3** hides and excludes its descendants from the report while **preserving saved responses** (with a clear warning)
  - Optional **candidate note** per asked question (collapsed by default)
  - **Interviewee Notes** panel (*Attitude, Communication & General Notes* + *Questions They Asked*)
  - **Live interview timer** (start/pause/reset with optional target duration)
  - **Verdict selector** (`Pending`, `Strong Hire`, `Hire`, `Leaning No`, `No Hire`)
  - **1–5 rubric legend popover** (customizable in Settings)
  - Snapshot fields saved on responses so later question edits/deletions don't alter past reports
- **Candidate Comparison (`/#/compare`)**
  - Tick 2–4 interviews on the Interviews page to see verdict, overall and per-topic % correct and average score side by side
- **Interviewee Report (`/#/interviews/:id/report`)**
  - Per-topic summary of active **correct / asked** (`%`), average score, level breakdown, and 1–5 score distribution
  - Uses the configurable **correct threshold** from Settings (default `≥ 3`)
  - Toggles for interviewee notes, expected-answer notes, and rubric legend
  - **Copy AI Summary Prompt** (with word and estimated token count) to paste into any LLM. The app sends nothing itself; the prompt includes candidate details and notes, so check before sharing
  - **Preview / Copy Markdown** and **Print / Save PDF** (`@media print` always renders light mode)
- **Settings & Backup (`/#/settings`)**
  - **Role templates** (e.g. *Junior Frontend*): pick topics and an optional starting level per topic, then choose the template when creating an interview. The live interview shows those topics (others can be revealed), and suggestions start at the chosen level. Templates are included in backups
  - Light / Dark / System theme toggle
  - Configurable correct-answer threshold & editable 1–5 scoring rubric
  - Last-backup reminder badge & full JSON backup/restore
  - **Merge from backup**: preview new/conflicting/unchanged counts, choose question bank and/or interviews, and keep yours or use the backup on conflicts. Merging never deletes
  - Generic **Load Sample Data** button (3 topics, 13 questions with 2–3 level nested sub-questions)

## Testing

Unit and page tests use Vitest, jsdom and an in-memory IndexedDB (`src/test/`).

- `npm test`: run once
- `npm run test:watch`: rerun on changes
- `npm run coverage`: coverage report
- `npm run build`: runs the tests, then typechecks and builds, so a failing test stops the GitHub Pages deploy

## Keyboard Shortcuts (Live Interview)

| Key | Action |
| --- | --- |
| `J` / `↓` | Focus next visible question |
| `K` / `↑` | Focus previous visible question |
| `1` – `5` | Score focused question |
| `0` / `Backspace` | Clear score (mark as not asked) |

*(Shortcuts are automatically disabled while typing in text inputs or textareas.)*

## Bulk JSON Import Format

The importer accepts:
- `{ "topics": [...], "questions": [...] }` *(topics + questions together)*
- `{ "topics": [...] }` *(topics only)*
- `{ "questions": [...] }` or a flat `[...]` questions array *(new topics are auto-created)*

Example:

```json
{
  "topics": [
    {
      "key": "databases",
      "name": "Databases",
      "description": "SQL, indexing, transactions, and data modeling",
      "order": 0
    }
  ],
  "questions": [
    {
      "key": "sql-indexes",
      "topic": "Databases",
      "level": "Basic",
      "text": "What is a database index and why does it speed up reads?",
      "notes": "B-tree / hash lookup avoids full table scans; trade-off is slower writes and extra storage.",
      "parentKey": null
    },
    {
      "key": "sql-composite-index",
      "topic": "Databases",
      "level": "Intermediate",
      "text": "How does column order matter in a composite index?",
      "notes": "Leftmost prefix rule.",
      "parentKey": "sql-indexes"
    }
  ]
}
```

## Local Development

Requires **Node.js LTS** (includes `npm`).

```bash
npm install
npm run dev
```

Other scripts:

```bash
npm run typecheck   # TypeScript type-check only
npm run build       # Type-check + production build into dist/
npm run preview     # Serve dist/ locally to inspect the production build
```

## Deploying to GitHub Pages

This project is pre-configured for GitHub Pages (`HashRouter`, Vite `base: './'`, `public/.nojekyll`, and `.github/workflows/deploy.yml`).

1. Push this repository to GitHub (default branch: `main`).
2. In your repository, go to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **GitHub Actions**.
4. Every push to `main` (or manual trigger in the **Actions** tab) will build and publish `dist/` automatically.

## Tech Stack

- **React 19** + **TypeScript** + **Vite 6**
- **Tailwind CSS v4** (class-based dark mode + print stylesheet)
- **Dexie** (IndexedDB wrapper)
- **React Router** (`HashRouter`)
- **Lucide Icons**

See [PLAN.md](PLAN.md) for the full architecture, progress tracker, and Future Roadmap (public community question packs, etc.).
