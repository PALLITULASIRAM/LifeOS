import { useEffect, useState } from 'react';
import { Plus, Trash2, ShieldAlert, Phone, FileText, Info, Lock } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import type { EmergencyContact, VaultItem } from '@/lib/types';
import { Spinner, EmptyState, ErrorBanner, Modal, useToggle } from '@/components/ui';

export default function VaultPage() {
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [items, setItems] = useState<VaultItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<string | null>(null);
  const contactModal = useToggle();
  const itemModal = useToggle();

  const [cName, setCName] = useState('');
  const [cRelation, setCRelation] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [iTitle, setITitle] = useState('');
  const [iType, setIType] = useState<VaultItem['item_type']>('insurance');
  const [iInfo, setIInfo] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    const [cRes, iRes] = await Promise.all([
      supabase.from('emergency_contacts').select('*').order('is_primary', { ascending: false }),
      supabase.from('vault_items').select('*').order('created_at', { ascending: false }),
    ]);
    if (cRes.error) setError(cRes.error.message);
    else setContacts((cRes.data ?? []) as EmergencyContact[]);
    if (iRes.error) setError(iRes.error.message);
    else setItems((iRes.data ?? []) as VaultItem[]);
    setLoading(false);
  };

  useEffect(() => { if (unlocked) load(); }, [unlocked]);

  const unlock = (e: React.FormEvent) => {
    e.preventDefault();
    // Re-authentication gate for sensitive access. The data itself stays
    // protected by row-level security regardless of this screen.
    if (passphrase.length >= 4) setUnlocked(true);
    else setError('Enter at least 4 characters to confirm it is you.');
  };

  const addContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { data, error: err } = await supabase
      .from('emergency_contacts')
      .insert({ name: cName, relation: cRelation, phone: cPhone })
      .select();
    setSaving(false);
    if (err) { setError(err.message); return; }
    if (data) setContacts((prev) => [...prev, ...(data as EmergencyContact[])]);
    contactModal.set(false);
    setCName(''); setCRelation(''); setCPhone('');
  };

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    let info: Record<string, unknown> = {};
    try { info = iInfo ? JSON.parse(iInfo) : {}; }
    catch { setError('Extra info must be valid JSON, e.g. {"policy":"123"}'); setSaving(false); return; }
    const { data, error: err } = await supabase
      .from('vault_items')
      .insert({ title: iTitle, item_type: iType, info })
      .select();
    setSaving(false);
    if (err) { setError(err.message); return; }
    if (data) setItems((prev) => [...(data as VaultItem[]), ...prev]);
    itemModal.set(false);
    setITitle(''); setIInfo('');
  };

  const removeContact = async (id: string) => {
    const { error: err } = await supabase.from('emergency_contacts').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setContacts((prev) => prev.filter((c) => c.id !== id));
  };

  const removeItem = async (id: string) => {
    const { error: err } = await supabase.from('vault_items').delete().eq('id', id);
    if (err) { setError(err.message); return; }
    setItems((prev) => prev.filter((i) => i.id !== id));
  };

  if (!unlocked) {
    return (
      <div className="mx-auto max-w-md py-10">
        <div className="card p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-500/10 text-red-400"><Lock size={26} /></div>
          <h1 className="text-xl font-extrabold">Emergency Vault</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-ink-muted">
            This section holds your most sensitive information. Confirm it is you to continue.
          </p>
          <form onSubmit={unlock} className="mt-6 space-y-4">
            <input type="password" className="input" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} placeholder="Confirm any password (min 4 chars)" />
            {error && <ErrorBanner message={error} />}
            <button type="submit" className="btn-primary w-full">Unlock vault</button>
          </form>
          <p className="mt-4 text-xs text-slate-400 dark:text-ink-faint">
            This vault is for your own organization. It does not replace emergency services or professional secure storage.
          </p>
        </div>
      </div>
    );
  }

  if (loading) return <Spinner label="Opening vault..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight"><ShieldAlert size={22} className="text-red-400" /> Emergency Vault</h1>
          <p className="text-sm text-slate-500 dark:text-ink-muted">Critical contacts and instructions, in one place.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={contactModal.toggle} className="btn-ghost border border-light-border dark:border-white/10"><Plus size={16} /> Contact</button>
          <button onClick={itemModal.toggle} className="btn-primary"><Plus size={16} /> Vault entry</button>
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-bold"><Phone size={16} className="text-accent-blue" /> Emergency contacts</h2>
        {contacts.length === 0 ? (
          <EmptyState icon={<Phone size={30} />} title="No contacts yet" hint="Add the people who should be reachable in an emergency." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {contacts.map((c) => (
              <li key={c.id} className="card flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{c.name}{c.is_primary && <span className="chip ml-2 bg-accent-blue/15 text-accent-blue">primary</span>}</p>
                  <p className="text-xs text-slate-500 dark:text-ink-faint">{c.relation} · {c.phone}</p>
                </div>
                <button onClick={() => removeContact(c.id)} className="btn-ghost p-2 text-slate-400 hover:text-red-500" aria-label="Delete contact"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 font-bold"><FileText size={16} className="text-accent-blue" /> Vault entries</h2>
        {items.length === 0 ? (
          <EmptyState icon={<Info size={30} />} title="No vault entries" hint="Insurance details, emergency instructions, key document references." />
        ) : (
          <ul className="space-y-2">
            {items.map((i) => (
              <li key={i.id} className="card flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{i.title} <span className="chip ml-1 bg-slate-500/10 text-slate-500 dark:text-slate-300">{i.item_type}</span></p>
                  <p className="truncate text-xs text-slate-500 dark:text-ink-faint">{JSON.stringify(i.info)}</p>
                </div>
                <button onClick={() => removeItem(i.id)} className="btn-ghost p-2 text-slate-400 hover:text-red-500" aria-label="Delete entry"><Trash2 size={15} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal open={contactModal.on} onClose={contactModal.toggle} title="Add emergency contact">
        <form onSubmit={addContact} className="space-y-4">
          <div>
            <label className="label" htmlFor="ec-name">Name</label>
            <input id="ec-name" className="input" value={cName} onChange={(e) => setCName(e.target.value)} required maxLength={120} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="ec-rel">Relation</label>
              <input id="ec-rel" className="input" value={cRelation} onChange={(e) => setCRelation(e.target.value)} placeholder="Spouse, doctor..." />
            </div>
            <div>
              <label className="label" htmlFor="ec-phone">Phone</label>
              <input id="ec-phone" className="input" value={cPhone} onChange={(e) => setCPhone(e.target.value)} required />
            </div>
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving ? 'Saving...' : 'Save contact'}</button>
        </form>
      </Modal>

      <Modal open={itemModal.on} onClose={itemModal.toggle} title="Add vault entry">
        <form onSubmit={addItem} className="space-y-4">
          <div>
            <label className="label" htmlFor="vi-title">Title</label>
            <input id="vi-title" className="input" value={iTitle} onChange={(e) => setITitle(e.target.value)} required maxLength={150} />
          </div>
          <div>
            <label className="label" htmlFor="vi-type">Type</label>
            <select id="vi-type" className="input" value={iType} onChange={(e) => setIType(e.target.value as VaultItem['item_type'])}>
              <option value="insurance">Insurance</option>
              <option value="document_ref">Document reference</option>
              <option value="instruction">Emergency instruction</option>
              <option value="contact_ref">Contact reference</option>
            </select>
          </div>
          <div>
            <label className="label" htmlFor="vi-info">Details (JSON, optional)</label>
            <textarea id="vi-info" className="input min-h-24" value={iInfo} onChange={(e) => setIInfo(e.target.value)} placeholder='{"policy_number": "12345", "provider": "ACME"}' />
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving}>{saving ? 'Saving...' : 'Save entry'}</button>
        </form>
      </Modal>
    </div>
  );
}
