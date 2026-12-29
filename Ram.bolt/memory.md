# Project memory

## Product intent & audience

- LifeOS: AI-powered personal life management platform for individual users (personal productivity).
- Modules: planner (daily scheduling), finance, bills, habits, goals, documents (RAG search), assistant, vault.
- Multi-agent architecture (LangGraph-style): intent router dispatches to specialized agents (Planner, Finance, Document Intelligence, Preparation, etc.); replies surface which agent handled the request.
- Supabase as backend (auth + data, per-user private data via row-level security).

## Brand personality & voice

- Polished, production-quality product feel; friendly, helpful in-app messaging (graceful error states, clear notices).

## Visual design & UX direction

- Vite + React + Tailwind; Lucide React icons only (per `.bolt/prompt` conventions).
- Landing page is the entry point with an "Open app" CTA leading to sign up / sign in.
- Never show a blank page — global error boundary with friendly "Something went wrong" screen; graceful degraded states even if backend is unreachable.
- Connection problems surface as a visible yellow banner at the top of the app shell, not popups and not silent empty pages.
- Assistant chat UX: confirm-before-create flows for tasks, reminders, expenses; answers must cite sources or state data absence rather than invent values.
- Predictions on the Insights page are clearly labeled as estimates and show the data/basis behind them; with little history the UI says so honestly instead of inventing numbers.

## Decisions, constraints & rationale

- Frontend↔backend↔database wiring verified end to end against the real Supabase schema (17 tables); all ~11 pages exist.
- CSV export (Settings → Your data): custom date range via From/To pickers, defaulting to current month with validation (start ≤ end); filenames embed the range; full-data JSON export remains unfiltered.
- Documents: saving with text auto-splits into indexed chunks for RAG search; previously saved documents need re-saving to become searchable.
- Assistant capabilities:
  - RAG search does real full-text retrieval over stored document chunks, quoting passages plus source name/category; falls back to matching document names/tags.
  - "Plan my day" builds a real time-blocked schedule from pending tasks: priority ordering, starts at next free half-hour, runs until 10 pm, 15-min buffers, reports fit vs. carry-over.
  - Router avoids double-firing on the same intent; answers come strictly from the user's own records.
- Chat persistence: assistant conversation state restored after refresh — active conversation reopens, pending preparation plans survive and remain approvable/cancellable, half-typed drafts stay in the input. Messages live in the database.
- User-configurable work schedule (Settings → Profile & preferences, saved with profile): work day start, work day end, daily break minutes.
  - Workload verdict (Insights) measures tasks due today against the user's actual working window minus break time instead of a generic 8-hour day; the basis line shows the window and break allowance used; empty fields fall back to daily work hours.
  - Preparation schedules (interview/exam) fit inside the working window — blocks never start before work-day start or run past work-day end; the user's break is inserted after the second focus block (other gaps keep the 15-min buffer); plans that don't fit are trimmed to what fits rather than overflowing. The chat reply states the window and break used. Previously approved plans keep old defaults.
- Predictive intelligence (Insights), learned from the user's own history only:
  - Task delay probability (past on-time rate, estimated time, deadline proximity).
  - Most productive hours (bar ranking of completion times of day).
  - Habit decline/improvement (last 14 days vs. prior two weeks, % change).
  - Daily workload verdict (realistic / tight / overloaded), now schedule-aware.
  - Predicted duration for unestimated tasks from averages of similar past tasks.
- Demo/sample data: DB seeding function + "Load sample data" button in Settings fills an empty account in one click; never mixes into existing records.
- Supabase client initializes lazily/resiliently — never throws at startup when config isn't injected.
- Authentication required for module data; all module data is per-user private. Keep auth secrets out of code/chat history/memory.
- Use `@/` path alias for imports (per `.bolt/prompt`).

## Open questions & assumptions

- Exact styling/theme direction (colors, typography) not yet established by user.
- RAG details: embedding source and storage not yet detailed; current search is full-text over chunks (not vector embeddings).
- Whether seeded demo data should be clearable/removable later (no reset mechanism yet).
- Prediction accuracy thresholds and whether predictions should feed back into "Plan my day" scheduling are undecided.
- "Plan my day" still uses a fixed 10 pm end — whether it should also respect the user's configured working window is unconfirmed.