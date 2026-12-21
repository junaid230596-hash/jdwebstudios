import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, money } from '../api';
import { useAuth } from '../auth';
import { Alert, Card, Field } from '../ui';

export function DeptPlan({ id }: { id: string }) {
  const { can } = useAuth();
  const [month, setMonth] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7));
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const base = `/admin/departments/${id}`;
  const load = useCallback(() => api(`${base}/plan?month=${month}`).then(setD).catch((e) => setErr(e.message)), [base, month]);
  useEffect(() => { setD(null); void load(); }, [load]);
  async function send(path: string, method: string, body: object) {
    setErr(''); try { await api(base + path, { method, body }); await load(); return true; } catch (e) { setErr((e as Error).message); return false; }
  }
  const submit = (path: string, method: string, extra: object = {}) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const form = e.currentTarget; const body: Record<string, unknown> = { ...extra };
    new FormData(form).forEach((v, k) => { body[k] = String(v); });
    if (await send(path, method, body)) form.reset();
  };
  return (<>
    {err && <Alert>{err}</Alert>}
    {d?.money && <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Monthly budget</h2>
      <Field id="bmonth" label="Month"><input id="bmonth" type="month" className="field" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
      <p>Budget: <strong>{d.money.budget == null ? 'Not set' : money(d.money.budget)}</strong> · Expenses: <strong>{money(d.money.spent)}</strong>
        {d.money.budget != null && <> · {d.money.spent > d.money.budget ? `Over by ${money(d.money.spent - d.money.budget)}` : `${money(d.money.budget - d.money.spent)} left`}</>}</p>
      {can('finance.write') && <form className="grid gap-3" onSubmit={submit('/budget', 'PUT', { month })}>
        <Field id="amount" label="Budget (₹)"><input id="amount" name="amount" className="field" inputMode="decimal" required /></Field>
        <button className="btn btn-primary">Save budget</button></form>}
    </Card>}
    {d && <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Goals</h2>
      {d.goals.length === 0 ? <p>No goals yet.</p> : <ul className="divide-y divide-line">{d.goals.map((g: any) => <li key={g.id} className="grid gap-2 py-3 sm:flex sm:items-center sm:justify-between">
        <span>{g.title}{g.dueOn && <span className="text-sm text-muted"> · due {g.dueOn}</span>}</span>
        {can('goals.manage') ? <select aria-label={`Status of ${g.title}`} className="field sm:w-40" value={g.status} onChange={(e) => send(`/goals/${g.id}`, 'PATCH', { status: e.target.value })}>
          {['planned', 'active', 'at_risk', 'completed', 'cancelled'].map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}</select> : <span>{g.status.replace('_', ' ')}</span>}
      </li>)}</ul>}
      {can('goals.manage') && <form className="grid gap-3" onSubmit={submit('/goals', 'POST')}>
        <Field id="title" label="New goal"><input id="title" name="title" className="field" required minLength={3} maxLength={180} /></Field>
        <Field id="dueOn" label="Due date (optional)"><input id="dueOn" name="dueOn" type="date" className="field" /></Field>
        <button className="btn btn-primary">Add goal</button></form>}
    </Card>}
  </>);
}
