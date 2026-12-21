import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, fmtDate, label, money, todayIST } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, PageHeader, Spinner, clientLabel, useClients, useDepartments } from '../ui';
import { ask } from '../components/overlay';

export const stateBadge = (i: any) => {
  if (i.status === 'draft') return <Badge tone="grey">Draft</Badge>;
  if (i.status === 'void') return <Badge tone="grey">Void</Badge>;
  if (i.paymentState === 'paid') return <Badge tone="green">Paid</Badge>;
  if (i.overdue) return <Badge tone="red">Overdue</Badge>;
  return <Badge tone="plum">{i.paymentState === 'partial' ? 'Partly paid' : 'Unpaid'}</Badge>;
};

export function Invoices() {
  const { can } = useAuth();
  const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [unpaid, setUnpaid] = useState(false); const [data, setData] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => {
    const t = setTimeout(() => { const p = new URLSearchParams(); if (q) p.set('search', q); if (status) p.set('status', status); if (unpaid) p.set('unpaid', '1'); api(`/admin/invoices?${p}`).then(setData).catch((e) => setErr(e.message)); }, 250);
    return () => clearTimeout(t);
  }, [q, status, unpaid]);
  return (
    <div className="grid gap-4">
      <PageHeader title="Invoices" actions={can('finance.write') && <Link to="/invoices/new" className="btn btn-primary">New invoice</Link>} />
      <Card className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2"><label htmlFor="iq" className="font-semibold block">Search</label><input id="iq" type="search" className="field" placeholder="Invoice number or client" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <div><label htmlFor="is" className="font-semibold block">Status</label><select id="is" className="field" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="draft">Draft</option><option value="issued">Issued</option><option value="void">Void</option></select></div>
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" className="size-5" checked={unpaid} onChange={(e) => setUnpaid(e.target.checked)} />Only invoices with a balance due</label>
      </Card>
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <Card>{data.invoices.length === 0 ? <p>No invoices yet.</p> :
        <ul className="divide-y divide-line">{data.invoices.map((i: any) => (
          <li key={i.id}><Link to={`/invoices/${i.id}`} className="list-row">
            <div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{i.number ?? 'Draft'}<span className="font-normal"> · {i.clientName}</span></span>{stateBadge(i)}</div>
            <p className="text-sm mt-1">{money(i.total)}{i.status === 'issued' && i.outstanding > 0 ? ` · ${money(i.outstanding)} due` : ''}{i.dueDate ? ` · Due ${fmtDate(i.dueDate)}` : ''}</p></Link></li>))}</ul>}</Card>}
    </div>
  );
}

const paise = (v: string) => { const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(v.trim()); return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0) : null; };
const qty100 = (v: string) => { const m = /^(\d{1,4})(?:\.(\d{1,2}))?$/.exec(v.trim()); return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0') || 0) : null; };
interface Row { description: string; quantity: string; unitPrice: string }

export function InvoiceEditor() {
  const { id } = useParams(); const nav = useNavigate(); const clients = useClients(); const depts = useDepartments(); const [divisionId, setDivisionId] = useState('');
  const [clientId, setClientId] = useState(''); const [projectId, setProjectId] = useState(''); const [projects, setProjects] = useState<any[]>([]);
  const [issueDate, setIssueDate] = useState(''); const [dueDate, setDueDate] = useState(''); const [discount, setDiscount] = useState(''); const [taxLabel, setTaxLabel] = useState(''); const [taxRate, setTaxRate] = useState(''); const [notes, setNotes] = useState('');
  const [currency, setCurrency] = useState('INR'); const [fxRate, setFxRate] = useState('');
  const [rows, setRows] = useState<Row[]>([{ description: '', quantity: '1', unitPrice: '' }]);
  const [err, setErr] = useState(''); const [fields, setFields] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(!!id);
  useEffect(() => {
    if (!id) return;
    api(`/admin/invoices/${id}`).then((r) => {
      const i = r.invoice; if (i.status !== 'draft') { nav(`/invoices/${id}`, { replace: true }); return; }
      setClientId(String(i.clientId)); setProjectId(i.projectId ? String(i.projectId) : ''); setDivisionId(i.divisionId ? String(i.divisionId) : ''); setIssueDate(i.issueDate ?? ''); setDueDate(i.dueDate ?? ''); setCurrency(i.currency ?? 'INR'); setFxRate(i.fxRate != null ? String(i.fxRate) : ''); setDiscount((i.currency !== 'INR' ? i.originalDiscount : i.discount) ? String(i.currency !== 'INR' ? i.originalDiscount : i.discount) : '');
      setTaxLabel(i.taxLabel ?? ''); setTaxRate(i.taxRatePercent != null ? String(i.taxRatePercent) : ''); setNotes(i.notes ?? '');
      setRows(r.items.length ? r.items.map((x: any) => ({ description: x.description, quantity: String(x.quantity), unitPrice: String(i.currency !== 'INR' && x.originalUnitPrice != null ? x.originalUnitPrice : x.unitPrice) })) : [{ description: '', quantity: '1', unitPrice: '' }]); setLoading(false);
    }).catch((e) => { setErr(e.message); setLoading(false); });
  }, [id]);
  useEffect(() => { setProjects([]); if (clientId) api(`/admin/projects?clientId=${clientId}&pageSize=100`).then((r) => setProjects(r.projects)).catch(() => undefined); }, [clientId]);

  const preview = useMemo(() => {
    let sub = 0;
    for (const r of rows) { const q = qty100(r.quantity), u = paise(r.unitPrice); if (q != null && u != null) sub += Math.round((q * u) / 100); }
    const d = discount ? paise(discount) ?? 0 : 0; const rate = Number(taxRate) || 0;
    const tax = rate > 0 ? Math.round(((Math.max(sub - d, 0)) * Math.round(rate * 100)) / 10000) : 0;
    return { sub: sub / 100, discount: d / 100, tax: tax / 100, total: (Math.max(sub - d, 0) + tax) / 100 };
  }, [rows, discount, taxRate]);

  const setRow = (n: number, k: keyof Row, v: string) => setRows(rows.map((r, i) => (i === n ? { ...r, [k]: v } : r)));
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); setFields({}); setBusy(true);
    const body = { currency, fxRate: currency === 'INR' ? undefined : fxRate, clientId, projectId, divisionId, issueDate, dueDate, discount, taxLabel, taxRatePercent: taxRate, notes, items: rows.filter((r) => r.description.trim() || r.unitPrice.trim()) };
    try { const r = id ? await api(`/admin/invoices/${id}`, { method: 'PUT', body }) : await api('/admin/invoices', { method: 'POST', body }); nav(`/invoices/${id ?? (r as any).id}`); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save.'); }
    setBusy(false);
  }
  if (loading) return <Spinner />;
  const f = (k: string) => ({ 'aria-invalid': fields[k] ? true : undefined, 'aria-describedby': fields[k] ? `${k}-err` : undefined });
  return (
    <form onSubmit={submit} className="grid gap-4" aria-label="Invoice form">
      <h1>{id ? 'Edit draft invoice' : 'New invoice'}</h1>
      {err && <Alert>{err}</Alert>}
      <Card className="grid gap-3">
        <Field id="clientId" label="Client" error={fields.clientId}><select id="clientId" className="field" required value={clientId} onChange={(e) => { setClientId(e.target.value); setProjectId(''); }}><option value="" disabled>Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{clientLabel(c)}</option>)}</select></Field>
        {projects.length > 0 && <Field id="projectId" label="Project (optional)"><select id="projectId" className="field" value={projectId} onChange={(e) => setProjectId(e.target.value)}><option value="">None</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>}
        <Field id="divisionId" label="Department (blank uses the project's department)" error={fields.divisionId}><select id="divisionId" className="field" value={divisionId} onChange={(e) => setDivisionId(e.target.value)}><option value="">Not set</option>{depts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="issueDate" label="Issue date (defaults to today when issued)" error={fields.issueDate}><input id="issueDate" type="date" className="field" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} /></Field>
          <Field id="dueDate" label="Due date" error={fields.dueDate}><input id="dueDate" type="date" className="field" value={dueDate} onChange={(e) => setDueDate(e.target.value)} {...f('dueDate')} /></Field>
        </div>
      </Card>
      <Card className="grid gap-4"><h2 className="text-xl font-bold text-heading">Items</h2>
        <div className="grid gap-2 sm:grid-cols-2"><div><label htmlFor="cur" className="font-semibold block">Currency</label><select id="cur" className="field" value={currency} onChange={(e) => setCurrency(e.target.value)}>{['INR', 'USD', 'EUR', 'GBP', 'AED'].map((c) => <option key={c}>{c}</option>)}</select></div>
          {currency !== 'INR' && <div><label htmlFor="fx" className="font-semibold block">Exchange rate (₹ per 1 {currency})</label><input id="fx" className="field" inputMode="decimal" placeholder="83.25" value={fxRate} onChange={(e) => setFxRate(e.target.value)} />{fields.fxRate && <Alert>{fields.fxRate}</Alert>}</div>}</div>
        {currency !== 'INR' && <p className="text-sm">Prices are entered in {currency} and converted to rupees at this rate, line by line. All reports and payments stay in rupees. The rate is fixed once the invoice is issued.</p>}
        {fields.items && <Alert>{fields.items}</Alert>}
        {rows.map((r, n) => (
          <div key={n} className="grid gap-2 rounded-lg bg-subtle p-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
            <div><label htmlFor={`d${n}`} className="font-semibold block">Description</label><input id={`d${n}`} className="field" value={r.description} onChange={(e) => setRow(n, 'description', e.target.value)} /></div>
            <div><label htmlFor={`q${n}`} className="font-semibold block">Quantity</label><input id={`q${n}`} className="field" inputMode="decimal" value={r.quantity} onChange={(e) => setRow(n, 'quantity', e.target.value)} /></div>
            <div><label htmlFor={`u${n}`} className="font-semibold block">Price ({currency === 'INR' ? '₹' : currency})</label><input id={`u${n}`} className="field" inputMode="decimal" value={r.unitPrice} onChange={(e) => setRow(n, 'unitPrice', e.target.value)} /></div>
            {rows.length > 1 && <button type="button" className="btn btn-ghost text-heading" aria-label={`Remove item ${n + 1}`} onClick={() => setRows(rows.filter((_, i) => i !== n))}>Remove</button>}
          </div>))}
        <button type="button" className="btn btn-ghost text-heading" onClick={() => setRows([...rows, { description: '', quantity: '1', unitPrice: '' }])}>Add item</button>
      </Card>
      <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Discount and tax</h2>
        <p className="text-sm">Tax is optional and none is assumed. If you charge tax, enter its name and rate. Totals are calculated and checked by the server when you save.</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id="discount" label="Discount (₹)" error={fields.discount}><input id="discount" className="field" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} {...f('discount')} /></Field>
          <Field id="taxLabel" label="Tax name (optional)"><input id="taxLabel" className="field" maxLength={30} value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} /></Field>
          <Field id="taxRate" label="Tax rate % (optional)" error={fields.taxRatePercent}><input id="taxRate" className="field" inputMode="decimal" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} /></Field>
        </div>
        <Field id="notes" label="Notes on the invoice"><textarea id="notes" className="field" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <dl className="grid grid-cols-2 gap-1 max-w-sm ml-auto text-right"><dt>Subtotal</dt><dd>{money(preview.sub)}</dd><dt>Discount</dt><dd>{money(preview.discount)}</dd><dt>Tax</dt><dd>{money(preview.tax)}</dd><dt className="font-bold">Total (preview)</dt><dd className="font-bold">{money(preview.total)}</dd></dl>
      </Card>
      <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save draft'}</button>
    </form>
  );
}

export function InvoiceDetail() {
  const { id } = useParams(); const nav = useNavigate(); const { can } = useAuth(); const w = can('finance.write');
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [pf, setPf] = useState<Record<string, string>>({}); const [perr, setPerr] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/admin/invoices/${id}`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Action failed.'); } };
  async function pay(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const fd = new FormData(form); setPerr(''); setPf({}); setBusy(true);
    try { await api(`/admin/invoices/${id}/payments`, { method: 'POST', body: { amount: fd.get('amount'), paidOn: fd.get('paidOn'), method: fd.get('method'), reference: fd.get('reference'), notes: fd.get('pnotes') } }); form.reset(); await load(); }
    catch (x) { if (x instanceof ApiError) { setPerr(x.message); setPf(x.fields); } else setPerr('Could not record payment.'); }
    setBusy(false);
  }
  if (err && !d) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/invoices" className="underline">Back to invoices</Link></div>;
  if (!d) return <Spinner />;
  const i = d.invoice;
  return (
    <div className="grid gap-4">
      <Link to="/invoices" className="no-print inline-flex min-h-11 items-center underline">All invoices</Link>
      {err && <Alert>{err}</Alert>}
      <Card className="print-card">
        <div className="flex flex-wrap justify-between gap-3">
          <div><h1 className="font-display text-2xl font-bold text-heading">{i.status === 'draft' ? 'Draft invoice' : 'Invoice'}</h1>{i.number && <p className="font-semibold">{i.number}</p>}<address className="mt-2 text-sm not-italic">From: <strong>{d.issuer.name}</strong>{[d.issuer.address, d.issuer.email, d.issuer.phone, d.issuer.website].filter(Boolean).map((v: string) => <span key={v} className="block break-words">{v}</span>)}</address></div>
          <div className="text-right">{stateBadge(i)}<p className="mt-2"><span className="text-sm">Bill to</span><br /><strong>{i.clientName}</strong></p></div>
        </div>
        <p className="mt-3 text-sm">{[i.issueDate && `Issued ${fmtDate(i.issueDate)}`, i.dueDate && `Due ${fmtDate(i.dueDate)}`, i.projectName && `Project: ${i.projectName}`, i.divisionName && `Department: ${i.divisionName}`].filter(Boolean).join(' · ')}</p>
        <div className="mt-4 overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b border-line"><th className="py-2 pr-3">Item</th><th className="py-2 pr-3 text-right">Qty</th><th className="py-2 pr-3 text-right">Price</th><th className="py-2 text-right">Amount</th></tr></thead>
          <tbody>{d.items.map((x: any, n: number) => <tr key={n} className="border-b border-line"><td className="py-2 pr-3">{x.description}</td><td className="py-2 pr-3 text-right">{x.quantity}</td><td className="py-2 pr-3 text-right whitespace-nowrap">{money(x.unitPrice)}</td><td className="py-2 text-right whitespace-nowrap">{money(x.lineTotal)}</td></tr>)}</tbody></table></div>
        <dl className="mt-4 grid grid-cols-2 gap-1 max-w-sm ml-auto text-right"><dt>Subtotal</dt><dd>{money(i.subtotal)}</dd>{i.discount > 0 && <><dt>Discount</dt><dd>-{money(i.discount)}</dd></>}
          {i.taxLabel && <><dt>{i.taxLabel} ({i.taxRatePercent}%)</dt><dd>{money(i.tax)}</dd></>}
          <dt className="font-bold">Total</dt><dd className="font-bold">{money(i.total)}</dd>
          {i.currency !== 'INR' && i.originalTotal != null && <><dt>In {i.currency}</dt><dd>{new Intl.NumberFormat('en-US', { style: 'currency', currency: i.currency }).format(i.originalTotal)} at ₹{i.fxRate} each</dd></>}
          {i.status === 'issued' && <><dt>Paid</dt><dd>{money(i.paid)}</dd><dt className="font-bold">Balance due</dt><dd className="font-bold">{money(i.outstanding)}</dd></>}</dl>
        {i.notes && <p className="mt-4 whitespace-pre-wrap break-words">{i.notes}</p>}
        {d.issuer.note && <p className="mt-3 text-sm whitespace-pre-wrap break-words">{d.issuer.note}</p>}
        {i.status === 'void' && <p className="mt-4 rounded-lg bg-subtle p-3">Voided: {i.voidReason}</p>}
      </Card>
      <div className="no-print grid gap-3">
        {i.status !== 'draft' && <button className="btn btn-ghost text-heading" onClick={() => window.print()}>Print or save as PDF</button>}
        {w && i.status === 'draft' && <div className="grid gap-3 sm:grid-cols-3">
          <Link to={`/invoices/${i.id}/edit`} className="btn btn-ghost text-heading">Edit draft</Link>
          <button className="btn btn-primary" onClick={async () => { if (await ask('Issue this invoice? It gets its invoice number and can no longer be edited.')) act(() => api(`/admin/invoices/${i.id}/issue`, { method: 'POST', body: {} })); }}>Issue invoice</button>
          <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask('Delete this draft?')) act(async () => { await api(`/admin/invoices/${i.id}`, { method: 'DELETE' }); nav('/invoices'); }); }}>Delete draft</button></div>}
        {w && i.status === 'issued' && i.outstanding > 0 && (
          <Card><h2 className="text-xl font-bold text-heading mb-3">Record a payment</h2>
            <form className="grid gap-3" onSubmit={pay} aria-label="Record payment">
              {perr && <Alert>{perr}</Alert>}
              <div className="grid gap-3 sm:grid-cols-3">
                <Field id="amount" label="Amount (₹)" error={pf.amount}><input id="amount" name="amount" className="field" inputMode="decimal" required defaultValue={String(i.outstanding)} /></Field>
                <Field id="paidOn" label="Received on" error={pf.paidOn}><input id="paidOn" name="paidOn" type="date" className="field" required defaultValue={todayIST()} max={todayIST()} /></Field>
                <Field id="method" label="Method"><select id="method" name="method" className="field" defaultValue="upi">{['cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other'].map((m) => <option key={m} value={m}>{label(m)}</option>)}</select></Field></div>
              <Field id="reference" label="Reference (optional)"><input id="reference" name="reference" className="field" maxLength={100} /></Field>
              <Field id="pnotes" label="Notes (optional)"><input id="pnotes" name="pnotes" className="field" maxLength={500} /></Field>
              <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Record payment'}</button></form></Card>)}
        {w && i.status === 'issued' && <button className="btn btn-ghost text-heading" onClick={() => { const reason = prompt('Reason for voiding this invoice?'); if (reason) act(() => api(`/admin/invoices/${i.id}/void`, { method: 'POST', body: { reason } })); }}>Void invoice</button>}
      </div>
      {d.payments.length > 0 && <Card><h2 className="text-xl font-bold text-heading mb-3">Payments and receipts</h2>
        <ul className="divide-y divide-line">{d.payments.map((p: any) => (
          <li key={p.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{p.receiptNumber} · {money(p.amount)}</span>{p.voidedAt ? <Badge tone="grey">Voided</Badge> : null}</div>
            <p className="text-sm">{fmtDate(p.paidOn)} · {label(p.method)}{p.reference ? ` · ${p.reference}` : ''}{p.voidReason ? ` · Void reason: ${p.voidReason}` : ''}</p>
            {w && !p.voidedAt && <button className="no-print btn btn-ghost text-heading mt-2" onClick={() => { const reason = prompt('Reason for voiding this payment?'); if (reason) act(() => api(`/admin/payments/${p.id}/void`, { method: 'POST', body: { reason } })); }}>Void payment</button>}</li>))}</ul></Card>}
    </div>
  );
}
