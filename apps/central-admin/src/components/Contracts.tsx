import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, fmtDate, label, money } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field } from '../ui';

const STATUS = ['draft', 'active', 'expired', 'terminated'];
export function Contracts({ clientId }: { clientId: string }) {
  const { can } = useAuth(); const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api(`/admin/clients/${clientId}/contracts`).then((r) => setList(r.contracts)).catch((e) => setErr(e.message)), [clientId]);
  useEffect(() => { void load(); }, [load]);
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); const form = e.currentTarget; const b: Record<string, string> = {}; new FormData(form).forEach((v, k) => { b[k] = String(v); });
    try { await api(`/admin/clients/${clientId}/contracts`, { method: 'POST', body: b }); form.reset(); await load(); } catch (x) { setErr((x as Error).message); }
  }
  async function setStatus(id: number, status: string) { setErr(''); try { await api(`/admin/contracts/${id}`, { method: 'PATCH', body: { status } }); await load(); } catch (x) { setErr((x as Error).message); } }
  if (!list && !err) return null;
  return (<Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Contracts</h2>
    {err && <Alert>{err}</Alert>}
    {list?.length === 0 && <p>No contracts yet.</p>}
    {list && list.length > 0 && <ul className="divide-y divide-line">{list.map((c) => <li key={c.id} className="grid gap-1 py-3">
      <span className="flex flex-wrap items-center gap-2"><strong className="break-words">{c.title}</strong><Badge tone={c.status === 'active' ? 'green' : 'grey'}>{label(c.status)}</Badge></span>
      <span className="text-sm">{[c.startDate && `From ${fmtDate(c.startDate)}`, c.endDate && `Ends ${fmtDate(c.endDate)}`, c.value != null && money(c.value)].filter(Boolean).join(' · ')}</span>
      {c.signedUrl && <a className="inline-flex min-h-11 items-center break-all underline" href={c.signedUrl} target="_blank" rel="noopener noreferrer">Signed copy</a>}
      {c.notes && <span className="text-sm break-words">{c.notes}</span>}
      {can('proposals.write') && <select aria-label={`Status of ${c.title}`} className="field sm:w-48" value={c.status} onChange={(e) => setStatus(c.id, e.target.value)}>{STATUS.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>}
    </li>)}</ul>}
    {can('proposals.write') && <form className="grid gap-3 sm:grid-cols-2" onSubmit={add}>
      <div className="sm:col-span-2"><Field id="ctitle" label="New contract title"><input id="ctitle" name="title" className="field" required minLength={2} maxLength={150} /></Field></div>
      <Field id="cstart" label="Start date"><input id="cstart" name="startDate" type="date" className="field" /></Field>
      <Field id="cend" label="End date"><input id="cend" name="endDate" type="date" className="field" /></Field>
      <Field id="cval" label="Value (₹)"><input id="cval" name="value" inputMode="decimal" className="field" /></Field>
      <Field id="cstat" label="Status"><select id="cstat" name="status" className="field">{STATUS.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
      <div className="sm:col-span-2"><Field id="curl" label="Signed copy link (https)"><input id="curl" name="signedUrl" type="url" className="field" placeholder="https://" /></Field></div>
      <button className="btn btn-primary sm:col-span-2">Add contract</button></form>}
  </Card>);
}
