import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, fmtDateTime, label } from '../api';
import { Alert, Badge, Card, Field, Spinner, Stat } from '../ui';
import { ReportView } from './ReportView';
import { ExportCard } from './ExportCard';

function useLoad<T = any>(path: string) {
  const [data, setData] = useState<T | null>(null); const [err, setErr] = useState(''); const [status, setStatus] = useState(0);
  const load = useCallback(() => api<T>(path).then((d) => { setData(d); setErr(''); }).catch((e) => { setErr(e.message); setStatus(e.status ?? 0); }), [path]);
  useEffect(() => { load(); }, [load]);
  return { data, err, status, load };
}
const ptone = (p: string) => (p === 'urgent' ? 'red' : p === 'high' ? 'plum' : 'grey') as 'red' | 'plum' | 'grey';
const toLocalInput = (iso: string | null) => { if (!iso) return ''; const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

export function Leads() {
  const [q, setQ] = useState(''); const [stage, setStage] = useState(''); const [unread, setUnread] = useState(false); const [page, setPage] = useState(1);
  const ws = useLoad('/portal/lm/workspace');
  const qs = new URLSearchParams({ page: String(page), ...(q.trim() && { q: q.trim() }), ...(stage && { stageId: stage }), ...(unread && { unread: '1' }) }).toString();
  const list = useLoad(`/portal/lm/leads?${qs}`);
  if (ws.err) return <Alert>{ws.err}</Alert>; if (!ws.data) return <Spinner />;
  if (!ws.data.workspace) return <Card><h1 className="text-2xl font-bold text-heading">Leads</h1><p className="mt-2">Your Lead Manager is not set up yet. Ask JD Web Studios to connect your website enquiries.</p></Card>;
  const t = ws.data.totals; const pages = list.data ? Math.max(1, Math.ceil(list.data.total / list.data.pageSize)) : 1;
  return (
    <div className="grid gap-4">
      <div><h1 className="text-3xl font-bold text-heading">Leads</h1><p>{ws.data.workspace.name}{ws.data.workspace.status !== 'active' && ' · paused'}</p></div>
      <div className="grid grid-cols-2 gap-3"><Stat label="Total leads" value={t.total} /><Stat label="New (unread)" value={t.unread} /><Stat label="Follow-ups due" value={t.followUpsDue} /><Stat label="This month" value={t.thisMonth} /></div>
      <Card className="grid gap-3">
        <Field id="q" label="Search"><input id="q" className="field" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Name, email, phone or company" /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="stage" label="Stage"><select id="stage" className="field" value={stage} onChange={(e) => { setStage(e.target.value); setPage(1); }}><option value="">All stages</option>{ws.data.stages.map((s: any) => <option key={s.id} value={s.id}>{s.name} ({s.lead_count})</option>)}</select></Field>
          <label className="flex items-center gap-2 min-h-12 mt-6"><input type="checkbox" className="size-6" checked={unread} onChange={(e) => { setUnread(e.target.checked); setPage(1); }} />Only new (unread)</label>
        </div>
      </Card>
      {list.err ? <Alert>{list.err}</Alert> : !list.data ? <Spinner /> : (
        <Card>{list.data.leads.length === 0 ? <p>No leads match.</p> : <ul className="divide-y divide-line">{list.data.leads.map((l: any) => (
          <li key={l.id}><Link to={`/leads/${l.id}`} className="block py-3 min-h-14">
            <div className="flex flex-wrap justify-between gap-2"><span className={l.is_read ? 'font-semibold' : 'font-bold'}>{!l.is_read && <span aria-label="New" className="inline-block size-2.5 rounded-full bg-amber mr-2" />}{l.name}</span><Badge tone="plum">{l.stage_name}</Badge></div>
            <p className="text-sm break-words">{[l.company, l.email, l.phone].filter(Boolean).join(' · ')}</p>
            <p className="text-sm text-muted">{fmtDateTime(l.created_at)} · {label(l.source)}{l.priority !== 'normal' && <> · <Badge tone={ptone(l.priority)}>{label(l.priority)}</Badge></>}</p></Link></li>))}</ul>}
          {pages > 1 && <div className="flex items-center justify-between mt-3"><button className="btn btn-ghost text-heading" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {pages}</span><button className="btn btn-ghost text-heading" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div>}
        </Card>)}
      <div className="flex flex-wrap gap-2"><Link to="/leads/report" className="btn btn-ghost text-heading">Reports and export</Link><Link to="/leads/connection" className="btn btn-ghost text-heading">How your website connects</Link></div>
    </div>
  );
}

export function LeadDetail() {
  const { id } = useParams(); const ws = useLoad('/portal/lm/workspace'); const { data, err, load } = useLoad(`/portal/lm/leads/${id}`);
  const [msg, setMsg] = useState(''); const [e2, setE2] = useState('');
  useEffect(() => { if (data && !data.lead.is_read) api(`/portal/lm/leads/${id}`, { method: 'PATCH', body: { isRead: true } }).catch(() => undefined); }, [data, id]);
  const patch = async (body: object) => { setE2(''); setMsg(''); try { await api(`/portal/lm/leads/${id}`, { method: 'PATCH', body }); setMsg('Saved.'); await load(); } catch (x) { setE2(x instanceof ApiError ? x.message : 'Could not save.'); } };
  async function addNote(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setE2('');
    try { await api(`/portal/lm/leads/${id}/notes`, { method: 'POST', body: { body: d.get('body'), type: d.get('type') } }); form.reset(); await load(); } catch (x) { setE2(x instanceof ApiError ? x.message : 'Could not add the note.'); }
  }
  if (err) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/leads" className="underline min-h-11 inline-flex items-center">All leads</Link></div>; if (!data || !ws.data) return <Spinner />;
  const l = data.lead;
  return (
    <div className="grid gap-4">
      <Link to="/leads" className="inline-flex min-h-11 items-center underline">All leads</Link>
      <Card><div className="flex flex-wrap justify-between gap-2"><h1 className="text-3xl font-bold text-heading break-words">{l.name}</h1><Badge tone="plum">{l.stage_name}</Badge></div>
        <ul className="mt-2 grid gap-1 break-words">
          {l.company && <li>{l.company}</li>}
          {l.email && <li><a className="underline inline-flex min-h-11 items-center" href={`mailto:${l.email}`}>{l.email}</a></li>}
          {l.phone && <li><a className="underline inline-flex min-h-11 items-center" href={`tel:${l.phone.replace(/[^0-9+]/g, '')}`}>{l.phone}</a></li>}
          {l.website && <li>{l.website}</li>}</ul>
        {l.message && <p className="mt-3 whitespace-pre-wrap break-words rounded-lg bg-subtle p-3">{l.message}</p>}
        <p className="text-sm mt-3 text-muted">Received {fmtDateTime(l.created_at)} · {label(l.source)}{l.source_detail ? ` (${l.source_detail})` : ''}{l.consent ? ' · consent given' : ''}</p>
        {Object.keys(l.custom ?? {}).length > 0 && <dl className="mt-3 grid gap-1">{Object.entries(l.custom).map(([k, v]) => <div key={k}><dt className="inline font-semibold">{label(k)}: </dt><dd className="inline">{String(v)}</dd></div>)}</dl>}</Card>
      <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Manage</h2>{e2 && <Alert>{e2}</Alert>}{msg && <p role="status" className="rounded-lg bg-ok-bg p-3 font-semibold">{msg}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="stageId" label="Stage"><select id="stageId" className="field" value={l.stage_id} onChange={(e) => patch({ stageId: Number(e.target.value) })}>{ws.data.stages.map((s: any) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
          <Field id="priority" label="Priority"><select id="priority" className="field" value={l.priority} onChange={(e) => patch({ priority: e.target.value })}>{['low', 'normal', 'high', 'urgent'].map((p) => <option key={p} value={p}>{label(p)}</option>)}</select></Field></div>
        <Field id="followup" label="Next follow-up"><div className="flex gap-2"><input id="followup" type="datetime-local" className="field" defaultValue={toLocalInput(l.next_follow_up)} onBlur={(e) => { const v = e.target.value; if (v !== toLocalInput(l.next_follow_up)) patch({ nextFollowUp: v ? new Date(v).toISOString() : null }); }} />
          {l.next_follow_up && <button type="button" className="btn btn-ghost text-heading" onClick={() => patch({ nextFollowUp: null })}>Clear</button>}</div></Field></Card>
      <Card><h2 className="text-xl font-bold text-heading mb-2">Notes and history</h2>
        <form onSubmit={addNote} className="grid gap-2 mb-3" aria-label="Add note"><div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
          <select name="type" className="field" aria-label="Type">{['note', 'call', 'email', 'meeting'].map((t) => <option key={t} value={t}>{label(t)}</option>)}</select><textarea name="body" required maxLength={2000} rows={2} className="field" aria-label="Note" placeholder="What happened?" /></div>
          <button className="btn btn-primary justify-self-start">Add note</button></form>
        <ul className="divide-y divide-line">{data.activities.map((a: any) => <li key={a.id} className="py-2"><p className="break-words whitespace-pre-wrap">{a.body}</p><p className="text-sm text-muted">{label(a.type)} · {fmtDateTime(a.created_at)}</p></li>)}</ul></Card>
    </div>
  );
}

export function Connection() {
  const { data, err } = useLoad('/portal/lm/integration'); if (err) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/leads" className="underline">Back</Link></div>; if (!data) return <Spinner />;
  return (
    <div className="grid gap-4"><Link to="/leads" className="inline-flex min-h-11 items-center underline">All leads</Link><h1 className="text-3xl font-bold text-heading">Website connection</h1>
      <Card><p className="font-semibold">Where your website sends enquiries</p><p className="break-all mt-1">{data.endpoint}</p>
        <p className="font-semibold mt-3">Allowed websites</p>{data.allowedWebsites.length ? <ul className="list-disc pl-5 break-all">{data.allowedWebsites.map((w: string) => <li key={w}>{w}</li>)}</ul> : <p>None added (server connection only).</p>}
        <p className="font-semibold mt-3">Email alerts go to</p>{data.notifyEmails.length ? <ul className="list-disc pl-5 break-all">{data.notifyEmails.map((m: string) => <li key={m}>{m}</li>)}</ul> : <p>No addresses set yet. Ask JD Web Studios to add them.</p>}
        {data.webhookCount > 0 && <p className="mt-3">Leads are also sent to {data.webhookCount} connected system{data.webhookCount > 1 ? 's' : ''} automatically.</p>}
        <p className="text-sm mt-3 text-muted">For your security, connection keys are created and replaced by JD Web Studios and are never shown here. Contact us to change them.</p></Card>
      <Card><h2 className="text-xl font-bold text-heading mb-2">Keys</h2>{data.credentials.length === 0 ? <p>No keys created yet.</p> : <ul className="divide-y divide-line">{data.credentials.map((c: any) => <li key={c.key_prefix} className="py-2 flex flex-wrap justify-between gap-2"><span><span className="font-semibold">{c.label}</span><span className="block text-sm break-all">{c.key_prefix}…</span></span><span className="text-sm"><Badge tone={c.status === 'active' ? 'green' : 'grey'}>{label(c.status)}</Badge>{c.last_used_at && <span className="block">Last used {fmtDateTime(c.last_used_at)}</span>}</span></li>)}</ul>}</Card>
      <Card><h2 className="text-xl font-bold text-heading mb-2">Recent activity</h2>{data.recentActivity.length === 0 ? <p>Nothing received yet.</p> : <ul className="divide-y divide-line">{data.recentActivity.map((a: any, i: number) => <li key={i} className="py-2 flex flex-wrap justify-between gap-2"><span>{label(a.channel)} · {label(a.outcome)}{a.reason ? ` (${a.reason})` : ''}</span><span className="text-sm">{fmtDateTime(a.created_at)}</span></li>)}</ul>}</Card></div>
  );
}

export function LeadsReport() {
  return (
    <div className="grid gap-4"><Link to="/leads" className="inline-flex min-h-11 items-center underline">All leads</Link><h1 className="text-3xl font-bold text-heading">Reports</h1>
      <ReportView path="/portal/lm/report">{() => <ExportCard base="/portal/lm/exports" who="JD Web Studios" />}</ReportView></div>
  );
}
