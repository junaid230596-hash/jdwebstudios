import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, fmtDate, fmtDateTime, label, money, monthStartIST, todayIST } from '../api';
import { useAuth } from '../auth';
import { useBusinessUnits } from '../useBusinessUnits';
import { Alert, Badge, Card, Field, Spinner, Stat, clientLabel, useClients, useDepartments, useTeam } from '../ui';

export function Departments() {
  const { can } = useAuth(); const nav = useNavigate(); const units = useBusinessUnits();
  const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false); const [busy, setBusy] = useState(false);
  useEffect(() => { api('/admin/departments').then(setData).catch((e) => setErr(e.message)); }, []);
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); setErr(''); setBusy(true);
    try { const r = await api('/admin/departments', { method: 'POST', body: { name: d.get('name'), description: d.get('description'), businessUnitId: d.get('businessUnitId') || undefined } }); nav(`/departments/${r.id}`); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); }
    setBusy(false);
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-bold text-plum">Departments</h1>{can('departments.manage') && <button className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'New department'}</button>}</div>
      {adding && <Card><form className="grid gap-3" onSubmit={add} aria-label="New department"><Field id="name" label="Name"><input id="name" name="name" className="field" required /></Field>
        <Field id="description" label="What it does"><textarea id="description" name="description" rows={3} className="field" /></Field>
        <Field id="bunit" label="Business unit"><select id="bunit" name="businessUnitId" className="field" defaultValue=""><option value="">None (reports show it as Not assigned)</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Create department'}</button></form></Card>}
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <Card>{data.departments.length === 0 ? <p>You are not assigned to a department yet. A founder can add you.</p> :
        <ul className="divide-y divide-plum-100">{data.departments.map((d: any) => (
          <li key={d.id}><Link to={`/departments/${d.id}`} className="block py-3 min-h-14"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{d.name}</span><Badge tone={d.isActive ? 'green' : 'grey'}>{d.isActive ? 'Active' : 'Inactive'}</Badge></div>
            <p className="text-sm">{d.memberCount} {d.memberCount === 1 ? 'member' : 'members'} · {d.businessUnitName ?? 'No business unit'}{d.description ? ` · ${d.description}` : ''}</p></Link></li>))}</ul>}</Card>}
    </div>
  );
}

export function DepartmentDetail() {
  const { id } = useParams(); const { can } = useAuth(); const team = useTeam(); const manage = can('departments.manage'); const units = useBusinessUnits();
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [from, setFrom] = useState(monthStartIST()); const [to, setTo] = useState(todayIST()); const [sel, setSel] = useState<string[]>([]); const [msg, setMsg] = useState('');
  const load = useCallback(() => api(`/admin/departments/${id}?from=${from}&to=${to}`).then((r) => { setD(r); setSel(r.members.map((m: any) => m.id)); setErr(''); }).catch((e) => setErr(e.message)), [id, from, to]);
  useEffect(() => { load(); }, [load]);
  if (err && !d) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/departments" className="underline">Back to departments</Link></div>;
  if (!d) return <Spinner />;
  const dep = d.department;
  async function patch(body: object) { try { await api(`/admin/departments/${id}`, { method: 'PATCH', body }); setMsg('Saved.'); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); } }
  async function saveMembers() { try { await api(`/admin/departments/${id}/members`, { method: 'PUT', body: { userIds: sel } }); setMsg('Members saved.'); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); } }
  return (
    <div className="grid gap-4">
      <Link to="/departments" className="inline-flex min-h-11 items-center underline">All departments</Link>
      {err && <Alert>{err}</Alert>}{msg && <p role="status" className="rounded-lg bg-[#dff3e4] p-3 font-semibold">{msg}</p>}
      <Card><div className="flex flex-wrap justify-between gap-2"><h1 className="text-3xl font-bold text-plum">{dep.name}</h1><Badge tone={dep.isActive ? 'green' : 'grey'}>{dep.isActive ? 'Active' : 'Inactive'}</Badge></div>
        {dep.description && <p className="mt-2">{dep.description}</p>}
        {manage && <form className="grid gap-3 mt-4 border-t border-plum-100 pt-4" aria-label="Edit department" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); patch({ name: f.get('name'), description: f.get('description'), businessUnitId: f.get('businessUnitId') || null }); }}>
          <Field id="dname" label="Name"><input id="dname" name="name" className="field" defaultValue={dep.name} required /></Field>
          <Field id="ddesc" label="Description"><textarea id="ddesc" name="description" rows={2} className="field" defaultValue={dep.description ?? ''} /></Field>
          <Field id="dunit" label="Business unit"><select id="dunit" name="businessUnitId" className="field" defaultValue={dep.businessUnitId ?? ''}><option value="">None</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
          <div className="flex flex-col sm:flex-row gap-3"><button className="btn btn-primary">Save details</button>
            <button type="button" className="btn btn-ghost text-plum" onClick={() => patch({ isActive: !dep.isActive })}>{dep.isActive ? 'Deactivate' : 'Activate'}</button></div></form>}
      </Card>
      <Card><h2 className="text-xl font-bold text-plum mb-3">Members</h2>
        {manage ? <div className="grid gap-1">{team.map((u) => <label key={u.id} className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={sel.includes(u.id)} onChange={(e) => setSel(e.target.checked ? [...sel, u.id] : sel.filter((x) => x !== u.id))} />{u.fullName}</label>)}
          <button className="btn btn-ghost text-plum mt-2" onClick={saveMembers}>Save members</button></div>
          : d.members.length === 0 ? <p>No members.</p> : <ul>{d.members.map((m: any) => <li key={m.id} className="py-1">{m.fullName}</li>)}</ul>}
        <p className="text-sm mt-3 text-ink/75">Being in a department shows you that department's records here. It does not give access to any other part of JD Central.</p></Card>
      {d.leads && <div className="grid grid-cols-3 gap-3"><Stat label="Open leads" value={d.leads.open} /><Stat label="Won" value={d.leads.won} /><Stat label="All leads" value={d.leads.total} /></div>}
      {d.projects && <Card><h2 className="text-xl font-bold text-plum mb-3">Projects</h2>{d.projects.length === 0 ? <p>No projects in this department yet.</p> :
        <ul className="divide-y divide-plum-100">{d.projects.map((p: any) => <li key={p.id}><Link to={`/projects/${p.id}`} className="flex flex-wrap justify-between gap-2 py-3 min-h-12"><span>{p.name} · {p.clientName}</span><Badge tone={p.status === 'active' ? 'plum' : p.status === 'completed' ? 'green' : 'grey'}>{label(p.status)}</Badge></Link></li>)}</ul>}</Card>}
      {d.money && <section aria-label="Department money" className="grid gap-3"><h2 className="text-xl font-bold text-plum">Money, {fmtDate(d.money.range.from)} to {fmtDate(d.money.range.to)}</h2>
        <Card className="grid gap-3 sm:grid-cols-2"><Field id="df" label="From"><input id="df" type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field id="dt" label="To"><input id="dt" type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></Field></Card>
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3"><Stat label="Invoiced" value={money(d.money.invoiced)} /><Stat label="Collected" value={money(d.money.collected)} /><Stat label="Expenses recorded" value={money(d.money.expensesRecorded)} />
          <Stat label="Profit estimate" value={money(d.money.profitEstimate)} note="Collected minus expenses" /><Stat label="Contracted monthly" value={money(d.money.contractedMonthlyRecurring)} note="Recurring, not received" /></div></section>}
    </div>
  );
}

const PSTATUS = ['concept', 'in_development', 'beta', 'live', 'retired'];
function ProductForm({ initial, onSaved }: { initial?: any; onSaved: (id?: number) => void }) {
  const depts = useDepartments(); const [fields, setFields] = useState<Record<string, string>>({}); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const v = (k: string, d = '') => (initial?.[k] ?? d) as string;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const d = new FormData(e.currentTarget); setErr(''); setFields({}); setBusy(true);
    const body: Record<string, unknown> = { name: d.get('name'), brand: d.get('brand'), description: d.get('description'), status: d.get('status'), websiteUrl: d.get('websiteUrl'), appUrl: d.get('appUrl'), divisionId: d.get('divisionId'), releaseVersion: d.get('releaseVersion'), internalNotes: d.get('internalNotes'), isPublic: d.get('isPublic') === 'on' };
    if (initial) for (const k of ['description', 'websiteUrl', 'appUrl', 'divisionId', 'releaseVersion', 'internalNotes']) if (body[k] === '') body[k] = null;
    try { const r = initial ? await api(`/admin/products/${initial.id}`, { method: 'PATCH', body }) : await api('/admin/products', { method: 'POST', body }); onSaved((r as any).id); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save.'); }
    setBusy(false);
  }
  const f = (id: string) => ({ id, name: id, className: 'field', 'aria-invalid': fields[id] ? true : undefined } as const);
  return (
    <form className="grid gap-3" onSubmit={submit} aria-label="Product form">
      {err && <Alert>{err}</Alert>}
      <div className="grid gap-3 sm:grid-cols-2"><Field id="name" label="Product name" error={fields.name}><input {...f('name')} required defaultValue={v('name')} /></Field><Field id="brand" label="Brand" error={fields.brand}><input {...f('brand')} required defaultValue={v('brand')} /></Field></div>
      <Field id="description" label="Public description" error={fields.description}><textarea {...f('description')} rows={3} defaultValue={v('description')} /></Field>
      <div className="grid gap-3 sm:grid-cols-2"><Field id="status" label="Status" error={fields.status}><select {...f('status')} defaultValue={v('status', 'in_development')}>{PSTATUS.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <Field id="releaseVersion" label="Release version" error={fields.releaseVersion}><input {...f('releaseVersion')} defaultValue={v('releaseVersion')} /></Field>
        <Field id="websiteUrl" label="Website (https://)" error={fields.websiteUrl}><input {...f('websiteUrl')} type="url" defaultValue={v('websiteUrl')} /></Field>
        <Field id="appUrl" label="Application (https://)" error={fields.appUrl}><input {...f('appUrl')} type="url" defaultValue={v('appUrl')} /></Field></div>
      <Field id="divisionId" label="Responsible department" error={fields.divisionId}><select {...f('divisionId')} defaultValue={v('divisionId')}><option value="">None</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
      <Field id="internalNotes" label="Internal notes (never public)" error={fields.internalNotes}><textarea {...f('internalNotes')} rows={3} defaultValue={v('internalNotes')} /></Field>
      <label className="flex items-start gap-3 min-h-11"><input type="checkbox" name="isPublic" className="size-5 mt-1" defaultChecked={!!initial?.isPublic} /><span>Show in the public product directory. Only tick this when the status above is true: do not mark a product Live until it has really launched.</span></label>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : initial ? 'Save changes' : 'Add product'}</button>
    </form>
  );
}

export function Products() {
  const nav = useNavigate(); const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false);
  useEffect(() => { api('/admin/products').then(setData).catch((e) => setErr(e.message)); }, []);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-bold text-plum">Products</h1><button className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add product'}</button></div>
      {adding && <Card><ProductForm onSaved={(id) => nav(`/products/${id}`)} /></Card>}
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <Card><ul className="divide-y divide-plum-100">{data.products.map((p: any) => (
        <li key={p.id}><Link to={`/products/${p.id}`} className="block py-3 min-h-14"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{p.name}</span><span className="flex gap-2"><Badge tone={p.status === 'live' ? 'green' : 'plum'}>{label(p.status)}</Badge>{p.isPublic ? <Badge tone="grey">Listed</Badge> : <Badge tone="grey">Unlisted</Badge>}</span></div>
          <p className="text-sm">{p.brand}{p.divisionName ? ` · ${p.divisionName}` : ''}{p.releaseVersion ? ` · v${p.releaseVersion}` : ''}</p></Link></li>))}</ul></Card>}
    </div>
  );
}

export function ProductDetail() {
  const { id } = useParams(); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [editing, setEditing] = useState(false); const [key, setKey] = useState('');
  const load = useCallback(() => api(`/admin/products/${id}`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Action failed.'); } };
  if (err && !d) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/products" className="underline">Back to products</Link></div>;
  if (!d) return <Spinner />;
  const p = d.product;
  return (
    <div className="grid gap-4">
      <Link to="/products" className="inline-flex min-h-11 items-center underline">All products</Link>
      {err && <Alert>{err}</Alert>}
      <Card><div className="flex flex-wrap justify-between gap-2"><div><h1 className="text-3xl font-bold text-plum">{p.name}</h1><p>{p.brand}{p.divisionName ? ` · ${p.divisionName}` : ''}</p></div><div className="flex gap-2"><Badge tone={p.status === 'live' ? 'green' : 'plum'}>{label(p.status)}</Badge><Badge tone="grey">{p.isPublic ? 'Listed publicly' : 'Not listed'}</Badge></div></div>
        {p.description && <p className="mt-3">{p.description}</p>}
        <dl className="mt-3 grid gap-1 sm:grid-cols-2">{p.websiteUrl && <div><dt className="text-sm text-ink/75">Website</dt><dd className="break-all"><a className="underline inline-flex min-h-11 items-center" href={p.websiteUrl} rel="noopener noreferrer" target="_blank">{p.websiteUrl}</a></dd></div>}
          {p.appUrl && <div><dt className="text-sm text-ink/75">Application</dt><dd className="break-all"><a className="underline inline-flex min-h-11 items-center" href={p.appUrl} rel="noopener noreferrer" target="_blank">{p.appUrl}</a></dd></div>}
          {p.releaseVersion && <div><dt className="text-sm text-ink/75">Release version</dt><dd>{p.releaseVersion}</dd></div>}</dl>
        {p.internalNotes && <p className="mt-3 rounded-lg bg-mist p-3 whitespace-pre-wrap break-words"><strong>Internal notes: </strong>{p.internalNotes}</p>}
        <button className="btn btn-ghost text-plum mt-3" onClick={() => setEditing(!editing)}>{editing ? 'Close editor' : 'Edit product'}</button>
        {editing && <div className="mt-4 border-t border-plum-100 pt-4"><ProductForm initial={p} onSaved={() => { setEditing(false); load(); }} /></div>}</Card>
      <Card><h2 className="text-xl font-bold text-plum mb-2">Reporting connection</h2>
        <p className="text-sm mb-3">Lets this product send a few headline numbers (total, active and paid accounts, monthly recurring revenue) to JD Central. It cannot send customer details and cannot read anything here. The key is shown once.</p>
        {d.integration ? <p>Active key <code>jdw_{d.integration.keyPrefix}_…</code> · created {fmtDateTime(d.integration.createdAt)} · {d.integration.lastUsedAt ? `last used ${fmtDateTime(d.integration.lastUsedAt)}` : 'never used'}</p> : <p>No active key.</p>}
        {key && <div role="status" className="mt-3 rounded-lg bg-[#fff4d6] p-3"><p className="font-semibold">Copy this key now. It will not be shown again.</p><p className="break-all font-mono text-sm mt-1" data-testid="new-key">{key}</p></div>}
        <div className="flex flex-col sm:flex-row gap-3 mt-3">
          <button className="btn btn-primary" onClick={() => { if (!d.integration || confirm('Create a new key? The current key stops working immediately.')) act(async () => { const r = await api(`/admin/products/${p.id}/integration-key`, { method: 'POST', body: {} }); setKey(r.key); }); }}>{d.integration ? 'Replace key' : 'Create key'}</button>
          {d.integration && <button className="btn btn-ghost text-plum" onClick={() => { if (confirm('Revoke the key? The product will stop reporting.')) act(async () => { await api(`/admin/products/${p.id}/integration-key`, { method: 'DELETE' }); setKey(''); }); }}>Revoke key</button>}</div></Card>
      <Card><h2 className="text-xl font-bold text-plum mb-2">Reported numbers</h2>
        {d.metrics.length === 0 ? <p>Nothing reported yet.</p> : <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b border-plum-100"><th className="py-2 pr-3">Date</th><th className="py-2 pr-3">Total</th><th className="py-2 pr-3">Active</th><th className="py-2 pr-3">Paid</th><th className="py-2">Monthly revenue</th></tr></thead>
          <tbody>{d.metrics.map((m: any) => <tr key={m.date} className="border-b border-plum-100"><td className="py-2 pr-3">{fmtDate(m.date)}</td><td className="py-2 pr-3">{m.totalAccounts ?? '–'}</td><td className="py-2 pr-3">{m.activeAccounts ?? '–'}</td><td className="py-2 pr-3">{m.paidAccounts ?? '–'}</td><td className="py-2 whitespace-nowrap">{m.monthlyRecurringRevenue == null ? '–' : money(m.monthlyRecurringRevenue)}</td></tr>)}</tbody></table></div>}
        <p className="text-sm mt-3 text-ink/75">{d.metricsNote}</p></Card>
    </div>
  );
}

export function Recurring() {
  const { can } = useAuth(); const w = can('finance.write'); const clients = useClients(); const depts = useDepartments();
  const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false); const [fields, setFields] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/admin/recurring').then((r) => { setData(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setErr(''); setFields({}); setBusy(true);
    try { await api('/admin/recurring', { method: 'POST', body: { clientId: d.get('clientId'), divisionId: d.get('divisionId'), name: d.get('name'), amount: d.get('amount'), interval: d.get('interval'), startDate: d.get('startDate'), notes: d.get('notes') } }); form.reset(); setAdding(false); await load(); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save.'); }
    setBusy(false);
  }
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-bold text-plum">Recurring services</h1>{w && <button className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add service'}</button>}</div>
      {adding && <Card><form className="grid gap-3" onSubmit={add} aria-label="Add recurring service">
        <Field id="clientId" label="Client" error={fields.clientId}><select id="clientId" name="clientId" className="field" required defaultValue=""><option value="" disabled>Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{clientLabel(c)}</option>)}</select></Field>
        <Field id="name" label="Service" error={fields.name}><input id="name" name="name" className="field" required placeholder="e.g. Website care plan" /></Field>
        <div className="grid gap-3 sm:grid-cols-3"><Field id="amount" label="Amount (₹)" error={fields.amount}><input id="amount" name="amount" className="field" inputMode="decimal" required /></Field>
          <Field id="interval" label="Billed"><select id="interval" name="interval" className="field"><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></Field>
          <Field id="startDate" label="Starts" error={fields.startDate}><input id="startDate" name="startDate" type="date" className="field" required defaultValue={todayIST()} /></Field></div>
        <Field id="divisionId" label="Department"><select id="divisionId" name="divisionId" className="field" defaultValue=""><option value="">None</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save service'}</button></form></Card>}
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <>
        <Stat label="Contracted monthly income" value={money(data.contractedMonthly)} note="From active services. Agreed to bill, not money received." />
        <Card>{data.services.length === 0 ? <p>No recurring services yet.</p> : <ul className="divide-y divide-plum-100">{data.services.map((s: any) => (
          <li key={s.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{s.name} · {s.clientName}</span><Badge tone={s.status === 'active' ? 'green' : 'grey'}>{label(s.status)}</Badge></div>
            <p className="text-sm">{money(s.amount)} {s.interval}{s.interval === 'yearly' ? ` (${money(s.monthlyEquivalent)} a month)` : ''}{s.divisionName ? ` · ${s.divisionName}` : ''} · from {fmtDate(s.startDate)}</p>
            {w && <select aria-label={`Status of ${s.name}`} className="field mt-2" value={s.status} onChange={async (e) => { try { await api(`/admin/recurring/${s.id}`, { method: 'PATCH', body: { status: e.target.value } }); load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed.'); } }}>{['active', 'paused', 'ended'].map((o) => <option key={o} value={o}>{label(o)}</option>)}</select>}</li>))}</ul>}</Card>
        <p className="text-sm text-ink/75">{data.note}</p></>}
    </div>
  );
}
