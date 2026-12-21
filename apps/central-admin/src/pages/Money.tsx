import { downloadCsv, toCsv } from '../csv';
import { CashFlow } from '../components/CashFlow';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, fmtDate, label, money, monthStartIST, todayIST } from '../api';
import { useAuth } from '../auth';
import { useBusinessUnits } from '../useBusinessUnits';
import { Alert, Badge, Card, Field, PageHeader, Spinner, Stat, clientLabel, useClients, useDepartments } from '../ui';
import { ask } from '../components/overlay';
import { Icon } from '../components/icons';
import { buildNav } from '../nav';

const CATS = ['hosting', 'domains', 'software', 'marketing', 'salaries', 'contractors', 'equipment', 'travel', 'office', 'taxes_fees', 'other'];

export function Expenses() {
  const { can } = useAuth(); const w = can('finance.write'); const depts = useDepartments();
  const [from, setFrom] = useState(monthStartIST()); const [to, setTo] = useState(todayIST()); const [cat, setCat] = useState('');
  const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false); const [fields, setFields] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const load = useCallback(() => { const p = new URLSearchParams({ from, to }); if (cat) p.set('category', cat); return api(`/admin/expenses?${p}`).then((r) => { setData(r); setErr(''); }).catch((e) => setErr(e.message)); }, [from, to, cat]);
  useEffect(() => { load(); }, [load]);
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setErr(''); setFields({}); setBusy(true);
    try { await api('/admin/expenses', { method: 'POST', body: { category: d.get('category'), amount: d.get('amount'), expenseDate: d.get('expenseDate'), vendor: d.get('vendor'), description: d.get('description'), paymentStatus: d.get('paymentStatus'), divisionId: d.get('divisionId') } }); form.reset(); setAdding(false); await load(); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save.'); }
    setBusy(false);
  }
  return (
    <div className="grid gap-4">
      <PageHeader title="Expenses" actions={w && <button className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add expense'}</button>} />
      {adding && <Card><form className="grid gap-3" onSubmit={add} aria-label="Add expense">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="category" label="Category" error={fields.category}><select id="category" name="category" className="field">{CATS.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field>
          <Field id="amount" label="Amount (₹)" error={fields.amount}><input id="amount" name="amount" className="field" inputMode="decimal" required /></Field>
          <Field id="expenseDate" label="Date" error={fields.expenseDate}><input id="expenseDate" name="expenseDate" type="date" className="field" required defaultValue={todayIST()} /></Field></div>
        <div className="grid gap-3 sm:grid-cols-2"><Field id="vendor" label="Vendor"><input id="vendor" name="vendor" className="field" maxLength={150} /></Field>
          <Field id="paymentStatus" label="Payment"><select id="paymentStatus" name="paymentStatus" className="field"><option value="paid">Paid</option><option value="unpaid">Not paid yet</option></select></Field></div>
        <Field id="divisionId" label="Department"><select id="divisionId" name="divisionId" className="field" defaultValue=""><option value="">Not set</option>{depts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <Field id="description" label="Description"><input id="description" name="description" className="field" maxLength={500} /></Field>
        <p className="text-sm">Receipt file attachments will be added with secure file storage in a later milestone.</p>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save expense'}</button></form></Card>}
      <Card className="grid gap-3 sm:grid-cols-3">
        <Field id="ef" label="From"><input id="ef" type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field id="et" label="To"><input id="et" type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field id="ec" label="Category"><select id="ec" className="field" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All</option>{CATS.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field>
      </Card>
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <Card><p className="font-semibold mb-2">Total in range: {money(data.totalAmount)}</p>{data.expenses.length === 0 ? <p>No expenses in this range.</p> :
        <ul className="divide-y divide-line">{data.expenses.map((x: any) => (
          <li key={x.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{label(x.category)} · {money(x.amount)}</span><Badge tone={x.paymentStatus === 'paid' ? 'green' : 'red'}>{x.paymentStatus === 'paid' ? 'Paid' : 'Not paid'}</Badge></div>
            <p className="text-sm">{fmtDate(x.expenseDate)}{x.vendor ? ` · ${x.vendor}` : ''}{x.description ? ` · ${x.description}` : ''}</p>
            {w && <div className="flex gap-2 mt-2">{x.paymentStatus === 'unpaid' && <button className="btn btn-ghost text-heading" onClick={async () => { await api(`/admin/expenses/${x.id}`, { method: 'PATCH', body: { paymentStatus: 'paid' } }); load(); }}>Mark paid</button>}
              <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask('Remove this expense from your records?')) { await api(`/admin/expenses/${x.id}/void`, { method: 'POST', body: {} }); load(); } }}>Remove</button></div>}</li>))}</ul>}</Card>}
    </div>
  );
}

export function Proposals() {
  const { can } = useAuth(); const w = can('proposals.write'); const clients = useClients();
  const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false); const [fields, setFields] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/admin/proposals').then((r) => { setData(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setErr(''); setFields({}); setBusy(true);
    try { await api('/admin/proposals', { method: 'POST', body: { clientId: d.get('clientId'), title: d.get('title'), scope: d.get('scope'), amount: d.get('amount'), validUntil: d.get('validUntil') } }); form.reset(); setAdding(false); await load(); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save.'); }
    setBusy(false);
  }
  return (
    <div className="grid gap-4">
      <PageHeader title="Proposals" actions={w && <button className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'New proposal'}</button>} />
      {adding && <Card><form className="grid gap-3" onSubmit={add} aria-label="New proposal">
        <Field id="clientId" label="Client" error={fields.clientId}><select id="clientId" name="clientId" className="field" required defaultValue=""><option value="" disabled>Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{clientLabel(c)}</option>)}</select></Field>
        <Field id="title" label="Title" error={fields.title}><input id="title" name="title" className="field" required /></Field>
        <div className="grid gap-3 sm:grid-cols-2"><Field id="amount" label="Proposed amount (₹, optional)" error={fields.amount}><input id="amount" name="amount" className="field" inputMode="decimal" /></Field>
          <Field id="validUntil" label="Valid until" error={fields.validUntil}><input id="validUntil" name="validUntil" type="date" className="field" /></Field></div>
        <Field id="scope" label="Scope and deliverables" error={fields.scope}><textarea id="scope" name="scope" rows={4} className="field" /></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save proposal'}</button></form></Card>}
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <Card>{data.proposals.length === 0 ? <p>No proposals yet.</p> :
        <ul className="divide-y divide-line">{data.proposals.map((p: any) => (
          <li key={p.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{p.number} · {p.title}</span><Badge tone={p.status === 'accepted' ? 'green' : p.status === 'rejected' ? 'red' : 'plum'}>{label(p.status)}</Badge></div>
            <p className="text-sm">{p.clientName}{p.amount != null ? ` · ${money(p.amount)}` : ''}{p.validUntil ? ` · Valid until ${fmtDate(p.validUntil)}` : ''}</p>
            {w && <select aria-label={`Status of ${p.number}`} className="field mt-2" value={p.status} onChange={async (e) => { try { await api(`/admin/proposals/${p.id}`, { method: 'PATCH', body: { status: e.target.value } }); load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Failed.'); } }}>{['draft', 'sent', 'accepted', 'rejected'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>}</li>))}</ul>}</Card>}
    </div>
  );
}

export function Reports() {
  const { can } = useAuth();
  const [from, setFrom] = useState(monthStartIST()); const [to, setTo] = useState(todayIST());
  const [unit, setUnit] = useState(''); const units = useBusinessUnits(); const [byUnit, setByUnit] = useState<any>(null);
  const [deps, setDeps] = useState<any>(null); const [fin, setFin] = useState<any>(null); const [sales, setSales] = useState<any>(null); const [out, setOut] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => {
    setErr(''); const q = `from=${from}&to=${to}&businessUnitId=${unit}`;
    if (can('finance.read') && can('reports.read')) api(`/admin/reports/finance?${q}`).then(setFin).catch((e) => setErr(e.message)); else setFin(null);
    if (can('finance.read') && can('reports.read')) api(`/admin/reports/departments?${q}`).then(setDeps).catch(() => undefined); else setDeps(null);
    if (can('reports.read')) api(`/admin/reports/sales?${q}`).then(setSales).catch((e) => setErr(e.message)); else setSales(null);
    if (can('finance.read')) api(`/admin/reports/outstanding?businessUnitId=${unit}`).then(setOut).catch(() => undefined);
    if (can('finance.read') && can('reports.read')) api(`/admin/reports/finance/by-unit?from=${from}&to=${to}`).then(setByUnit).catch(() => undefined); else setByUnit(null);
  }, [from, to, unit]);
  return (
    <div className="grid gap-4">
      <h1>Reports</h1>
      {can('finance.read') && can('reports.read') && <CashFlow />}
      <Card className="grid gap-3 sm:grid-cols-2"><Field id="rf" label="From"><input id="rf" type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field id="rt" label="To"><input id="rt" type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></Field></Card>
      <Card><button type="button" className="btn btn-ghost min-h-11" onClick={() => downloadCsv(`report-${from}-to-${to}.csv`, toCsv([{ title: `Report ${from} to ${to}`, rows: [{ from, to }] }, { title: 'By business unit', rows: Array.isArray(byUnit) ? byUnit : byUnit?.units }, { title: 'By department', rows: deps?.departments }, { title: 'Expenses by category', rows: fin?.expenses?.byCategory }, { title: 'Invoices with a balance due', rows: out?.invoices }, { title: 'Leads by source', rows: sales?.bySource }, { title: 'Money summary', rows: fin ? [{ income: fin.income, expenses: fin.expenses?.total, outstanding: fin.outstanding, recurring: fin.recurring }] : [] }]))}>Download this report as CSV</button></Card>
      <Card><label htmlFor="runit" className="font-semibold block">Business unit</label><select id="runit" className="field" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">All business units</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}<option value="none">Not assigned</option></select>
        <p className="text-sm mt-1 text-muted">A record belongs to the business unit of its department. Link departments to business units on the Departments page.</p></Card>
      {err && <Alert>{err}</Alert>}
      {byUnit && <Card><h2 className="text-xl font-bold text-heading mb-2">By business unit</h2><ul className="divide-y divide-line" aria-label="Money by business unit">{byUnit.rows.map((x: any) => (
        <li key={x.businessUnit.id ?? 'none'} className="py-3"><p className="font-semibold">{x.businessUnit.name}</p><p className="text-sm">Invoiced {money(x.figures.invoiced)} · Collected {money(x.figures.collected)} · Expenses {money(x.figures.expenses)} · Owed {money(x.figures.outstandingReceivables)} · Profit estimate {money(x.figures.profitEstimate)}</p></li>))}
        <li className="py-3"><p className="font-semibold">All together</p><p className="text-sm">Invoiced {money(byUnit.overall.invoiced)} · Collected {money(byUnit.overall.collected)} · Expenses {money(byUnit.overall.expenses)} · Owed {money(byUnit.overall.outstandingReceivables)} · Profit estimate {money(byUnit.overall.profitEstimate)}</p></li></ul>
        <p className="text-sm mt-2 text-muted">{byUnit.note}</p></Card>}
      {fin && <>
        <p className="font-semibold">Money report for {fmtDate(fin.range.from)} to {fmtDate(fin.range.to)}</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Invoiced" value={money(fin.invoiced.amount)} note={`${fin.invoiced.count} invoices issued`} />
          <Stat label="Collected" value={money(fin.collected.amount)} note={`${fin.collected.count} payments received`} />
          <Stat label="Expenses recorded" value={money(fin.expenses.recorded)} note={`${money(fin.expenses.unpaid)} not yet paid`} />
          <Stat label="Profit estimate" value={money(fin.profitEstimate.amount)} note="Collected minus expenses" />
        </div>
        <Card><h2 className="text-xl font-bold text-heading mb-2">Outstanding receivables (today)</h2><p className="text-2xl font-display font-bold">{money(fin.outstandingReceivables.amount)}</p>
          <p className="text-sm">{fin.outstandingReceivables.invoices} invoices with a balance; {money(fin.outstandingReceivables.overdueAmount)} overdue.</p></Card>
        <Card><h2 className="text-xl font-bold text-heading mb-2">Recurring services</h2><p className="text-2xl font-display font-bold">{money(fin.recurring.contractedMonthly)} <span className="text-base font-normal">a month</span></p><p className="text-sm">{fin.recurring.activeServices} active. {fin.recurring.note}</p></Card>
        {fin.expenses.byCategory.length > 0 && <Card><h2 className="text-xl font-bold text-heading mb-2">Expenses by category</h2><ul>{fin.expenses.byCategory.map((c: any) => <li key={c.category} className="flex justify-between py-1"><span>{label(c.category)}</span><span>{money(c.amount)}</span></li>)}</ul></Card>}
        <p className="text-sm text-muted">{fin.invoiced.note} {fin.collected.note} {fin.profitEstimate.note}</p></>}
      {deps && <Card><h2 className="text-xl font-bold text-heading mb-2">By department</h2><ul className="divide-y divide-line">{deps.departments.map((x: any) => (
        <li key={x.id ?? 'none'} className="py-3"><p className="font-semibold">{x.name}</p><p className="text-sm">Invoiced {money(x.invoiced)} · Collected {money(x.collected)} · Expenses {money(x.expensesRecorded)} · Profit estimate {money(x.profitEstimate)}{x.contractedMonthlyRecurring ? ` · Recurring ${money(x.contractedMonthlyRecurring)}/mo` : ''}</p></li>))}</ul><p className="text-sm mt-2 text-muted">{deps.note}</p></Card>}
      {out && out.invoices.length > 0 && <Card><h2 className="text-xl font-bold text-heading mb-2">Invoices with a balance due</h2>
        <ul className="divide-y divide-line">{out.invoices.map((i: any) => <li key={i.id}><Link to={`/invoices/${i.id}`} className="flex flex-wrap justify-between gap-2 py-3 min-h-12"><span>{i.number} · {i.clientName}{i.dueDate ? ` · due ${fmtDate(i.dueDate)}` : ''}</span><span className={i.overdue ? 'text-bad-fg font-semibold' : ''}>{money(i.outstanding)}</span></Link></li>)}</ul></Card>}
      {sales && <>
        <p className="font-semibold">Sales and delivery for {fmtDate(sales.range.from)} to {fmtDate(sales.range.to)}</p>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Leads created" value={sales.leads.created} /><Stat label="Converted to clients" value={sales.leads.convertedToClients} />
          <Stat label="Conversion" value={sales.leads.conversionPercent == null ? 'No data' : `${sales.leads.conversionPercent}%`} /><Stat label="Projects completed" value={sales.projects.completedInRange} /></div>
        <Card><h2 className="text-xl font-bold text-heading mb-2">Leads by source</h2>{sales.bySource.length === 0 ? <p>No leads in this range.</p> : <ul>{sales.bySource.map((s: any) => <li key={s.source} className="flex justify-between py-1"><span>{s.source}</span><span>{s.count}</span></li>)}</ul>}</Card>
        <p className="text-sm text-muted">{sales.leads.note}</p></>}
      {!fin && !sales && <p>You do not have access to any reports.</p>}
    </div>
  );
}

export function More() {
  const { can } = useAuth();
  const groups = buildNav(can);
  return (
    <div className="grid gap-6"><PageHeader title="More" subtitle="Every area you have access to." />
      {groups.map((g) => <section key={g.key} aria-label={g.label} className="grid gap-2"><h2 className="text-sm font-bold uppercase tracking-wider text-muted">{g.label}</h2>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{g.items.map((i) => <Link key={i.to} to={i.to} className="card flex min-h-14 items-center gap-3 px-4 font-semibold text-heading hover:bg-tint"><span className="grid size-9 place-items-center rounded-lg bg-tint"><Icon name={i.icon} size={18} /></span>{i.label}<Icon name="chevron-right" size={16} className="ml-auto text-muted" /></Link>)}</div></section>)}
    </div>
  );
}
