import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { LifeBuoy, Loader2 } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { isSupabaseConfigured } from '@/lib/supabase';

export default function AuthPage() {
  const { signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    if (mode === 'signin') {
      const { error: err } = await signIn(email, password);
      if (err) setError(err);
      else navigate('/app');
    } else {
      const { error: err, needsConfirmation } = await signUp(email, password, fullName);
      if (err) setError(err);
      else if (needsConfirmation) setNotice('Check your inbox to confirm your email, then sign in.');
      else navigate('/app');
    }
    setBusy(false);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-light-bg px-4 dark:bg-navy-950">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-blue text-white shadow-glass">
            <LifeBuoy size={28} />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">LifeOS</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-ink-muted">
            One platform. One intelligent assistant. A better organized life.
          </p>
        </div>

        <div className="card p-6 sm:p-8">
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-navy-850">
            {(['signin', 'signup'] as const).map((m) => (
              <button
                key={m}
                onClick={() => { setMode(m); setError(null); setNotice(null); }}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${
                  mode === m ? 'bg-white text-slate-900 shadow dark:bg-navy-700 dark:text-white' : 'text-slate-500 dark:text-ink-muted'
                }`}
              >
                {m === 'signin' ? 'Sign in' : 'Create account'}
              </button>
            ))}
          </div>

          <form onSubmit={submit} className="space-y-4">
            {!isSupabaseConfigured && (
              <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-600 dark:text-amber-300">
                The backend is not connected yet, so signing in will not work. The connection is set up automatically when the app is deployed.
              </p>
            )}
            {mode === 'signup' && (
              <div>
                <label className="label" htmlFor="fullName">Full name</label>
                <input id="fullName" className="input" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your name" required minLength={2} />
              </div>
            )}
            <div>
              <label className="label" htmlFor="email">Email</label>
              <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
            </div>
            <div>
              <label className="label" htmlFor="password">Password</label>
              <input id="password" type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" required minLength={6} />
            </div>

            {error && <p className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-500 dark:text-red-300">{error}</p>}
            {notice && <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-sm text-emerald-500 dark:text-emerald-300">{notice}</p>}

            <button type="submit" className="btn-primary w-full" disabled={busy}>
              {busy && <Loader2 size={16} className="animate-spin" />}
              {mode === 'signin' ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </div>

        <p className="mt-6 text-center text-xs text-slate-400 dark:text-ink-faint">
          <Link to="/" className="hover:underline">Back to home</Link>
        </p>
      </div>
    </div>
  );
}
