import { ProjectBudget } from '../components/ProjectBudget';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, fmtDate, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, EmptyState, Field, PageHeader, Spinner, clientLabel, useClients, useDepartments, useTeam } from '../ui';
import { ask } from '../components/overlay';

const STATUSES = ['planning', 'active', 'on_hold', 'completed', 'cancelled'];
const tone = (s: string) => (s === 'active' ? 'plum' : s === 'completed' ? 'green' : 'grey') as 'plum' | 'green' | 'grey';

function useForm(onSave: (body: Record<string, unknown>) => Promise<unknown>) {
  const [fields, setFields] = useState<Record<string, string>>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = (build: (d: FormData) => Record<string, unknown>) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); setErr(''); setFields({}); setBusy(true);
    try { await onSave(build(new FormData(e.currentTarget))); } catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save.'); }
    setBusy(false);
  };
  const f = (id: string) => ({ id, name: id, className: 'field', 'aria-invalid': fields[id] ? true : undefined, 'aria-describedby': fields[id] ? `${id}-err` : undefined } as const);
  return { fields, err, busy, submit, f };
}

function ProjectForm({ initial, onSaved }: { initial?: any; onSaved: (id?: number) => void }) {
  const clients = useClients(); const team = useTeam(); const depts = useDepartments(); const v = (k: string, d = '') => (initial?.[k] ?? d) as string;
  const { fields, err, busy, submit, f } = useForm(async (body) => { const r = initial ? await api(`/admin/projects/${initial.id}`, { method: 'PATCH', body }) : await api('/admin/projects', { method: 'POST', body }); onSaved((r as any).id); });
  return (
    <form className="grid gap-3" aria-label="Project form" onSubmit={submit((d) => {
      const b: Record<string, unknown> = { name: d.get('name'), description: d.get('description'), status: d.get('status'), priority: d.get('priority'), startDate: d.get('startDate'), dueDate: d.get('dueDate'), ownerId: d.get('ownerId'), internalNotes: d.get('internalNotes'), divisionId: d.get('divisionId') };
      if (!initial) b.clientId = d.get('clientId'); else for (const k of ['description', 'startDate', 'dueDate', 'ownerId', 'internalNotes', 'divisionId']) if (b[k] === '') b[k] = null;
      return b; })}>
      {err && <Alert>{err}</Alert>}
      {!initial && <Field id="clientId" label="Client" error={fields.clientId}><select {...f('clientId')} required defaultValue=""><option value="" disabled>Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{clientLabel(c)}</option>)}</select></Field>}
      <Field id="name" label="Project name" error={fields.name}><input {...f('name')} required defaultValue={v('name')} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="status" label="Status" error={fields.status}><select {...f('status')} defaultValue={v('status', 'planning')}>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <Field id="priority" label="Priority" error={fields.priority}><select {...f('priority')} defaultValue={v('priority', 'medium')}>{['low', 'medium', 'high'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <Field id="startDate" label="Start date" error={fields.startDate}><input {...f('startDate')} type="date" defaultValue={v('startDate')} /></Field>
        <Field id="dueDate" label="Due date" error={fields.dueDate}><input {...f('dueDate')} type="date" defaultValue={v('dueDate')} /></Field>
      </div>
      <Field id="ownerId" label="Responsible person" error={fields.ownerId}><select {...f('ownerId')} defaultValue={v('ownerId')}><option value="">Not assigned</option>{team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></Field>
      <Field id="divisionId" label="Department" error={fields.divisionId}><select {...f('divisionId')} defaultValue={v('divisionId')}><option value="">Not set</option>{depts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      <Field id="description" label="Description" error={fields.description}><textarea {...f('description')} rows={3} defaultValue={v('description')} /></Field>
      <Field id="internalNotes" label="Internal notes (not shown to clients)" error={fields.internalNotes}><textarea {...f('internalNotes')} rows={3} defaultValue={v('internalNotes')} /></Field>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Create project'}</button>
    </form>
  );
}

export function Projects() {
  const { can } = useAuth(); const nav = useNavigate();
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [archived, setArchived] = useState(false); const [adding, setAdding] = useState(false);
  const [data, setData] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => {
    const t = setTimeout(() => { const p = new URLSearchParams(); if (q) p.set('search', q); if (status) p.set('status', status); if (archived) p.set('archived', '1'); api(`/admin/projects?${p}`).then(setData).catch((e) => setErr(e.message)); }, 250);
    return () => clearTimeout(t);
  }, [q, status, archived]);
  return (
    <div className="grid gap-4">
      <PageHeader title="Projects" actions={can('projects.write') && <button className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'New project'}</button>} />
      {adding && <Card><h2 className="text-xl font-bold text-heading mb-3">New project</h2><ProjectForm onSaved={(id) => nav(`/projects/${id}`)} /></Card>}
      <Card className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><label htmlFor="pq" className="font-semibold block">Search</label><input id="pq" type="search" className="field" placeholder="Project or client name" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div><label htmlFor="ps" className="font-semibold block">Status</label><select id="ps" className="field" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></div>
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Show archived</label>
      </Card>
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <Card>{data.projects.length === 0 ? <EmptyState icon="briefcase">No projects yet. Create one for a client to start tracking milestones and tasks.</EmptyState> :
        <ul className="divide-y divide-line">{data.projects.map((p: any) => (
          <li key={p.id}><Link to={`/projects/${p.id}`} className="list-row">
            <div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{p.name}<span className="font-normal"> · {p.clientName}</span></span><Badge tone={tone(p.status)}>{label(p.status)}</Badge></div>
            <p className="text-sm mt-1">Tasks {p.taskDone}/{p.taskTotal}{p.dueDate ? ` · Due ${fmtDate(p.dueDate)}` : ''}{p.overdue ? ' (overdue)' : ''}{p.ownerName ? ` · ${p.ownerName}` : ''}</p>
            {p.taskTotal > 0 && <div className="h-1.5 rounded-full bg-subtle mt-2 overflow-hidden" role="img" aria-label={`${p.taskDone} of ${p.taskTotal} tasks done`}><div className="h-1.5 rounded-full bg-plum" style={{ width: `${Math.round((p.taskDone / p.taskTotal) * 100)}%` }} /></div>}</Link></li>))}</ul>}</Card>}
    </div>
  );
}

export function ProjectDetail() {
  const { id } = useParams(); const { can } = useAuth(); const team = useTeam();
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [editing, setEditing] = useState(false);
  const load = useCallback(() => api(`/admin/projects/${id}`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Action failed.'); } };
  const ms = useForm(async (body) => { await api(`/admin/projects/${id}/milestones`, { method: 'POST', body }); await load(); });
  const tk = useForm(async (body) => { await api(`/admin/projects/${id}/tasks`, { method: 'POST', body }); await load(); });
  if (err && !d) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/projects" className="underline">Back to projects</Link></div>;
  if (!d) return <Spinner />;
  const p = d.project; const w = can('projects.write');
  return (
    <div className="grid gap-4">
      <Link to="/projects" className="inline-flex min-h-11 items-center underline">All projects</Link>
      {err && <Alert>{err}</Alert>}
      <Card>
        <div className="flex flex-wrap justify-between gap-2"><div><h1>{p.name}</h1><p><Link className="underline inline-flex min-h-11 items-center" to={`/clients/${p.clientId}`}>{p.clientName}</Link></p></div>
          <div className="flex gap-2">{p.archivedAt && <Badge tone="grey">Archived</Badge>}<Badge tone={tone(p.status)}>{label(p.status)}</Badge><Badge tone="grey">{label(p.priority)} priority</Badge></div></div>
        <p className="mt-3 text-sm">{[p.startDate && `Starts ${fmtDate(p.startDate)}`, p.dueDate && `Due ${fmtDate(p.dueDate)}${p.overdue ? ' (overdue)' : ''}`, p.divisionName && `Department: ${p.divisionName}`, p.ownerName && `Responsible: ${p.ownerName}`].filter(Boolean).join(' · ')}</p>
        {p.description && <p className="mt-3 whitespace-pre-wrap break-words">{p.description}</p>}
        {p.internalNotes && <p className="mt-3 rounded-lg bg-subtle p-3 whitespace-pre-wrap break-words"><strong>Internal notes: </strong>{p.internalNotes}</p>}
      </Card>
      {w && <Card className="grid gap-3">
        <div><label htmlFor="pstat" className="font-semibold block">Status</label><select id="pstat" className="field" value={p.status} onChange={(e) => act(() => api(`/admin/projects/${p.id}`, { method: 'PATCH', body: { status: e.target.value } }))}>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></div>
        <label className="flex items-start gap-3 min-h-11"><input type="checkbox" className="size-5 mt-1" checked={p.clientVisible} onChange={(e) => act(() => api(`/admin/projects/${p.id}`, { method: 'PATCH', body: { clientVisible: e.target.checked } }))} /><span>Show this project in the client portal (milestones and shared files only; internal notes and tasks are never shown)</span></label>
        <div className="flex flex-col sm:flex-row gap-3"><button className="btn btn-ghost text-heading" onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit project'}</button>
          {p.archivedAt ? <button className="btn btn-ghost text-heading" onClick={() => act(() => api(`/admin/projects/${p.id}/restore`, { method: 'POST', body: {} }))}>Restore</button>
            : <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask('Archive this project? You can restore it later.')) act(() => api(`/admin/projects/${p.id}/archive`, { method: 'POST', body: {} })); }}>Archive</button>}</div>
        {editing && <ProjectForm initial={p} onSaved={() => { setEditing(false); load(); }} />}
      </Card>}
      {can('finance.read') && <ProjectBudget id={id!} />}
      <Card><h2 className="text-xl font-bold text-heading mb-3">Milestones and deliverables</h2>
        {d.milestones.length === 0 ? <p>No milestones yet.</p> : <ul className="divide-y divide-line">{d.milestones.map((m: any) => (
          <li key={m.id} className="py-2 flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-start gap-3 min-h-11"><input type="checkbox" className="size-5 mt-1.5" checked={m.status === 'done'} disabled={!w} onChange={(e) => act(() => api(`/admin/milestones/${m.id}`, { method: 'PATCH', body: { status: e.target.checked ? 'done' : 'pending' } }))} />
              <span><span className={m.status === 'done' ? 'line-through' : 'font-semibold'}>{m.title}</span>{m.dueDate && <span className="block text-sm">Due {fmtDate(m.dueDate)}</span>}</span></label>
            {w && <button className="btn btn-ghost text-heading" aria-label={`Delete milestone ${m.title}`} onClick={async () => { if (await ask('Delete this milestone?')) act(() => api(`/admin/milestones/${m.id}`, { method: 'DELETE' })); }}>Delete</button>}</li>))}</ul>}
        {w && <form className="grid gap-3 mt-4 border-t border-line pt-4" aria-label="Add milestone" onSubmit={ms.submit((fd) => ({ title: fd.get('mtitle'), dueDate: fd.get('mdue') }))}>
          {ms.err && <Alert>{ms.err}</Alert>}
          <Field id="mtitle" label="New milestone"><input id="mtitle" name="mtitle" className="field" required /></Field>
          <Field id="mdue" label="Due date"><input id="mdue" name="mdue" type="date" className="field" /></Field>
          <button className="btn btn-ghost text-heading" disabled={ms.busy}>Add milestone</button></form>}
      </Card>
      <Card><h2 className="text-xl font-bold text-heading mb-3">Tasks</h2>
        {d.tasks.length === 0 ? <p>No tasks yet.</p> : <ul className="divide-y divide-line">{d.tasks.map((t: any) => (
          <li key={t.id} className="py-3 grid gap-2">
            <div className="flex flex-wrap justify-between gap-2"><span className={t.status === 'done' ? 'line-through' : 'font-semibold'}>{t.title}</span>{t.overdue && <Badge tone="red">Overdue</Badge>}</div>
            <p className="text-sm">{[t.assigneeName, t.dueDate && `Due ${fmtDate(t.dueDate)}`, `${label(t.priority)} priority`].filter(Boolean).join(' · ')}</p>
            {w && <div className="grid gap-2 sm:grid-cols-3">
              <select aria-label={`Status of ${t.title}`} className="field" value={t.status} onChange={(e) => act(() => api(`/admin/tasks/${t.id}`, { method: 'PATCH', body: { status: e.target.value } }))}>{['todo', 'in_progress', 'done'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>
              <select aria-label={`Assignee of ${t.title}`} className="field" value={t.assigneeId ?? ''} onChange={(e) => act(() => api(`/admin/tasks/${t.id}`, { method: 'PATCH', body: { assigneeId: e.target.value || null } }))}><option value="">Unassigned</option>{team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select>
              <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask('Delete this task?')) act(() => api(`/admin/tasks/${t.id}`, { method: 'DELETE' })); }}>Delete task</button></div>}</li>))}</ul>}
        {w && <form className="grid gap-3 mt-4 border-t border-line pt-4" aria-label="Add task" onSubmit={tk.submit((fd) => ({ title: fd.get('ttitle'), assigneeId: fd.get('tassignee'), dueDate: fd.get('tdue'), priority: fd.get('tprio'), milestoneId: fd.get('tms') }))}>
          {tk.err && <Alert>{tk.err}</Alert>}
          <Field id="ttitle" label="New task"><input id="ttitle" name="ttitle" className="field" required /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="tassignee" label="Assign to"><select id="tassignee" name="tassignee" className="field" defaultValue=""><option value="">Unassigned</option>{team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></Field>
            <Field id="tdue" label="Due date"><input id="tdue" name="tdue" type="date" className="field" /></Field>
            <Field id="tprio" label="Priority"><select id="tprio" name="tprio" className="field" defaultValue="medium">{['low', 'medium', 'high'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
            <Field id="tms" label="Milestone"><select id="tms" name="tms" className="field" defaultValue=""><option value="">None</option>{d.milestones.map((m: any) => <option key={m.id} value={m.id}>{m.title}</option>)}</select></Field></div>
          <button className="btn btn-ghost text-heading" disabled={tk.busy}>Add task</button></form>}
      </Card>
    </div>
  );
}
