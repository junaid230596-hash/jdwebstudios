import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, inr, money } from '../api';
import { Alert, Badge, Card, Spinner, Stat } from '../ui';
import { useAuth } from '../auth';
import { useBusinessUnits } from '../useBusinessUnits';

export default function Dashboard() {
  const { can } = useAuth();
  const [d, setD] = useState<any>(null); const [fin, setFin] = useState<any>(null); const [err, setErr] = useState(''); const [unit, setUnit] = useState(''); const units = useBusinessUnits();
  useEffect(() => { api('/admin/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { if (can('finance.read')) api(`/admin/dashboard/finance?businessUnitId=${unit}`).then(setFin).catch(() => undefined); }, [unit]);
  if (err) return <Alert>{err}</Alert>;
  if (!d) return <Spinner />;
  const max = Math.max(1, ...d.stages.map((s: any) => s.count));
  return (
    <div className="grid gap-5">
      <h1 className="text-3xl font-bold text-plum">Overview</h1>
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Stat label="New leads (30 days)" value={d.newLeads30d} />
        <Stat label="Follow-ups due" value={d.followUpsDue} />
        <Stat label="Open pipeline (estimated)" value={inr(d.openPipelineValue)} note={`${d.openLeads} open ${d.openLeads === 1 ? "lead" : "leads"}`} />
        <Stat label="Win rate" value={d.winRatePercent == null ? 'No data' : `${d.winRatePercent}%`} note={`${d.won} won, ${d.lost} lost`} />
        {d.activeClients != null && <Stat label="Active clients" value={d.activeClients} />}
      </div>
      {fin && <section aria-label="Money this month" className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3"><h2 className="text-xl font-bold text-plum">Money this month</h2>
          <div><label htmlFor="dunit" className="font-semibold block">Business unit</label><select id="dunit" className="field" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">All business units</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}<option value="none">Not assigned</option></select></div></div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Invoiced" value={money(fin.invoiced.amount)} note="Issued invoices" />
          <Stat label="Collected" value={money(fin.collected.amount)} note="Payments received" />
          <Stat label="Expenses recorded" value={money(fin.expenses.recorded)} />
          <Stat label="Owed to you" value={money(fin.outstandingReceivables.amount)} note={`${money(fin.outstandingReceivables.overdueAmount)} overdue`} />
          <Stat label="Profit estimate" value={money(fin.profitEstimate.amount)} note="Collected minus expenses" />
          <Stat label="Active projects" value={fin.projects.active} /><Stat label="Completed projects" value={fin.projects.completed} />
        </div></section>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card><h2 className="text-xl font-bold text-plum mb-3">Pipeline</h2>
          <ul className="grid gap-3">{d.stages.map((s: any) => (
            <li key={s.key}><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{s.name}</span><span>{s.count} · {inr(s.value)}</span></div>
              <div className="h-2 rounded bg-mist mt-1"><div className="h-2 rounded bg-plum" style={{ width: `${(s.count / max) * 100}%` }} /></div></li>))}</ul></Card>
        <Card><h2 className="text-xl font-bold text-plum mb-3">Follow-ups due</h2>
          {d.followUps.length === 0 ? <p>Nothing due. New follow-up dates you set will show up here.</p> :
            <ul className="divide-y divide-plum-100">{d.followUps.map((l: any) => (
              <li key={l.id}><Link to={`/leads/${l.id}`} className="flex flex-wrap items-center justify-between gap-3 min-h-14 py-2">
                <span><span className="font-semibold">{l.name}</span><br /><span className="text-sm">{l.company || l.service}</span></span>
                <Badge tone="red">{fmtDate(l.nextFollowUp)}</Badge></Link></li>))}</ul>}</Card>
      </div>
      <p className="text-sm text-ink/75">Pipeline amounts are estimates entered on leads, not money received. Collected money comes only from recorded payments.</p>
    </div>
  );
}
