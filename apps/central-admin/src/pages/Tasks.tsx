import { Board, Calendar, TaskAttachments, TaskComments } from '../components/TaskViews';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, fmtDate, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, PageHeader, Spinner, useTeam } from '../ui';

const msg = (x: unknown, d: string) => (x instanceof ApiError ? x.message : d);
const Stat = ({ n, t, tone }: { n: number; t: string; tone?: string }) => <div className="rounded-xl border border-line p-3 text-center"><p className={`text-3xl font-bold ${tone ?? 'text-heading'}`}>{n}</p><p className="text-sm">{t}</p></div>;

export default function Tasks() {
  const { can } = useAuth(); const canEdit = can('projects.write'); const team = useTeam();
  const [f, setF] = useState({ status: 'open', priority: '', assignee: '', overdue: '', q: '' }); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [saveErr, setSaveErr] = useState(''); const [view, setView] = useState<'list' | 'board' | 'calendar'>('list');
  const load = () => { const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v) as [string, string][]); api(`/admin/tasks/overview?${qs}`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(msg(e, 'Could not load tasks.'))); };
  useEffect(() => { load(); }, [f.status, f.priority, f.assignee, f.overdue]);
  const change = async (id: number, body: object) => { setSaveErr(''); try { await api(`/admin/tasks/${id}`, { method: 'PATCH', body }); load(); } catch (x) { setSaveErr(msg(x, 'Could not save that change.')); } };
  if (err) return <Alert>{err}</Alert>; if (!d) return <Spinner />;
  const s = d.summary;
  return (
    <div className="grid gap-4">
      <PageHeader title="Tasks" subtitle="Every task in every active project, in one place. Tasks are created inside projects." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5" aria-label="Company totals"><Stat n={s.open} t="Open" /><Stat n={s.overdue} t="Overdue" tone={s.overdue ? 'text-red-700' : undefined} /><Stat n={s.dueThisWeek} t="Due in 7 days" /><Stat n={s.unassigned} t="Unassigned" /><Stat n={s.done} t="Done" /></div>
      <Card>
        <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(e) => { e.preventDefault(); load(); }} aria-label="Filter tasks">
          <Field id="tq" label="Search"><input id="tq" className="field" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="task title" /></Field>
          <Field id="tstat" label="Status"><select id="tstat" className="field" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="open">Open</option><option value="">All</option><option value="todo">To do</option><option value="in_progress">In progress</option><option value="done">Done</option></select></Field>
          <Field id="tpri" label="Priority"><select id="tpri" className="field" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}><option value="">Any</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></Field>
          <Field id="tas" label="Assigned to"><select id="tas" className="field" value={f.assignee} onChange={(e) => setF({ ...f, assignee: e.target.value })}><option value="">Anyone</option><option value="me">Me</option><option value="none">Unassigned</option>{team.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}</select></Field>
          <div className="flex flex-wrap items-end gap-2"><label className="flex items-center gap-2 min-h-11"><input type="checkbox" className="h-5 w-5" checked={f.overdue === '1'} onChange={(e) => setF({ ...f, overdue: e.target.checked ? '1' : '' })} /> Overdue only</label><button className="btn btn-primary">Search</button></div>
        </form>
      </Card>
      <div className="flex gap-2" role="group" aria-label="View">{(['list', 'board', 'calendar'] as const).map((v) => <button key={v} aria-pressed={view === v} className={`btn min-h-11 flex-1 ${view === v ? 'btn-primary' : 'btn-ghost'}`} onClick={() => { setView(v); if (v !== 'list' && f.status === 'open') setF({ ...f, status: '' }); }}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div>
      {saveErr && <Alert>{saveErr}</Alert>}
      {view === 'board' && <Board tasks={d.tasks} onMove={(id, status) => change(id, { status })} />}
      {view === 'calendar' && <Calendar tasks={d.tasks} />}
      {view === 'list' && <Card>{d.tasks.length === 0 ? <p>No tasks match these filters.</p> : (
        <ul className="divide-y divide-line" aria-label="Tasks">{d.tasks.map((t: any) => (
          <li key={t.id} className="py-3 grid gap-1">
            <div className="flex flex-wrap items-center gap-2"><span className="font-semibold break-words">{t.title}</span>{t.overdue && <Badge tone="red">Overdue</Badge>}<Badge tone={t.priority === 'high' ? 'red' : 'grey'}>{label(t.priority)}</Badge></div>
            <p className="text-sm break-words"><Link className="underline" to={`/projects/${t.projectId}`}>{t.projectName}</Link> · {t.clientName}{t.businessUnitName ? ` · ${t.businessUnitName}` : ''}{t.dueDate ? ` · Due ${fmtDate(t.dueDate)}` : ' · No due date'}{!canEdit ? ` · ${label(t.status)} · ${t.assigneeName ?? 'Unassigned'}` : ''}</p>
            {canEdit && <div className="grid gap-2 sm:grid-cols-2">
              <select aria-label={`Status of ${t.title}`} className="field" value={t.status} onChange={(e) => change(t.id, { status: e.target.value })}>{['todo', 'in_progress', 'done'].map((x) => <option key={x} value={x}>{label(x)}</option>)}</select>
              <select aria-label={`Assignee of ${t.title}`} className="field" value={t.assigneeId ?? ''} onChange={(e) => change(t.id, { assigneeId: e.target.value || null })}><option value="">Unassigned</option>{team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></div>}
            <TaskComments id={t.id} title={t.title} />
            <TaskAttachments id={t.id} />
          </li>))}</ul>)}
        {d.truncated && <p className="text-sm mt-2">Showing the first {d.shown} tasks. Narrow the filters to see others.</p>}</Card>}
      <Card><h2 className="text-xl font-bold text-heading mb-3">Workload</h2>{d.workload.length === 0 ? <p>No open tasks are assigned to anyone.</p> : <ul className="divide-y divide-line" aria-label="Workload">{d.workload.map((w: any) => <li key={w.userId} className="py-2 flex flex-wrap justify-between gap-2"><span className="break-words">{w.name}</span><span>{w.open} open{w.overdue ? <> · <span className="text-red-700 font-semibold">{w.overdue} overdue</span></> : ''}</span></li>)}</ul>}<p className="text-sm mt-2">Counts people only. AI assistants do not have tasks in this system yet.</p></Card>
    </div>
  );
}
