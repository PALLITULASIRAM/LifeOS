# LifeOS

**An AI-powered personal life management platform: planning, finance, habits, goals, documents and a multi-agent assistant in one private workspace.**

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind-3-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Auth%20%2B%20PostgreSQL%20%2B%20RLS-3ECF8E?logo=supabase&logoColor=white)

---

## Overview

LifeOS brings the scattered parts of everyday life into a single dashboard: daily tasks, money, bills, habits, goals and important documents. A built-in assistant answers questions and takes actions by routing each request to a specialized agent that works only on the signed-in user's own records.

Design principles:

- **Private by default.** Every table is protected by Row Level Security, so each user can only ever read or write their own rows.
- **Grounded answers.** The assistant computes answers from stored data and quotes document passages with their source. If the data isn't there, it says so instead of inventing figures.
- **You approve every action.** Tasks, reminders and expenses proposed by the assistant are created only after the user confirms.
- **Honest predictions.** Forecasts are learned from the user's own history, show the basis behind each number, and say so plainly when there isn't enough data.

---

## Key Features

| Module | Capabilities |
|---|---|
| **AI Assistant** | Intent router with seven specialized agents, per-reply agent attribution, confirm-before-write actions, and conversations that persist across refreshes |
| **Planner** | Tasks with priority, category, due date and time estimates; "Plan my day" builds a time-blocked schedule with priority ordering and buffers |
| **Preparation Agent** | "Help me prepare for my interview / exam / presentation" inspects existing tasks, builds a revision schedule inside the user's working hours and proposes tasks plus a day-of reminder for approval |
| **Finance** | Income and expense tracking, category budgets, monthly trends and spending breakdown charts |
| **Bills** | Recurring payments and subscriptions with upcoming-due tracking and reminders |
| **Habits and Goals** | Daily habit logging with streaks, goals with milestones and progress tracking |
| **Documents (RAG search)** | Saved documents are split into chunks and indexed with PostgreSQL full-text search; the assistant answers from real passages and cites the source name and category |
| **Insights** | Five history-based predictions (see below) with the evidence shown beside each result |
| **Vault** | Emergency contacts and key records such as insurance details, document references and instructions, with expiry dates |
| **Reports and export** | PDF summary report, CSV export with a custom date range and full JSON export |
| **Demo mode** | One-click sample data loader that fills an empty account without touching existing records |
| **Resilience** | Global error boundary, lazy Supabase initialization and a visible connection banner so the app never shows a blank page |

---

## Multi-Agent Assistant

Each message is classified by an intent router and handed to the best-fit agent. Replies show which agent handled the request, and a tool log records what each agent did.

| Agent | Responsibility |
|---|---|
| **Planner Agent** | Lists tasks, creates tasks (with confirmation) and builds time-blocked day plans |
| **Finance Agent** | Summarizes income, expenses and top spending categories for a week, month or last month; logs expenses after confirmation |
| **Reminder Agent** | Creates reminders and reports upcoming bills and subscriptions |
| **Habit & Goal Agent** | Reports habit streaks, consistency and goal progress |
| **Document Intelligence Agent** | Full-text retrieval over document chunks with quoted passages, falling back to document names and tags |
| **Personal Insights Agent** | Produces a weekly review from the user's dashboard data |
| **Preparation Agent** | Plans preparation for interviews, exams, presentations, meetings and events |

The router prevents double-firing: a "plan my day" request is owned by the planner and will not also log an expense.

---

## Predictive Insights

All predictions are computed from the user's own history, with no external model, and each one displays its basis.

| Prediction | How it is derived |
|---|---|
| **Task delay risk** | Past on-time rate, deadline proximity, estimated effort and how late the user typically finishes |
| **Most productive hours** | Completion timestamps grouped by hour of day |
| **Habit decline or improvement** | Last 14 days compared with the previous 14, flagged at a 15-point change |
| **Daily workload verdict** | Tasks due today against the user's working window minus break time: realistic, tight or overloaded |
| **Task time estimates** | Averages of similar past tasks in the same category, adjusted by a learned estimate-overshoot factor |

With too little history, the interface says so and shows no numbers.

---

## Architecture

```mermaid
flowchart LR
    U[User] --> UI[React + Router + Recharts]
    UI --> AUTH[Supabase Auth]
    UI --> R[Intent router]
    R --> A1[Planner]
    R --> A2[Finance]
    R --> A3[Reminder]
    R --> A4[Habit & Goal]
    R --> A5[Document Intelligence]
    R --> A6[Insights]
    R --> A7[Preparation]
    A1 & A2 & A3 & A4 & A5 & A6 & A7 --> DB[(PostgreSQL + RLS<br/>auth.uid = user_id)]
    A5 --> FTS[tsvector full-text index]
    A7 --> CONF[Confirmation queue]
    CONF --> DB
```

- **Frontend:** React 18 and TypeScript single-page app with protected routes, a landing page, 11 pages, Framer Motion transitions and Recharts visualizations.
- **Backend:** Supabase provides authentication, PostgreSQL storage and RPC functions. All agent tools run in the user's session, so database policies enforce isolation.
- **Retrieval:** documents are chunked into roughly 120-word segments and searched with a generated `tsvector` column and GIN index.

---

## Security Model

- Row Level Security is enabled on every table with owner-scoped policies (`auth.uid() = user_id`) for read, insert, update and delete.
- The audit log table has insert and select policies only, so entries cannot be edited or deleted by users.
- Database functions (`get_dashboard_data`, `seed_demo_data`) are restricted to authenticated users, scoped to the caller, and have anonymous and public execution revoked.
- Secrets are kept out of the code: the client uses only the public Supabase URL and anon key.

---

## Data Model

23 tables across two migrations cover users and preferences, tasks, calendar events, categories, transactions, budgets, recurring payments, reminders, habits and logs, goals and milestones, documents and chunks, conversations and messages, agent executions, notifications, emergency contacts, vault items, audit logs, weekly reports and pending confirmations. Later migrations add owner-scoped uniqueness on preferences, a demo-data seeding function and working-hours preferences.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, React Router 7, Framer Motion, Recharts, lucide-react |
| Backend | Supabase (Auth, PostgreSQL, Row Level Security, RPC functions) |
| Search | PostgreSQL full-text search (`tsvector` + GIN) |
| Reporting | jsPDF, CSV and JSON export |
| Tooling | ESLint, TypeScript strict type-check |

---

## Getting Started

### Prerequisites

- Node.js 18+
- A Supabase project

### Setup

```bash
npm install
```

Create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Apply the SQL files in `supabase/migrations/` in order, then run:

```bash
npm run dev
```

Sign up, open **Settings**, and choose **Load sample data** to explore every module with realistic records.

### Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run the TypeScript compiler without emitting |

---

## Project Structure

```
.
├── src/
│   ├── pages/        # Landing, Auth, Dashboard, Assistant, Planner, Finance, Bills,
│   │                 # Documents, Habits, Goals, Insights, Vault, Settings
│   ├── lib/
│   │   ├── agentTools.ts   # Intent router and agent tools
│   │   ├── predictions.ts  # History-based predictive insights
│   │   ├── pdfReport.ts    # PDF summary report
│   │   └── csv.ts          # CSV export helpers
│   ├── context/      # Authentication context
│   ├── routes/       # Public and protected routes
│   ├── layouts/      # App shell with connection banner
│   └── components/   # UI primitives and error boundary
└── supabase/
    └── migrations/   # Schema, RLS policies, RPC functions, seed function
```

---

## Roadmap

- LLM-backed intent understanding and answer generation alongside the current keyword router
- Vector embeddings for semantic document search
- Optional encryption for sensitive vault entries
- Reminder notifications by email or push
- A reset option for sample data
- Automated tests for the router, scheduler and predictions

---

## Author

**Palli Tulasiram**
[LinkedIn](https://linkedin.com/in/tulasi-ram-54029a24b) · [GitHub](https://github.com/PALLITULASIRAM)
