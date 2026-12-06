import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, fmtDate, fmtDateTime, inr } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Spinner } from '../ui';
import { ask } from '../components/overlay';
import { LeadForm } from './Leads';

export function Timeline({ items }: { items: any[] }) {
  if (!items.length) return <p>No notes yet.</p>;
  return <ul className="grid gap-3">{items.map((a) => (
    <li key={a.id} className="border-l-4 border-line pl-3"><p className="text-sm text-muted">{fmtDateTime(a.createdAt)} · {a.author ?? 'System'} · {a.type.replace('_', ' ')}</p><p className="whitespace-pre-wrap break-words">{a.body}</p></li>))}</ul>;
}

export function NoteForm({ path, onAdded }: { path: string; onAdded: () => void }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setErr(''); setBusy(true);
    try { await api(path, { method: 'POST', body: { type: d.get('type'), body: d.get('body') } }); form.reset(); onAdded(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
    setBusy(false);
  }
  return (
    <form onSubmit={submit} className="grid gap-3" aria-label="Add note">
      {err && <Alert>{err}</Alert>}
      <label htmlFor="ntype" className="font-semibold">Type</label>
      <select id="ntype" name="type" className="field">{['note', 'call', 'email', 'whatsapp', 'meeting'].map((t) => <option key={t}>{t}</option>)}</select>
      <label htmlFor="nbody" className="font-semibold">What happened?</label>
      <textarea id="nbody" name="body" rows={3} required maxLength={2000} className="field" />
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add note'}</button>
    </form>
  );
}

export default function LeadDetail() {
  const { id } = useParams(); const nav = useNavigate(); const { can } = useAuth();
  const [d, setD] = useState<any>(null); const [stages, setStages] = useState<any[]>([]); const [err, setErr] = useState(''); const [editing, setEditing] = useState(false); const [converting, setConverting] = useState(false);
  const load = useCallback(() => api(`/admin/leads/${id}`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); api('/admin/pipeline/stages').then((r) => setStages(r.stages)).catch(() => undefined); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Action failed.'); } };
  if (err && !d) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/leads" className="underline">Back to leads</Link></div>;
  if (!d) return <Spinner />;
  const l = d.lead; const write = can('leads.write');
  return (
    <div className="grid gap-4">
      <Link to="/leads" className="inline-flex min-h-11 items-center underline">All leads</Link>
      {err && <Alert>{err}</Alert>}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2"><div><h1>{l.name}</h1>{l.company && <p>{l.company}</p>}</div>
          <div className="flex gap-2">{l.archivedAt && <Badge tone="grey">Archived</Badge>}<Badge tone={l.stage.isWon ? 'green' : l.stage.isLost ? 'grey' : 'plum'}>{l.stage.name}</Badge></div></div>
        <dl className="mt-4 grid gap-2 sm:grid-cols-2">
          {l.phone && <div><dt className="text-sm text-muted">Phone</dt><dd><a className="underline inline-flex min-h-11 items-center" href={`tel:${l.phone}`}>{l.phone}</a></dd></div>}
          {l.email && <div><dt className="text-sm text-muted">Email</dt><dd className="break-all"><a className="underline inline-flex min-h-11 items-center" href={`mailto:${l.email}`}>{l.email}</a></dd></div>}
          <div><dt className="text-sm text-muted">Service</dt><dd>{l.service}</dd></div>
          <div><dt className="text-sm text-muted">Estimated value</dt><dd>{l.estimatedValue != null ? inr(l.estimatedValue) : 'Not set'}</dd></div>
          <div><dt className="text-sm text-muted">Next follow-up</dt><dd>{l.nextFollowUp ? fmtDate(l.nextFollowUp) : 'Not set'}</dd></div>
          <div><dt className="text-sm text-muted">Source</dt><dd>{l.source}</dd></div>
          {l.divisionName && <div><dt className="text-sm text-muted">Department</dt><dd>{l.divisionName}</dd></div>}
          {l.assignedName && <div><dt className="text-sm text-muted">Assigned to</dt><dd>{l.assignedName}</dd></div>}
        </dl>
        {l.message && <p className="mt-3 rounded-lg bg-subtle p-3 whitespace-pre-wrap break-words">{l.message}</p>}
        {l.convertedClientId && <p className="mt-1"><Link className="underline font-semibold inline-flex min-h-11 items-center" to={`/clients/${l.convertedClientId}`}>View client record</Link></p>}
      </Card>
      {write && (
        <Card className="grid gap-3">
          <div><label htmlFor="stage" className="font-semibold block">Stage</label>
            <select id="stage" className="field" value={l.stage.key} disabled={!!l.archivedAt} onChange={(e) => act(() => api(`/admin/leads/${l.id}/stage`, { method: 'POST', body: { stage: e.target.value } }))}>
              {stages.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></div>
          <div className="flex flex-col sm:flex-row gap-3">
            <button className="btn btn-ghost text-heading" onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit details'}</button>
            {can('clients.write') && !l.convertedClientId && !l.archivedAt && <button className="btn btn-primary" onClick={() => setConverting(!converting)}>{converting ? 'Close' : 'Convert to client'}</button>}
            {l.archivedAt ? <button className="btn btn-ghost text-heading" onClick={() => act(() => api(`/admin/leads/${l.id}/restore`, { method: 'POST', body: {} }))}>Restore</button>
              : <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask('Archive this lead? You can restore it later.')) act(() => api(`/admin/leads/${l.id}/archive`, { method: 'POST', body: {} })); }}>Archive</button>}
          </div>
          {converting && <ConvertPanel lead={l} canProject={can('projects.write')} onDone={(clientId, projectId) => nav(projectId ? `/projects/${projectId}` : `/clients/${clientId}`)} />}
          {editing && <LeadForm initial={l} submitLabel="Save changes" onSaved={() => { setEditing(false); load(); }} />}
        </Card>)}
      {write && <Card><h2 className="text-xl font-bold text-heading mb-3">Add a note</h2><NoteForm path={`/admin/leads/${l.id}/notes`} onAdded={load} /></Card>}
      <Card><h2 className="text-xl font-bold text-heading mb-3">History</h2><Timeline items={d.activities} /></Card>
    </div>
  );
}

function ConvertPanel({ lead, canProject, onDone }: { lead: any; canProject: boolean; onDone: (clientId: number, projectId: number | null) => void }) {
  const [withProject, setWithProject] = useState(false); const [pname, setPname] = useState(`Website for ${lead.company || lead.name}`);
  const [dups, setDups] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function go(extra: object = {}) {
    setErr(''); setBusy(true);
    try { const r = await api(`/admin/leads/${lead.id}/convert`, { method: 'POST', body: { ...extra, ...(withProject ? { project: { name: pname } } : {}) } }); onDone(r.clientId, r.projectId ?? null); }
    catch (x) { if (x instanceof ApiError && x.status === 409 && x.data?.duplicates) setDups(x.data.duplicates); else setErr(x instanceof ApiError ? x.message : 'Could not convert.'); }
    setBusy(false);
  }
  return (
    <div className="mt-3 grid gap-3 rounded-lg border border-line bg-subtle p-3" role="group" aria-label="Convert to client">
      {err && <Alert>{err}</Alert>}
      {dups ? <>
        <p className="font-semibold">A similar client already exists. Is this the same customer?</p>
        <ul className="grid gap-2">{dups.map((c) => <li key={c.id} className="rounded-lg bg-surface p-3"><p className="font-semibold break-words">{c.name}{c.company ? ` · ${c.company}` : ''}</p><p className="text-sm break-words">{[c.email, c.phone].filter(Boolean).join(' · ')}</p>
          <button className="btn btn-primary mt-2" disabled={busy} onClick={() => go({ linkToClientId: c.id })}>Use this client</button></li>)}</ul>
        <button className="btn btn-ghost text-heading justify-self-start" disabled={busy} onClick={() => go({ createNew: true })}>No, create a new client</button>
      </> : <>
        <p>This creates a client record from the lead and marks the lead as won.</p>
        {canProject && <label className="flex items-center gap-2 min-h-11"><input type="checkbox" className="size-6" checked={withProject} onChange={(e) => setWithProject(e.target.checked)} />Also create a first project</label>}
        {withProject && <div><label htmlFor="pname" className="font-semibold">Project name</label><input id="pname" className="field" value={pname} onChange={(e) => setPname(e.target.value)} minLength={2} maxLength={150} /></div>}
        <button className="btn btn-primary justify-self-start" disabled={busy || (withProject && pname.trim().length < 2)} onClick={() => go()}>Convert</button>
      </>}
    </div>
  );
}
