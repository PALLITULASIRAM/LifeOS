import { useEffect, useState } from 'react';
import { Plus, Trash2, FileText, Search, AlertTriangle, FolderOpen } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { DocumentItem } from '@/lib/types';
import { formatBytes, formatDate, relativeDue } from '@/lib/format';
import { Modal, Spinner, EmptyState, ErrorBanner, useToggle } from '@/components/ui';

const CATEGORIES = ['identity', 'education', 'employment', 'financial', 'insurance', 'medical', 'personal', 'other'] as const;

export default function DocumentsPage() {
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const modal = useToggle();

  const [name, setName] = useState('');
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('personal');
  const [content, setContent] = useState('');
  const [expires, setExpires] = useState('');
  const [tags, setTags] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error: err } = await supabase
      .from('documents')
      .select('*')
      .order('created_at', { ascending: false });
    if (err) setError(err.message);
    else setDocs((data ?? []) as DocumentItem[]);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const addDocument = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const tagList = tags.split(',').map((t) => t.trim()).filter(Boolean);
    const { data, error: err } = await supabase
      .from('documents')
      .insert({
        name,
        category,
        extracted_text: content || null,
        expires_date: expires || null,
        tags: tagList,
        mime_type: 'text/plain',
        size_bytes: new Blob([content]).size,
      })
      .select();
    if (err) { setSaving(false); setError(err.message); return; }
    const doc = data?.[0] as DocumentItem | undefined;
    // Chunk the text so the assistant's document search can find passages.
    if (doc && content.trim()) {
      const words = content.split(/\s+/);
      const chunkSize = 120;
      const chunks = [] as Array<{ document_id: string; chunk_index: number; content: string }>;
      for (let i = 0; i * chunkSize < words.length; i++) {
        const text = words.slice(i * chunkSize, (i + 1) * chunkSize).join(' ').slice(0, 4000);
        if (text.trim()) chunks.push({ document_id: doc.id, chunk_index: i, content: text });
      }
      if (chunks.length) {
        const { error: chunkErr } = await supabase.from('document_chunks').insert(chunks);
        if (chunkErr) { setError(`Saved, but search indexing failed: ${chunkErr.message}`); setSaving(false); return; }
      }
    }
    if (doc) setDocs((prev) => [doc, ...prev]);
    setSaving(false);
    modal.set(false);
    setName(''); setContent(''); setExpires(''); setTags('');
  };

  const remove = async (id: string) => {
    const { error: err } = await supabase.from('documents').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setDocs((prev) => prev.filter((d) => d.id !== id));
  };


  const filtered = docs.filter((d) => {
    const matchesCategory = categoryFilter === 'all' || d.category === categoryFilter;
    const q = search.toLowerCase();
    const matchesSearch = !q || d.name.toLowerCase().includes(q) || (d.extracted_text ?? '').toLowerCase().includes(q) || d.tags.some((t) => t.toLowerCase().includes(q));
    return matchesCategory && matchesSearch;
  });

  const expiring = docs.filter((d) => d.expires_date).sort((a, b) => (a.expires_date ?? '').localeCompare(b.expires_date ?? ''));

  if (loading) return <Spinner label="Loading documents..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight">Documents</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">Your vault, searchable by name, tags and content.</p>
        </div>
        <button onClick={modal.toggle} className="btn-primary"><Plus size={16} /> Add document</button>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-56 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search documents..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="input w-auto capitalize" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {expiring.length > 0 && expiring[0].expires_date && (
        <div className="card flex items-center gap-2 border-amber-400/30 p-4 text-sm">
          <AlertTriangle size={16} className="shrink-0 text-amber-500" />
          <span>Next expiry: <strong>{expiring[0].name}</strong> {relativeDue(expiring[0].expires_date)}</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <EmptyState icon={<FolderOpen size={36} />} title="No documents found" hint="Add a document with its text content to make it searchable and available to the AI assistant." />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {filtered.map((d) => (
            <li key={d.id} className="card p-5">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <FileText size={18} className="shrink-0 text-accent-blue" />
                  <h3 className="truncate font-bold">{d.name}</h3>
                </div>
                <button onClick={() => remove(d.id)} className="btn-ghost p-1.5 text-slate-400 hover:text-red-500" aria-label="Delete document"><Trash2 size={15} /></button>
              </div>
              <p className="text-xs capitalize text-slate-500 dark:text-ink-faint">{d.category} · {formatBytes(d.size_bytes)}</p>
              {d.expires_date && <p className="mt-1 text-xs text-amber-500">Expires {formatDate(d.expires_date)}</p>}
              {d.extracted_text && <p className="mt-2 line-clamp-2 text-xs text-slate-500 dark:text-ink-muted">{d.extracted_text}</p>}
              {d.tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {d.tags.map((t) => <span key={t} className="chip bg-slate-500/10 text-slate-500 dark:text-slate-300">{t}</span>)}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <Modal open={modal.on} onClose={modal.toggle} title="Add document">
        <form onSubmit={addDocument} className="space-y-4">
          <div>
            <label className="label" htmlFor="d-name">Document name</label>
            <input id="d-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Insurance policy 2026" required maxLength={200} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="d-cat">Category</label>
              <select id="d-cat" className="input capitalize" value={category} onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="d-exp">Expires (optional)</label>
              <input id="d-exp" type="date" className="input" value={expires} onChange={(e) => setExpires(e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="d-tags">Tags (comma separated)</label>
            <input id="d-tags" className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="insurance, health" />
          </div>
          <div>
            <label className="label" htmlFor="d-content">Text content (makes it searchable)</label>
            <textarea id="d-content" className="input min-h-28" value={content} onChange={(e) => setContent(e.target.value)} placeholder="Paste or type the document's key text here..." />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving ? 'Saving...' : 'Save document'}</button>
        </form>
      </Modal>
    </div>
  );
}
