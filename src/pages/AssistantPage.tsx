import { useEffect, useRef, useState } from 'react';
import { Send, BrainCircuit, Sparkles, CheckCircle2, XCircle, Plus, Loader2 } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { routeToAgent } from '@/lib/agentTools';
import type { Message, Conversation, AgentToolLog } from '@/lib/types';
import { useAuth } from '@/context/AuthContext';
import { ErrorBanner, Spinner } from '@/components/ui';

const SUGGESTIONS = [
  'I have an interview tomorrow, help me prepare',
  'Plan my day',
  'How much did I spend this week?',
  'What bills are due soon?',
  'How are my habits going?',
  'Find my documents about insurance',
  'How am I doing this week?',
];

function SourceList({ msg }: { msg: Message }) {
  const tools = (msg.tools_used ?? []) as AgentToolLog[];
  if (!tools.length) return null;
  return (
    <div className="mt-2 border-t border-slate-200 pt-2 text-xs text-slate-500 dark:border-white/10 dark:text-ink-faint">
      {tools.map((t, i) => (
        <p key={i} className="flex items-start gap-1">
          <Sparkles size={11} className="mt-0.5 shrink-0 text-accent-blue" />
          <span><strong>{t.agent}</strong> - {t.tool}</span>
        </p>
      ))}
    </div>
  );
}

export default function AssistantPage() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(() => sessionStorage.getItem('lifeos-active-conversation'));
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState(() => sessionStorage.getItem('lifeos-chat-draft') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ actionType: string; payload: Record<string, unknown> } | null>(null);
  const [multiPending, setMultiPending] = useState<Array<{ actionType: string; payload: Record<string, unknown> }>>(
    () => {
      try {
        const raw = sessionStorage.getItem('lifeos-pending-plan');
        return raw ? (JSON.parse(raw) as Array<{ actionType: string; payload: Record<string, unknown> }>) : [];
      } catch {
        return [];
      }
    },
  );
  const [multiBusy, setMultiBusy] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Keep unsaved work and in-flight plans alive across page refreshes.
  useEffect(() => {
    if (activeId) sessionStorage.setItem('lifeos-active-conversation', activeId);
    else sessionStorage.removeItem('lifeos-active-conversation');
  }, [activeId]);
  useEffect(() => {
    sessionStorage.setItem('lifeos-chat-draft', input);
  }, [input]);
  useEffect(() => {
    if (multiPending.length) sessionStorage.setItem('lifeos-pending-plan', JSON.stringify(multiPending));
    else sessionStorage.removeItem('lifeos-pending-plan');
  }, [multiPending]);
  useEffect(() => {
    if (pending) sessionStorage.setItem('lifeos-pending-action', JSON.stringify(pending));
    else sessionStorage.removeItem('lifeos-pending-action');
  }, [pending]);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem('lifeos-pending-action');
      if (raw) setPending(JSON.parse(raw) as { actionType: string; payload: Record<string, unknown> });
    } catch {
      sessionStorage.removeItem('lifeos-pending-action');
    }
  }, []);

  useEffect(() => {
    (async () => {
      const { data, error: err } = await supabase
        .from('conversations')
        .select('*')
        .order('updated_at', { ascending: false })
        .limit(20);
      if (!err && data) {
        setConversations(data as Conversation[]);
        if (data.length) setActiveId((data[0] as Conversation).id);
      }
    })();
  }, []);

  useEffect(() => {
    if (!activeId) { setMessages([]); return; }
    (async () => {
      const { data, error: err } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', activeId)
        .order('created_at');
      if (!err) setMessages((data ?? []) as Message[]);
    })();
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  const newConversation = () => {
    setActiveId(null);
    setMessages([]);
    setError(null);
    setPending(null);
    setMultiPending([]);
  };

  const send = async (text?: string) => {
    const question = (text ?? input).trim();
    if (!question || busy) return;
    setError(null);
    setInput('');
    setBusy(true);

    let convId = activeId;
    if (!convId) {
      const { data: conv, error: convErr } = await supabase
        .from('conversations')
        .insert({ title: question.slice(0, 60) })
        .select();
      if (convErr || !conv) { setError(convErr?.message ?? 'Could not start conversation'); setBusy(false); return; }
      convId = (conv[0] as Conversation).id;
      setActiveId(convId);
      setConversations((prev) => [conv[0] as Conversation, ...prev]);
    }

    await supabase.from('messages').insert({ conversation_id: convId, role: 'user', content: question });
    const { data: userMsg } = await supabase
      .from('messages').select('*')
      .eq('conversation_id', convId).eq('role', 'user')
      .order('created_at', { ascending: false }).limit(1);
    if (userMsg) setMessages((prev) => [...prev, ...(userMsg as Message[])]);

    const reply = await routeToAgent(question);

    const { data: aiMsg, error: aiErr } = await supabase
      .from('messages')
      .insert({ conversation_id: convId, role: 'assistant', content: reply.content, tools_used: reply.tools })
      .select();
    if (aiErr) setError(aiErr.message);
    else if (aiMsg) setMessages((prev) => [...prev, ...(aiMsg as Message[])]);

    await supabase.from('agent_executions').insert({
      agent: 'Orchestrator',
      input: question,
      output: { content: reply.content.slice(0, 500) },
      tools_called: reply.tools,
      success: true,
    });

    if (reply.confirmations?.length) {
      setMultiPending(reply.confirmations);
    } else if (reply.confirmation) {
      setPending(reply.confirmation);
    }
    setBusy(false);
  };

  const applyAction = async (actionType: string, p: Record<string, unknown>): Promise<{ error: { message: string } | null }> => {
    if (actionType === 'add_task') {
      const { error } = await supabase.from('tasks').insert({
        title: String(p.title ?? 'Task'),
        due_date: p.due_date ? String(p.due_date) : null,
        priority: typeof p.priority === 'string' ? p.priority : 'medium',
        start_time: p.start_time ? String(p.start_time) : null,
        estimated_minutes: p.estimated_minutes != null ? Number(p.estimated_minutes) : null,
      });
      return { error: error ? { message: error.message } : null };
    } else if (actionType === 'add_reminder') {
      const { error } = await supabase.from('reminders').insert({ title: String(p.title ?? 'Reminder'), due_date: p.due_date ? String(p.due_date) : null });
      return { error: error ? { message: error.message } : null };
    } else if (actionType === 'add_expense' || actionType === 'add_income') {
      const { error } = await supabase.from('transactions').insert({
        type: actionType === 'add_income' ? 'income' : 'expense',
        amount: Number(p.amount),
        description: String(p.description ?? 'Assistant entry'),
        category_name: String(p.category_name ?? 'Other'),
        transaction_date: String(p.transaction_date ?? new Date().toISOString().slice(0, 10)),
      });
      return { error: error ? { message: error.message } : null };
    }
    return { error: { message: 'Unknown action type' } };
  };

  const approve = async () => {
    if (!pending) return;
    await applyAction(pending.actionType, pending.payload);
    setPending(null);
  };

  const approveAll = async () => {
    if (!multiPending.length) return;
    setMultiBusy(true);
    const failures: string[] = [];
    for (const a of multiPending) {
      const { error: err } = await applyAction(a.actionType, a.payload);
      if (err) failures.push(`${String(a.payload.title)}: ${err.message}`);
    }
    setMultiBusy(false);
    setMultiPending([]);
    if (failures.length) setError(`Some items could not be saved: ${failures.join('; ')}`);
  };

  return (
    <div className="flex h-[calc(100vh-8rem)] flex-col space-y-4 lg:h-[calc(100vh-6rem)]">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">LifeOS Assistant</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">
            Answers come from your own records via agent tools - never invented.
          </p>
        </div>
        <button onClick={newConversation} className="btn-ghost border border-light-border dark:border-white/10"><Plus size={16} /> New chat</button>
      </div>

      <div className="flex flex-1 gap-4 overflow-hidden">
        <aside className="hidden w-56 shrink-0 flex-col gap-1 overflow-y-auto rounded-2xl border border-light-border bg-light-surface p-3 dark:border-white/5 dark:bg-navy-900/70 sm:flex">
          <p className="px-2 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Conversations</p>
          {conversations.map((c) => (
            <button
              key={c.id}
              onClick={() => setActiveId(c.id)}
              className={`truncate rounded-lg px-3 py-2 text-left text-sm ${activeId === c.id ? 'bg-accent-blue/10 font-semibold text-accent-blue' : 'text-slate-600 hover:bg-slate-100 dark:text-ink-muted dark:hover:bg-white/5'}`}
            >
              {c.title}
            </button>
          ))}
          {conversations.length === 0 && <p className="px-2 text-xs text-slate-400">No conversations yet.</p>}
        </aside>

        <section className="card flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            {messages.length === 0 && !busy && (
              <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-blue/10 text-accent-blue"><BrainCircuit size={28} /></div>
                <p className="max-w-sm text-sm text-slate-500 dark:text-ink-muted">
                  Ask about your tasks, spending, bills, habits or documents. Sensitive actions always require your confirmation.
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  {SUGGESTIONS.map((s) => (
                    <button key={s} onClick={() => send(s)} className="chip bg-slate-100 px-3 py-1.5 text-slate-600 hover:bg-slate-200 dark:bg-navy-800 dark:text-ink-muted dark:hover:bg-navy-700">{s}</button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-accent-blue text-white'
                    : 'bg-slate-100 text-slate-800 dark:bg-navy-800 dark:text-ink'
                }`}>
                  {m.content}
                  {m.role === 'assistant' && <SourceList msg={m} />}
                </div>
              </div>
            ))}
            {busy && <div className="flex justify-start"><div className="rounded-2xl bg-slate-100 px-4 py-3 dark:bg-navy-800"><Spinner /></div></div>}
            <div ref={bottomRef} />
          </div>

          {pending && (
            <div className="m-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3">
              <p className="text-sm font-semibold">Confirm this action</p>
              <p className="mt-1 text-xs text-slate-600 dark:text-ink-muted">
                {pending.actionType.replace('_', ' ')}: {JSON.stringify(pending.payload)}
              </p>
              <div className="mt-2 flex gap-2">
                <button onClick={approve} className="btn-primary px-3 py-1.5 text-xs"><CheckCircle2 size={14} /> Approve</button>
                <button onClick={() => setPending(null)} className="btn-ghost px-3 py-1.5 text-xs"><XCircle size={14} /> Cancel</button>
              </div>
            </div>
          )}

          {multiPending.length > 0 && (
            <div className="m-3 rounded-xl border border-accent-blue/40 bg-accent-blue/5 p-3">
              <p className="text-sm font-semibold">Preparation plan - {multiPending.length} action(s) ready to create</p>
              <ul className="mt-2 space-y-1">
                {multiPending.map((a, i) => (
                  <li key={i} className="text-xs text-slate-600 dark:text-ink-muted">
                    {a.actionType === 'add_reminder' ? 'Reminder:' : 'Task:'} {String(a.payload.title)}
                    {a.payload.due_date ? ` - ${String(a.payload.due_date)}` : ''}
                    {a.payload.start_time ? ` at ${String(a.payload.start_time)}` : ''}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-slate-500 dark:text-ink-faint">Nothing is saved until you approve. Tasks are scheduled for the day before the event so revision finishes on time.</p>
              <div className="mt-2 flex gap-2">
                <button onClick={approveAll} disabled={multiBusy} className="btn-primary px-3 py-1.5 text-xs">
                  {multiBusy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                  Approve all and create
                </button>
                <button onClick={() => setMultiPending([])} disabled={multiBusy} className="btn-ghost px-3 py-1.5 text-xs"><XCircle size={14} /> Cancel</button>
              </div>
            </div>
          )}

          {error && <div className="m-3"><ErrorBanner message={error} /></div>}

          <form
            onSubmit={(e) => { e.preventDefault(); send(); }}
            className="flex items-center gap-2 border-t border-light-border p-3 dark:border-white/5"
          >
            <input
              className="input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={`Ask anything, ${user?.email?.split('@')[0] ?? 'there'}...`}
              maxLength={500}
            />
            <button type="submit" className="btn-primary p-3" disabled={busy || !input.trim()} aria-label="Send">
              <Send size={18} />
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
