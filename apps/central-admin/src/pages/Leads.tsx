import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, apiUrl, ApiError, fmtDate, inr, SERVICES, todayIST } from '../api';
import { useAuth } from '../auth';
import { Icon } from '../components/icons';
import { useIsDesktop } from '../components/useMediaQuery';
import { Alert, Badge, Card, EmptyState, Field, PageHeader, Skeleton, useDepartments } from '../ui';

export function LeadForm({ initial, onSaved, submitLabel }: { initial?: any; onSaved: (id?: number) => void; submitLabel: string }) {
  const [fields, setFields] = useState<Record<string, string>>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [team, setTeam] = useState<{ id: string; fullName: string }[]>([]);
  const { can } = useAuth(); const depts = useDepartments();
  useEffect(() => { if (can('users.manage')) api('/admin/users').then((r) => setTeam(r.users.filter((u: any) => u.isActive))).catch(() => undefined); }, []);
  const v = (k: string, fallback = '') => (initial?.[k] ?? fallback) as string;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setFields({}); setBusy(true);
    const d = new FormData(e.currentTarget);
    const body: Record<string, unknown> = { name: d.get('name'), phone: d.get('phone'), email: d.get('email'), company: d.get('company'), service: d.get('service'),
      message: d.get('message'), estimatedValue: d.get('estimatedValue'), nextFollowUp: d.get('nextFollowUp') };
    body.divisionId = d.get('divisionId');
    if (d.has('assignedTo')) body.assignedTo = d.get('assignedTo');
    if (initial) for (const k of ['phone', 'email', 'company', 'estimatedValue', 'nextFollowUp', 'assignedTo', 'divisionId']) if (body[k] === '') body[k] = null;
    try {
      const r = initial ? await api(`/admin/leads/${initial.id}`, { method: 'PATCH', body }) : await api('/admin/leads', { method: 'POST', body });
      onSaved((r as any).id);
    } catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save.'); }
    setBusy(false);
  }
  const f = (id: string) => ({ id, name: id, className: 'field', 'aria-invalid': fields[id] ? true : undefined, 'aria-describedby': fields[id] ? `${id}-err` : undefined } as const);
  return (
    <form onSubmit={submit} className="grid gap-3" aria-label="Lead form">
      {err && <Alert>{err}</Alert>}
      <Field id="name" label="Name" error={fields.name}><input {...f('name')} required defaultValue={v('name')} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="phone" label="Phone" error={fields.phone}><input {...f('phone')} type="tel" defaultValue={v('phone')} /></Field>
        <Field id="email" label="Email" error={fields.email}><input {...f('email')} type="email" defaultValue={v('email')} /></Field>
      </div>
      <Field id="company" label="Company" error={fields.company}><input {...f('company')} defaultValue={v('company')} /></Field>
      <Field id="service" label="Service interest" error={fields.service}><select {...f('service')} defaultValue={v('service', SERVICES[0])}>{SERVICES.map((s) => <option key={s}>{s}</option>)}</select></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="estimatedValue" label="Estimated value (INR)" error={fields.estimatedValue}><input {...f('estimatedValue')} type="number" min="0" step="0.01" inputMode="decimal" defaultValue={v('estimatedValue')} /></Field>
        <Field id="nextFollowUp" label="Next follow-up" error={fields.nextFollowUp}><input {...f('nextFollowUp')} type="date" defaultValue={v('nextFollowUp')} /></Field>
      </div>
      {can('users.manage') && <Field id="assignedTo" label="Assigned to" error={fields.assignedTo}>
        <select {...f('assignedTo')} defaultValue={v('assignedTo')}><option value="">Unassigned</option>{team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></Field>}
      <Field id="divisionId" label="Department" error={fields.divisionId}><select {...f('divisionId')} defaultValue={v('divisionId')}><option value="">Not set</option>{depts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      <Field id="message" label="Notes" error={fields.message}><textarea {...f('message')} rows={3} defaultValue={v('message')} /></Field>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
    </form>
  );
}

export function LeadRow({ l }: { l: any }) {
  const due = l.nextFollowUp && l.nextFollowUp <= todayIST() && !l.stage.isWon && !l.stage.isLost;
  return (
    <li><Link to={`/leads/${l.id}`} className="list-row">
      <div className="flex items-start justify-between gap-2"><span className="font-semibold">{l.name}{l.company ? <span className="font-normal"> · {l.company}</span> : null}</span><Badge tone={l.stage.isWon ? 'green' : l.stage.isLost ? 'grey' : 'plum'}>{l.stage.name}</Badge></div>
      <div className="text-sm mt-1 flex flex-wrap gap-x-4 gap-y-1">
        <span>{l.service}</span>{l.estimatedValue != null && <span>{inr(l.estimatedValue)}</span>}
        {l.nextFollowUp && <span className={due ? 'text-bad-fg font-semibold' : ''}>Follow up {fmtDate(l.nextFollowUp)}{due ? ' (due)' : ''}</span>}
      </div></Link></li>
  );
}

export default function Leads() {
  const { can } = useAuth(); const nav = useNavigate(); const desktop = useIsDesktop();
  const [q, setQ] = useState(''); const [stage, setStage] = useState(''); const [followUp, setFollowUp] = useState(''); const [archived, setArchived] = useState(false); const [page, setPage] = useState(1);
  const [stages, setStages] = useState<any[]>([]); const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false);
  useEffect(() => { api('/admin/pipeline/stages').then((r) => setStages(r.stages)).catch(() => undefined); }, []);
  const qs = () => { const p = new URLSearchParams(); if (q) p.set('search', q); if (stage) p.set('stage', stage); if (followUp) p.set('followUp', followUp); if (archived) p.set('archived', '1'); return p; };
  useEffect(() => {
    const t = setTimeout(() => { const p = qs(); p.set('page', String(page)); api(`/admin/leads?${p}`).then((r) => { setData(r); setErr(''); }).catch((e) => setErr(e.message)); }, 250);
    return () => clearTimeout(t);
  }, [q, stage, followUp, archived, page]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className="grid gap-4">
      <PageHeader title="Leads" subtitle={data ? `${data.total} ${data.total === 1 ? 'lead' : 'leads'}${archived ? ' (archived)' : ''}` : undefined}
        actions={can('leads.write') ? <button className="btn btn-primary" onClick={() => setAdding(!adding)}><Icon name={adding ? 'x' : 'plus'} size={18} />{adding ? 'Close' : 'Add lead'}</button> : undefined} />
      {adding && <Card><h2 className="text-xl font-bold mb-3">New lead</h2><LeadForm submitLabel="Save lead" onSaved={(id) => nav(`/leads/${id}`)} /></Card>}
      <Card className="grid gap-3 sm:grid-cols-4">
        <div className="sm:col-span-2"><label htmlFor="q" className="font-semibold block">Search</label><input id="q" className="field" type="search" placeholder="Name, email, phone or company" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} /></div>
        <div><label htmlFor="st" className="font-semibold block">Stage</label><select id="st" className="field" value={stage} onChange={(e) => { setStage(e.target.value); setPage(1); }}><option value="">All stages</option>{stages.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select></div>
        <div><label htmlFor="fu" className="font-semibold block">Follow-up</label><select id="fu" className="field" value={followUp} onChange={(e) => { setFollowUp(e.target.value); setPage(1); }}><option value="">Any</option><option value="due">Due now</option><option value="upcoming">Upcoming</option></select></div>
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={archived} onChange={(e) => { setArchived(e.target.checked); setPage(1); }} />Show archived</label>
        {can('leads.export') && <a className="btn btn-ghost text-heading sm:col-start-4" href={apiUrl(`/admin/leads/export.csv?${qs()}`)}>Export CSV</a>}
      </Card>
      {err && <Alert>{err}</Alert>}
      {!data ? <Card role="status" aria-label="Loading leads" className="grid gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />)}</Card> : data.leads.length === 0 ?
        <Card><EmptyState icon="target" title="No leads match">{can('leads.write') ? 'Add one, or wait for enquiries from the website.' : 'Try a different search or filter.'}</EmptyState></Card> : (<>
        {desktop ? <div className="card overflow-hidden"><div className="table-wrap"><table>
          <thead><tr><th scope="col">Lead</th><th scope="col">Service</th><th scope="col">Stage</th><th scope="col" className="text-right">Estimate</th><th scope="col">Follow-up</th></tr></thead>
          <tbody>{data.leads.map((l: any) => { const due = l.nextFollowUp && l.nextFollowUp <= todayIST() && !l.stage.isWon && !l.stage.isLost; return (
            <tr key={l.id}>
              <td><Link to={`/leads/${l.id}`} className="font-semibold text-heading hover:underline">{l.name}</Link>{l.company && <span className="block text-sm text-muted">{l.company}</span>}</td>
              <td>{l.service}</td>
              <td><Badge tone={l.stage.isWon ? 'green' : l.stage.isLost ? 'grey' : 'plum'}>{l.stage.name}</Badge></td>
              <td className="text-right whitespace-nowrap">{l.estimatedValue != null ? inr(l.estimatedValue) : <span className="text-muted">–</span>}</td>
              <td className="whitespace-nowrap">{l.nextFollowUp ? <span className={due ? 'text-bad-fg font-semibold' : ''}>{fmtDate(l.nextFollowUp)}{due ? ' (due)' : ''}</span> : <span className="text-muted">–</span>}</td>
            </tr>); })}</tbody></table></div></div> :
        <Card className="!p-0 px-4"><ul className="divide-y divide-line">{data.leads.map((l: any) => <LeadRow key={l.id} l={l} />)}</ul></Card>}</>)}
      {data && data.total > data.pageSize && (
        <div className="flex items-center justify-between"><button className="btn btn-ghost text-heading" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {pages}</span><button className="btn btn-ghost text-heading" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button></div>)}
    </div>
  );
}
