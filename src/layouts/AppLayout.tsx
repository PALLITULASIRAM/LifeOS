import { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, BrainCircuit, CalendarDays, Wallet, ReceiptText, FileText,
  Repeat, Target, Sparkles, ShieldAlert, Settings, LogOut, Menu, X, Bell, WifiOff,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';

const NAV = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/assistant', label: 'AI Assistant', icon: BrainCircuit },
  { to: '/app/planner', label: 'My Planner', icon: CalendarDays },
  { to: '/app/finance', label: 'Finance', icon: Wallet },
  { to: '/app/bills', label: 'Bills & Subscriptions', icon: ReceiptText },
  { to: '/app/documents', label: 'Documents', icon: FileText },
  { to: '/app/habits', label: 'Habits', icon: Repeat },
  { to: '/app/goals', label: 'Goals', icon: Target },
  { to: '/app/insights', label: 'Insights', icon: Sparkles },
  { to: '/app/vault', label: 'Emergency Vault', icon: ShieldAlert },
  { to: '/app/settings', label: 'Settings', icon: Settings },
];

export default function AppLayout() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSignOut = async () => {
    await signOut();
    navigate('/auth');
  };

  const nav = (
    <nav className="flex flex-1 flex-col gap-1 px-3">
      {NAV.map(({ to, label, icon: Icon, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          onClick={() => setMobileOpen(false)}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? 'bg-accent-blue/10 text-accent-blue'
                : 'text-slate-600 hover:bg-slate-100 dark:text-ink-muted dark:hover:bg-white/5 dark:hover:text-ink'
            }`
          }
        >
          <Icon size={18} />
          {label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-light-bg dark:bg-navy-950">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 flex-col border-r border-light-border bg-light-surface dark:border-white/5 dark:bg-navy-900/50 lg:flex">
        <div className="flex items-center gap-2 px-5 py-6">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-blue text-white"><BrainCircuit size={20} /></div>
          <span className="text-lg font-bold">LifeOS</span>
        </div>
        {nav}
        <div className="border-t border-light-border p-4 dark:border-white/5">
          <p className="truncate text-sm font-semibold">{user?.email}</p>
          <button onClick={handleSignOut} className="btn-ghost mt-2 w-full justify-start text-red-500 hover:bg-red-500/10">
            <LogOut size={16} /> Sign out
          </button>
        </div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex h-full w-72 flex-col border-r border-light-border bg-light-surface dark:border-white/5 dark:bg-navy-900">
            <div className="flex items-center justify-between px-5 py-5">
              <span className="flex items-center gap-2 font-bold"><BrainCircuit size={20} className="text-accent-blue" /> LifeOS</span>
              <button onClick={() => setMobileOpen(false)} className="btn-ghost p-1.5"><X size={18} /></button>
            </div>
            {nav}
            <div className="border-t border-light-border p-4 dark:border-white/5">
              <button onClick={handleSignOut} className="btn-ghost w-full justify-start text-red-500"><LogOut size={16} /> Sign out</button>
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {!isSupabaseConfigured && (
          <div className="flex items-center justify-center gap-2 bg-amber-500/15 px-4 py-2 text-xs font-semibold text-amber-600 dark:text-amber-300">
            <WifiOff size={14} /> Backend not connected - data will not load. This fixes itself once the app is (re)deployed.
          </div>
        )}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-light-border bg-light-surface/80 px-4 py-3 backdrop-blur dark:border-white/5 dark:bg-navy-900/70 lg:hidden">
          <button className="btn-ghost p-2" onClick={() => setMobileOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
          <span className="font-bold">LifeOS</span>
          <NavLink to="/app/assistant" className="btn-ghost p-2" aria-label="AI Assistant"><Bell size={20} /></NavLink>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
