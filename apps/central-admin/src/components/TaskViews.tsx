import { apiUrl, downloadFile, ApiError } from '../api';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card } from '../ui';

export function TaskComments({ id, title }: { id: number; title: string }) {
  const { can } = useAuth(); const [list, setList] = useState<any[] | null>(null); const [open, setOpen] = useState(false); const [err, setErr] = useState('');
  const load = () => api(`/admin/tasks/${id}/comments`).then((r) => setList(r.comments)).catch((e) => setErr(e.message));
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; setErr('');
    try { await api(`/admin/tasks/${id}/comments`, { method: 'POST', body: { body: String(new FormData(form).get('body')) } }); form.reset(); await load(); } catch (x) { setErr((x as Error).message); }
  }
  return (<div>
    <button type="button" className="min-h-11 underline" aria-expanded={open} onClick={() => { setOpen(!open); if (!list) void load(); }}>Comments</button>
    {open && <div className="grid gap-2">
      {err && <Alert>{err}</Alert>}
      {list?.length === 0 && <p className="text-sm">No comments yet.</p>}
      {list?.map((c) => <p key={c.id} className="rounded-lg bg-subtle p-2 text-sm break-words"><strong>{c.author}</strong> · {fmtDate(c.createdAt)}<br />{c.body}</p>)}
      {can('projects.write') && <form className="grid gap-2" onSubmit={add}><textarea name="body" aria-label={`Comment on ${title}`} className="field" rows={2} maxLength={1000} required /><button className="btn btn-primary">Add comment</button></form>}
    </div>}
  </div>);
}

export function TaskAttachments({ id }: { id: number }) {
  const { can } = useAuth(); const [list, setList] = useState<any[] | null>(null); const [open, setOpen] = useState(false); const [err, setErr] = useState('');
  const load = () => api(`/admin/tasks/${id}/attachments`).then((r) => setList(r.attachments)).catch((e) => setErr(e.message));
  async function add(file: File) {
    setErr('');
    try { const res = await fetch(apiUrl(`/admin/tasks/${id}/attachments?filename=${encodeURIComponent(file.name)}`), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/octet-stream' }, body: file }); const d = await res.json().catch(() => ({})); if (!res.ok) throw new ApiError(d.error ?? 'Could not upload the file.', res.status, {}, d); await load(); } catch (x) { setErr((x as Error).message); }
  }
  return (<div><button type="button" className="min-h-11 underline" aria-expanded={open} onClick={() => { setOpen(!open); if (!list) void load(); }}>Attachments{list ? ` (${list.length})` : ''}</button>
    {open && <div className="grid gap-2">{err && <Alert>{err}</Alert>}{list?.length === 0 && <p className="text-sm">No files attached.</p>}
      {list?.map((a) => <p key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-subtle p-2 text-sm break-words"><span>{a.filename} · {(a.size / 1024).toFixed(0)} KB</span>
        <span className="flex gap-2"><button type="button" className="btn btn-ghost min-h-11" onClick={() => downloadFile(`/admin/tasks/${id}/attachments/${a.id}/download`, a.filename).catch((e) => setErr(e.message))}>Download</button>
          {can('projects.write') && <button type="button" className="btn btn-ghost min-h-11" onClick={() => api(`/admin/tasks/${id}/attachments/${a.id}`, { method: 'DELETE' }).then(load).catch((e) => setErr(e.message))}>Remove</button>}</span></p>)}
      {can('projects.write') && <label className="btn btn-ghost inline-flex min-h-11 cursor-pointer items-center">Attach a file (PDF, image, Office file, text, up to 5 MB)<input type="file" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void add(f); e.target.value = ''; }} /></label>}</div>}</div>);
}

const COLS = ['todo', 'in_progress', 'done'];
export function Board({ tasks, onMove }: { tasks: any[]; onMove: (id: number, status: string) => void }) {
  const { can } = useAuth();
  return (<div className="grid gap-3 lg:grid-cols-3">{COLS.map((s, ci) => <Card key={s} className="grid content-start gap-3">
    <h2 className="text-lg font-bold text-heading">{label(s)} ({tasks.filter((t) => t.status === s).length})</h2>
    {tasks.filter((t) => t.status === s).map((t) => <div key={t.id} className="grid gap-1 rounded-xl border border-line p-3">
      <span className="font-semibold break-words">{t.title}</span>
      <span className="text-sm break-words"><Link className="underline" to={`/projects/${t.projectId}`}>{t.projectName}</Link>{t.dueDate ? ` · Due ${fmtDate(t.dueDate)}` : ''}</span>
      <div className="flex flex-wrap gap-2">{t.overdue && <Badge tone="red">Overdue</Badge>}<Badge tone={t.priority === 'high' ? 'red' : 'grey'}>{label(t.priority)}</Badge></div>
      {can('projects.write') && <div className="flex gap-2">
        {ci > 0 && <button className="btn btn-ghost min-h-11 flex-1" onClick={() => onMove(t.id, COLS[ci - 1])}>← {label(COLS[ci - 1])}</button>}
        {ci < 2 && <button className="btn btn-ghost min-h-11 flex-1" onClick={() => onMove(t.id, COLS[ci + 1])}>{label(COLS[ci + 1])} →</button>}</div>}
      <TaskComments id={t.id} title={t.title} />
      <TaskAttachments id={t.id} />
    </div>)}
  </Card>)}</div>);
}

export function Calendar({ tasks }: { tasks: any[] }) {
  const [m, setM] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7));
  const [y, mo] = m.split('-').map(Number); const first = new Date(Date.UTC(y, mo - 1, 1)); const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const shift = (n: number) => { const d = new Date(Date.UTC(y, mo - 1 + n, 1)); setM(d.toISOString().slice(0, 7)); };
  const byDay = (n: number) => tasks.filter((t) => t.dueDate === `${m}-${String(n).padStart(2, '0')}`);
  const cell = (t: any) => <li key={t.id} className="break-words text-sm"><Link className="underline" to={`/projects/${t.projectId}`}>{t.title}</Link>{t.status === 'done' ? ' ✓' : ''}</li>;
  const nums = Array.from({ length: days }, (_, i) => i + 1);
  return (<Card className="grid gap-3">
    <div className="flex items-center justify-between gap-2"><button className="btn btn-ghost min-h-11" onClick={() => shift(-1)}>← Previous</button>
      <h2 className="text-lg font-bold text-heading">{first.toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h2>
      <button className="btn btn-ghost min-h-11" onClick={() => shift(1)}>Next →</button></div>
    <div className="hidden grid-cols-7 gap-1 sm:grid">
      {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <strong key={d} className="text-center text-sm">{d}</strong>)}
      {Array.from({ length: (first.getUTCDay() + 6) % 7 }, (_, i) => <div key={`b${i}`} />)}
      {nums.map((n) => <div key={n} className="min-h-20 rounded-lg border border-line p-1"><span className="text-xs text-muted">{n}</span><ul>{byDay(n).map(cell)}</ul></div>)}
    </div>
    <ul className="grid gap-2 sm:hidden">{nums.filter((n) => byDay(n).length).map((n) => <li key={n}><strong>{n} {first.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' })}</strong><ul>{byDay(n).map(cell)}</ul></li>)}</ul>
    {tasks.every((t) => !t.dueDate?.startsWith(m)) && <p>No tasks are due this month.</p>}
  </Card>);
}
