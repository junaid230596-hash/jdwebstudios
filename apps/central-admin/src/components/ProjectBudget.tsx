import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, money } from '../api';
import { useAuth } from '../auth';
import { Alert, Card, Field } from '../ui';

export function ProjectBudget({ id }: { id: string }) {
  const { can } = useAuth(); const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api(`/admin/projects/${id}/finance`).then(setD).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { void load(); }, [load]);
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('');
    try { await api(`/admin/projects/${id}/budget`, { method: 'PUT', body: { amount: String(new FormData(e.currentTarget).get('amount')) } }); await load(); } catch (x) { setErr((x as Error).message); }
  }
  if (!d && !err) return null;
  return (<Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Project budget</h2>
    {err && <Alert>{err}</Alert>}
    {d && <p>Budget: <strong>{d.budget == null ? 'Not set' : money(d.budget)}</strong> · Invoiced: <strong>{money(d.invoiced)}</strong> · Collected: <strong>{money(d.collected)}</strong>
      {d.budget != null && <> · {d.invoiced > d.budget ? `Invoiced ${money(d.invoiced - d.budget)} over budget` : `${money(d.budget - d.invoiced)} left to invoice`}</>}</p>}
    {can('finance.write') && <form className="grid gap-3" onSubmit={save}><Field id="pbudget" label="Budget (₹), empty to remove"><input id="pbudget" name="amount" inputMode="decimal" className="field" /></Field><button className="btn btn-primary">Save budget</button></form>}
    <p className="text-sm">Counts issued invoices linked to this project. Expenses are not tracked per project yet.</p>
  </Card>);
}
