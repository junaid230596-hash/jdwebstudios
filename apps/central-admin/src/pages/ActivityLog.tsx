import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDateTime, todayIST } from '../api';
import { Alert, Card, Field, Spinner } from '../ui';

const nice = (a: string) => a.replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase());
const detail = (m: Record<string, unknown>) => Object.entries(m ?? {}).map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ').slice(0, 220);

export default function ActivityLog() {
  const blank = { from: '', to: '', action: '', userId: '', q: '' };
  const [form, setForm] = useState(blank); const [applied, setApplied] = useState(blank); const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null); const [choices, setChoices] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api('/admin/audit-logs/choices').then(setChoices).catch(() => undefined); }, []);
  useEffect(() => {
    setData(null); setErr('');
    const qs = new URLSearchParams({ page: String(page), pageSize: '25', ...Object.fromEntries(Object.entries(applied).filter(([, v]) => v)) }).toString();
    api(`/admin/audit-logs?${qs}`).then(setData).catch((e) => setErr(e instanceof ApiError ? e.message : 'Could not load the activity log.'));
  }, [applied, page]);
  const submit = (e: FormEvent) => { e.preventDefault(); setPage(1); setApplied(form); };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1; const today = todayIST();
  return (
    <div className="grid gap-4">
      <div><h1 className="text-3xl font-bold text-plum">Activity log</h1><p>Sign-ins, money changes, exports, access changes and more. Passwords and keys are never written here. Times are Indian time.</p></div>
      <Card>
        <form onSubmit={submit} className="grid gap-3" aria-label="Filter the activity log">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="afrom" label="From"><input id="afrom" type="date" className="field" value={form.from} max={form.to || today} onChange={(e) => setForm({ ...form, from: e.target.value })} /></Field>
            <Field id="ato" label="To"><input id="ato" type="date" className="field" value={form.to} min={form.from} max={today} onChange={(e) => setForm({ ...form, to: e.target.value })} /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="aaction" label="What happened (starts with)"><input id="aaction" list="action-choices" className="field" value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value })} placeholder="for example lead. or invoice." /></Field>
            <datalist id="action-choices">{(choices?.actions ?? []).map((a: any) => <option key={a.action} value={a.action} />)}</datalist>
            <Field id="auser" label="Who"><select id="auser" className="field" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })}><option value="">Anyone</option>{(choices?.people ?? []).map((p: any) => <option key={p.id} value={p.id}>{p.email}</option>)}</select></Field>
          </div>
          <Field id="aq" label="Search"><input id="aq" className="field" value={form.q} onChange={(e) => setForm({ ...form, q: e.target.value })} placeholder="action, item number or email" /></Field>
          <div className="flex flex-wrap gap-2"><button className="btn btn-primary">Show entries</button><button type="button" className="btn btn-ghost text-plum" onClick={() => { setForm(blank); setApplied(blank); setPage(1); }}>Clear filters</button></div>
        </form>
      </Card>
      {err ? <Alert>{err}</Alert> : !data ? <Spinner /> : (
        <Card>
          <p className="font-semibold mb-2" role="status">{data.total} {data.total === 1 ? 'entry' : 'entries'}</p>
          {data.logs.length === 0 ? <p>Nothing matches these filters.</p> : (
            <ul className="divide-y divide-plum-100" aria-label="Activity log entries">{data.logs.map((l: any) => (
              <li key={l.id} className="py-3">
                <div className="flex flex-wrap justify-between gap-x-3"><span className="font-semibold break-words">{nice(l.action)}</span><span className="text-sm">{fmtDateTime(l.created_at)}</span></div>
                <p className="text-sm break-words">{l.user_email ?? 'Website visitor or system'}{l.entity ? ` · ${l.entity}${l.entity_id ? ` #${l.entity_id}` : ''}` : ''}{l.ip ? ` · from ${l.ip}` : ''}</p>
                {detail(l.meta) && <p className="text-sm text-ink/75 break-words">{detail(l.meta)}</p>}
              </li>))}</ul>)}
          {pages > 1 && <div className="flex items-center justify-between mt-3"><button className="btn btn-ghost text-plum" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</button><span>Page {page} of {pages}</span><button className="btn btn-ghost text-plum" disabled={page >= pages} onClick={() => setPage(page + 1)}>Older</button></div>}
        </Card>)}
    </div>
  );
}
