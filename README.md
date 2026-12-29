# LifeOS

**A personal life-management platform that brings tasks, money, habits, goals and documents into one dashboard, with a built-in assistant that answers from your own data.**

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-3FCF8E?logo=supabase&logoColor=white)

## Overview

Daily life is usually spread across a to-do app, an expense tracker, a habit tracker and a folder of documents. LifeOS unifies them, so planning, reminders and insights can draw on the same records.

## Features

| Module | What it does |
|---|---|
| **Dashboard** | A single view of your tasks, finances and progress |
| **Planner** | Task management and time-blocked daily schedules |
| **Finance** | Income, expense and budget tracking with charts |
| **Bills** | Recurring payments and subscriptions |
| **Habits and Goals** | Habit logging and goals broken into milestones |
| **Documents** | Text documents with categories, tags, expiry dates and full-text search |
| **Insights** | Task delay risk, productive hours, habit trends and workload verdicts |
| **Emergency Vault** | Emergency contacts and important records |
| **Data tools** | CSV, JSON and PDF exports, plus one-click sample data |

## The Assistant

The assistant uses a keyword-based intent router to send each request to a specialized agent:

- **Planner** and **Reminder** for schedules, tasks and reminders
- **Finance** for spending summaries and transaction logging
- **Habit & Goal** for progress tracking
- **Document Intelligence** for passage retrieval with source names
- **Preparation** for time-blocked plans for interviews, exams and more
- **Personal Insights** for general overviews

It is rule-based and calls no external language model. Figures come from the user's records.

## Insights

Predictions are computed from the user's own history using transparent statistical heuristics. Each is labelled as an estimate and shows the data behind it.

## Architecture

```
React + TypeScript (Vite)
   ├── Pages and layouts
   ├── Intent router → agent tools
   └── Prediction and report utilities
              │
        Supabase client
              │
Supabase: Auth · PostgreSQL · Row-Level Security · Full-text search
```

**Highlights**

- 23 PostgreSQL tables with Row-Level Security for per-user data isolation
- Document search using a generated `tsvector` column and GIN index
- Approval step for preparation plans and other assistant-proposed actions
- Error boundary and graceful handling of backend connection issues

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, React Router, Tailwind CSS |
| Visuals | Recharts, Framer Motion, Lucide React |
| Backend | Supabase (Auth, PostgreSQL) |
| Reports | jsPDF |
| Tooling | Vite, ESLint |

## Getting Started

**Prerequisites:** Node.js 20.19+ or 22.12+, and a Supabase project.

```bash
git clone <your-repository-url>
cd <project-folder>
npm install
```

Create a `.env` file in the project root:

```env
VITE_SUPABASE_URL=your-project-url
VITE_SUPABASE_ANON_KEY=your-anon-key
```

Apply the database migrations with the Supabase CLI:

```bash
npx supabase login
npx supabase init
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

Start the app:

```bash
npm run dev
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Create a production build |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Check TypeScript types |

## Project Structure

```
src/
├── components/    Shared UI and error boundary
├── context/       Authentication state
├── layouts/       Application shell
├── lib/           Agent tools, predictions, exports, types
├── pages/         Feature pages
└── routes/        Routing and route protection
supabase/
└── migrations/    Schema, security policies, seed function
```

## Roadmap

- LLM-powered intent understanding
- Semantic document search with vector embeddings
- File uploads with text extraction
- Stronger re-authentication for the Emergency Vault
- Automated tests

 Author
 
 PALLI TULASIRAM
 
 https://linkedin.com/in/tulasi-ram-54029a24b | https://github.com/PALLITULASIRAM
