import { Contracts } from '../components/Contracts';
import { ClientOverview } from '../components/ClientOverview';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, fmtDate } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, EmptyState, Field, Spinner } from '../ui';
import { ask } from '../components/overlay';
import { NoteForm, Timeline } from './LeadDetail';
import { ClientPortalSection } from './PortalAdmin';

function ClientForm({ initial, onSaved, submitLabel }: { initial?: any; onSaved: (id?: number) => void; submitLabel: string }) {
  const [fields, setFields] = useState<Record<string, string>>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const v = (k: string, d = '') => (initial?.[k] ?? d) as string;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setFields({}); setBusy(true); const d = new FormData(e.currentTarget);
    const body: Record<string, unknown> = { name: d.get('name'), company: d.get('company'), email: d.get('email'), phone: d.get('phone'), status: d.get('status'), notes: d.get('notes') };
    if (initial) for (const k of ['company', 'email', 'phone', 'notes']) if (body[k] === '') body[k] = null;
    try { const r = initial ? await api(`/admin/clients/${initial.id}`, { method: 'PATCH', body }) : await api('/admin/clients', { method: 'POST', body }); onSaved((r as any).id); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save.'); }
    setBusy(false);
  }
  const f = (id: string) => ({ id, name: id, className: 'field', 'aria-invalid': fields[id] ? true : undefined, 'aria-describedby': fields[id] ? `${id}-err` : undefined } as const);
  return (
    <form onSubmit={submit} className="grid gap-3" aria-label="Client form">
      {err && <Alert>{err}</Alert>}
      <Field id="name" label="Name" error={fields.name}><input {...f('name')} required defaultValue={v('name')} /></Field>
      <Field id="company" label="Company" error={fields.company}><input {...f('company')} defaultValue={v('company')} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="phone" label="Phone" error={fields.phone}><input {...f('phone')} type="tel" defaultValue={v('phone')} /></Field>
        <Field id="email" label="Email" error={fields.email}><input {...f('email')} type="email" defaultValue={v('email')} /></Field>
      </div>
      <Field id="status" label="Status" error={fields.status}><select {...f('status')} defaultValue={v('status', 'active')}><option value="active">Active</option><option value="inactive">Inactive</option></select></Field>
      <Field id="notes" label="Notes" error={fields.notes}><textarea {...f('notes')} rows={3} defaultValue={v('notes')} /></Field>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}

export function Clients() {
  const { can } = useAuth(); const nav = useNavigate();
  const [q, setQ] = useState(''); const [archived, setArchived] = useState(false); const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => { const p = new URLSearchParams(); if (q) p.set('search', q); if (archived) p.set('archived', '1'); api(`/admin/clients?${p}`).then(setData).catch((e) => setErr(e.message)); }, 250);
    return () => clearTimeout(t);
  }, [q, archived]);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1>Clients</h1>
        {can('clients.write') && <button className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add client'}</button>}</div>
      {adding && <Card><h2 className="text-xl font-bold text-heading mb-3">New client</h2><ClientForm submitLabel="Save client" onSaved={(id) => nav(`/clients/${id}`)} /></Card>}
      <Card className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><label htmlFor="cq" className="font-semibold block">Search</label><input id="cq" type="search" className="field" placeholder="Name, email, phone or company" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <label className="flex items-center gap-3 min-h-11 sm:self-end"><input type="checkbox" className="size-5" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Show archived</label>
      </Card>
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <Card>{data.clients.length === 0 ? <EmptyState icon="users">No clients yet. Convert a won lead, or add one directly.</EmptyState> :
        <ul className="divide-y divide-line">{data.clients.map((c: any) => (
          <li key={c.id}><Link to={`/clients/${c.id}`} className="list-row"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{c.name}{c.company ? <span className="font-normal"> · {c.company}</span> : null}</span>
            <Badge tone={c.status === 'active' ? 'green' : 'grey'}>{c.status}</Badge></div><p className="text-sm">{[c.phone, c.email].filter(Boolean).join(' · ')}</p></Link></li>))}</ul>}</Card>}
    </div>
  );
}

export function ClientDetail() {
  const { id } = useParams(); const { can } = useAuth();
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [editing, setEditing] = useState(false);
  const load = useCallback(() => api(`/admin/clients/${id}`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Action failed.'); } };
  if (err && !d) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/clients" className="underline">Back to clients</Link></div>;
  if (!d) return <Spinner />;
  const c = d.client; const write = can('clients.write');
  return (
    <div className="grid gap-4">
      <Link to="/clients" className="inline-flex min-h-11 items-center underline">All clients</Link>
      {err && <Alert>{err}</Alert>}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2"><div><h1>{c.name}</h1>{c.company && <p>{c.company}</p>}</div>
          <div className="flex gap-2">{c.archivedAt && <Badge tone="grey">Archived</Badge>}<Badge tone={c.status === 'active' ? 'green' : 'grey'}>{c.status}</Badge></div></div>
        <dl className="mt-4 grid gap-2 sm:grid-cols-2">
          {c.phone && <div><dt className="text-sm text-muted">Phone</dt><dd><a className="underline inline-flex min-h-11 items-center" href={`tel:${c.phone}`}>{c.phone}</a></dd></div>}
          {c.email && <div><dt className="text-sm text-muted">Email</dt><dd className="break-all"><a className="underline inline-flex min-h-11 items-center" href={`mailto:${c.email}`}>{c.email}</a></dd></div>}
          <div><dt className="text-sm text-muted">Client since</dt><dd>{fmtDate(String(c.createdAt).slice(0, 10))}</dd></div>
          {c.sourceLeadId && <div><dt className="text-sm text-muted">Came from</dt><dd><Link className="underline inline-flex min-h-11 items-center" to={`/leads/${c.sourceLeadId}`}>Lead #{c.sourceLeadId}</Link></dd></div>}
        </dl>
        {c.notes && <p className="mt-3 rounded-lg bg-subtle p-3 whitespace-pre-wrap break-words">{c.notes}</p>}
      </Card>
      <ClientOverview id={id!} />
      {can('proposals.read') && <Contracts clientId={id!} />}
      {write && <Card className="grid gap-3"><div className="flex flex-col sm:flex-row gap-3">
        <button className="btn btn-ghost text-heading" onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit details'}</button>
        {c.archivedAt ? <button className="btn btn-ghost text-heading" onClick={() => act(() => api(`/admin/clients/${c.id}/restore`, { method: 'POST', body: {} }))}>Restore</button>
          : <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask('Archive this client? You can restore them later.')) act(() => api(`/admin/clients/${c.id}/archive`, { method: 'POST', body: {} })); }}>Archive</button>}</div>
        {editing && <ClientForm initial={c} submitLabel="Save changes" onSaved={() => { setEditing(false); load(); }} />}</Card>}
      {write && <Card><h2 className="text-xl font-bold text-heading mb-3">Add a note</h2><NoteForm path={`/admin/clients/${c.id}/notes`} onAdded={load} /></Card>}
      <ClientPortalSection clientId={c.id} />
      <Card><h2 className="text-xl font-bold text-heading mb-3">Communication history</h2><Timeline items={d.notes} /></Card>
    </div>
  );
}
