import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field } from '../ui';

const hrs = (v: number | null) => (v == null ? 'No data yet' : v < 48 ? `${v} hours` : `${Math.round(v / 24)} days`);
export function SupportAnalytics() {
  const [d, setD] = useState<any>(null);
  useEffect(() => { api('/admin/support/analytics').then(setD).catch(() => setD(null)); }, []);
  if (!d) return null;
  return (<Card className="grid gap-2"><h2 className="text-lg font-bold text-heading">Last 30 days</h2>
    <p>Open now: <strong>{d.open}</strong> · New: <strong>{d.new30}</strong> · Resolved: <strong>{d.resolved30}</strong></p>
    <p>Average time to first client reply: <strong>{hrs(d.hoursToFirstReply)}</strong> · to resolve: <strong>{hrs(d.hoursToResolve)}</strong></p>
    {d.workload.length > 0 && <p className="text-sm">Open by person: {d.workload.map((w: any) => `${w.name} ${w.open}`).join(', ')}</p>}</Card>);
}

export function KnowledgeBase() {
  const { can } = useAuth(); const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [editing, setEditing] = useState<any>(null);
  const load = useCallback(() => api('/admin/kb').then((r) => setList(r.articles)).catch((e) => setErr(e.message)), []);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); await load(); return true; } catch (x) { setErr((x as Error).message); return false; } };
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); const body = { title: String(f.get('title')), body: String(f.get('body')) };
    if (await run(() => editing.id ? api(`/admin/kb/${editing.id}`, { method: 'PATCH', body }) : api('/admin/kb', { method: 'POST', body }))) setEditing(null);
  }
  if (!list && !err) return null;
  return (<Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Help articles</h2>
    {err && <Alert>{err}</Alert>}
    {list?.length === 0 && <p>No articles yet.</p>}
    {list && list.length > 0 && <ul className="divide-y divide-line">{list.map((a) => <li key={a.id} className="grid gap-2 py-3 sm:flex sm:items-center sm:justify-between">
      <span className="break-words"><strong>{a.title}</strong> <Badge tone={a.status === 'published' ? 'green' : 'grey'}>{a.status === 'published' ? 'Published' : 'Draft'}</Badge></span>
      <span className="flex flex-wrap gap-2">
        {can('support.write') && <button className="btn btn-ghost min-h-11" onClick={() => setEditing(a)}>Edit</button>}
        {can('content.manage') && <button className="btn btn-ghost min-h-11" onClick={() => run(() => api(`/admin/kb/${a.id}/publish`, { method: 'POST', body: { publish: a.status !== 'published' } }))}>{a.status === 'published' ? 'Unpublish' : 'Publish'}</button>}
      </span></li>)}</ul>}
    {can('support.write') && !editing && <button className="btn btn-primary" onClick={() => setEditing({})}>New article</button>}
    {editing && <form key={editing.id ?? 'new'} className="grid gap-3" onSubmit={save}>
      <Field id="kt" label="Title"><input id="kt" name="title" className="field" required minLength={3} maxLength={150} defaultValue={editing.title ?? ''} /></Field>
      <Field id="kb" label="Text"><textarea id="kb" name="body" className="field" rows={8} required maxLength={8000} defaultValue={editing.body ?? ''} /></Field>
      {editing.status === 'published' && <p className="text-sm">Saving moves this article back to draft until it is published again.</p>}
      <div className="flex gap-2"><button className="btn btn-primary flex-1">Save draft</button><button type="button" className="btn btn-ghost flex-1" onClick={() => setEditing(null)}>Cancel</button></div></form>}
  </Card>);
}

export function Testimonials() {
  const { can } = useAuth(); const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [edit, setEdit] = useState<any>(null);
  const load = useCallback(() => api('/admin/testimonials').then((r) => setList(r.testimonials)).catch((e) => setErr(e.message)), []);
  useEffect(() => { void load(); }, [load]);
  const decide = async (id: number, decision: string) => { setErr(''); try { await api(`/admin/testimonials/${id}/decide`, { method: 'POST', body: { decision } }); await load(); } catch (x) { setErr((x as Error).message); } };
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); const f = new FormData(e.currentTarget);
    try { await api(`/admin/testimonials/${edit.id}`, { method: 'PATCH', body: { author: String(f.get('author')), role: String(f.get('role')), body: String(f.get('body')), rating: String(f.get('rating')), order: String(f.get('order')), featured: f.get('featured') === 'on', logo: String(f.get('logo')) } }); setEdit(null); await load(); } catch (x) { setErr((x as Error).message); }
  }
  const label = (s: string) => ({ approved: 'On the website', pending: 'Waiting for approval', rejected: 'Rejected', archived: 'Archived' } as Record<string, string>)[s] ?? s;
  if (!can('content.manage') || (!list && !err)) return null;
  return (<Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Client testimonials</h2>
    <p className="text-sm">If you mark some as featured, only those appear on the home page. Otherwise all approved ones do. Lower order numbers come first.</p>
    {err && <Alert>{err}</Alert>}
    {list?.length === 0 && <p>No testimonials have been submitted.</p>}
    {list && list.length > 0 && <ul className="divide-y divide-line">{list.map((t) => <li key={t.id} className="grid gap-2 py-3">
      <span className="break-words">{t.rating ? `${'★'.repeat(t.rating)}${'☆'.repeat(5 - t.rating)} ` : ''}{t.body}</span>
      <span className="text-sm">{t.author}{t.role ? `, ${t.role}` : ''} · {t.client} · <Badge tone={t.status === 'approved' ? 'green' : t.status === 'pending' ? 'grey' : 'red'}>{label(t.status)}</Badge>{t.featured ? ' · Featured' : ''}</span>
      <span className="text-sm">Submitted {fmtShort(t.submittedAt)}{t.decidedAt ? ` · Decided ${fmtShort(t.decidedAt)}` : ''}</span>
      {edit?.id === t.id && <form key={t.id} className="grid gap-2" onSubmit={save}>
        <input aria-label="Name" name="author" className="field" defaultValue={t.author} maxLength={80} required /><input aria-label="Role or business" name="role" className="field" defaultValue={t.role ?? ''} maxLength={100} />
        <textarea aria-label="Text" name="body" className="field" rows={4} defaultValue={t.body} minLength={20} maxLength={600} required />
        <select aria-label="Rating" name="rating" className="field" defaultValue={t.rating ?? ''}><option value="">No rating</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}</select>
        <input aria-label="Order" name="order" className="field" inputMode="numeric" defaultValue={t.order} /><input aria-label="Logo or photo link" name="logo" className="field" placeholder="Logo or photo (https, assets/ or media/)" defaultValue={t.logo} />
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="featured" defaultChecked={t.featured} />Feature on the home page</label>
        <div className="flex gap-2"><button className="btn btn-primary min-h-11 flex-1">Save</button><button type="button" className="btn btn-ghost min-h-11 flex-1" onClick={() => setEdit(null)}>Cancel</button></div></form>}
      <span className="flex flex-wrap gap-2"><button className="btn btn-primary min-h-11" disabled={t.status === 'approved'} onClick={() => decide(t.id, 'approved')}>Approve</button>
        <button className="btn btn-ghost min-h-11" disabled={t.status === 'rejected'} onClick={() => decide(t.id, 'rejected')}>{t.status === 'approved' ? 'Take down' : 'Reject'}</button>
        <button className="btn btn-ghost min-h-11" disabled={t.status === 'archived'} onClick={() => decide(t.id, 'archived')}>Archive</button>
        <button className="btn btn-ghost min-h-11" onClick={() => setEdit(t)}>Edit</button></span></li>)}</ul>}
  </Card>);
}
const fmtShort = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
