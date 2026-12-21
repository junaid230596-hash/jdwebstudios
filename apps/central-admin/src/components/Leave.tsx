import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, fmtDate, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field } from '../ui';

export function Leave() {
  const { can } = useAuth(); const [mine, setMine] = useState<any>(null); const [pending, setPending] = useState<any[]>([]); const [err, setErr] = useState('');
  const load = useCallback(async () => {
    try { if (can('attendance.self')) setMine(await api('/admin/leave/me')); if (can('attendance.manage')) setPending((await api('/admin/leave/pending')).requests); } catch (e) { setErr((e as Error).message); }
  }, [can]);
  useEffect(() => { void load(); }, [load]);
  const act = async (path: string, body: object = {}) => { setErr(''); try { await api(`/admin/leave${path}`, { method: 'POST', body }); await load(); return true; } catch (e) { setErr((e as Error).message); return false; } };
  async function request(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const b: Record<string, string> = {}; new FormData(form).forEach((v, k) => { b[k] = String(v); });
    if (await act('', b)) form.reset();
  }
  const range = (l: any) => `${fmtDate(l.from)}${l.to !== l.from ? ` to ${fmtDate(l.to)}` : ''}`;
  return (<>
    {err && <Alert>{err}</Alert>}
    {mine?.linked && <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">My leave</h2>
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={request}>
        <Field id="lfrom" label="From"><input id="lfrom" name="from" type="date" className="field" required /></Field>
        <Field id="lto" label="To"><input id="lto" name="to" type="date" className="field" required /></Field>
        <div className="sm:col-span-2"><Field id="lreason" label="Reason (optional)"><input id="lreason" name="reason" maxLength={300} className="field" /></Field></div>
        <button className="btn btn-primary sm:col-span-2">Request leave</button></form>
      {mine.requests.length > 0 && <ul className="divide-y divide-line" aria-label="My leave requests">{mine.requests.map((l: any) => <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span>{range(l)}</span><span className="flex items-center gap-2"><Badge tone={l.status === 'approved' ? 'green' : l.status === 'pending' ? 'grey' : 'red'}>{label(l.status)}</Badge>
          {l.status === 'pending' && <button className="btn btn-ghost min-h-11" onClick={() => act(`/${l.id}/cancel`)}>Cancel</button>}</span></li>)}</ul>}
    </Card>}
    {can('attendance.manage') && <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Leave waiting for a decision</h2>
      {pending.length === 0 ? <p>No requests are waiting.</p> : <ul className="divide-y divide-line" aria-label="Pending leave">{pending.map((l) => <li key={l.id} className="grid gap-2 py-3 sm:flex sm:items-center sm:justify-between">
        <span><strong>{l.name}</strong> · {range(l)}{l.reason && <span className="block text-sm break-words">{l.reason}</span>}</span>
        <span className="flex gap-2"><button className="btn btn-primary min-h-11" onClick={() => act(`/${l.id}/decide`, { decision: 'approved' })}>Approve</button>
          <button className="btn btn-ghost min-h-11" onClick={() => act(`/${l.id}/decide`, { decision: 'rejected' })}>Reject</button></span></li>)}</ul>}
    </Card>}
  </>);
}
