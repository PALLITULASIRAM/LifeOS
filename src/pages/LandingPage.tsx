import { Link } from 'react-router-dom';
import { CalendarCheck2, Wallet, FileText, BrainCircuit, ArrowRight, ShieldCheck, Sparkles } from 'lucide-react';

const features = [
  { icon: CalendarCheck2, title: 'AI daily planner', body: 'Prioritized tasks, conflict detection, and adaptive recovery when plans slip.' },
  { icon: Wallet, title: 'Smart finance', body: 'Expenses, budgets, bills and subscriptions with real analytics on your own data.' },
  { icon: FileText, title: 'Document vault', body: 'Encrypted-at-rest storage with keyword search and cited AI answers.' },
  { icon: BrainCircuit, title: 'LifeOS assistant', body: 'Seven specialized agents route your questions to real tools - never invented numbers.' },
  { icon: ShieldCheck, title: 'Private by design', body: 'Row-level security isolates every account. Your data is yours alone.' },
  { icon: Sparkles, title: 'Predictive insights', body: 'Weekly reviews, spending forecasts and habit patterns from your history.' },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-light-bg dark:bg-navy-950">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <div className="flex items-center gap-2 font-bold text-lg">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-blue text-white"><BrainCircuit size={20} /></div>
          LifeOS
        </div>
        <Link to="/auth" className="btn-primary">Open app <ArrowRight size={16} /></Link>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-24">
        <section className="py-16 text-center sm:py-24">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent-blue/30 bg-accent-blue/10 px-4 py-1.5 text-xs font-semibold text-accent-blue">
            <Sparkles size={14} /> AI-powered personal life management
          </p>
          <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight sm:text-6xl sm:leading-tight">
            Your whole life, organized by one intelligent system.
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-base text-slate-600 dark:text-ink-muted sm:text-lg">
            Tasks, money, bills, habits, goals and documents - unified in one secure dashboard,
            explained and executed by AI agents that work on your real data.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link to="/auth" className="btn-primary px-6 py-3 text-base">Get started free</Link>
            <a href="#features" className="btn-ghost px-6 py-3 text-base border border-light-border dark:border-white/10">See what's inside</a>
          </div>
        </section>

        <section id="features" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="card p-6 transition-transform duration-200 hover:-translate-y-1">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl bg-accent-blue/10 text-accent-blue">
                <f.icon size={20} />
              </div>
              <h3 className="mb-1 font-bold">{f.title}</h3>
              <p className="text-sm text-slate-600 dark:text-ink-muted">{f.body}</p>
            </div>
          ))}
        </section>

        <section className="mt-20 rounded-3xl border border-light-border bg-light-surface p-8 text-center dark:border-white/5 dark:bg-navy-900/70">
          <h2 className="text-2xl font-bold sm:text-3xl">Ready to run your life on autopilot?</h2>
          <p className="mx-auto mt-3 max-w-xl text-slate-600 dark:text-ink-muted">
            Create an account and LifeOS starts learning your routines from day one.
          </p>
          <Link to="/auth" className="btn-primary mt-6 px-6 py-3 text-base">Create your account</Link>
        </section>
      </main>
    </div>
  );
}
