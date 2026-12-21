import { Trend } from '../components/Trend';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, inr, money } from '../api';
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, SkeletonStats, Stat } from '../ui';
import { useAuth } from '../auth';
import { useBusinessUnits } from '../useBusinessUnits';

export default function Dashboard() {
  const { can, me } = useAuth();
  const [d, setD] = useState<any>(null); const [fin, setFin] = useState<any>(null); const [finErr, setFinErr] = useState(false);
  const [err, setErr] = useState(''); const [unit, setUnit] = useState(''); const units = useBusinessUnits();
  const load = useCallback(() => { setErr(''); api('/admin/dashboard').then(setD).catch((e) => setErr(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (can('finance.read')) { setFinErr(false); api(`/admin/dashboard/finance?businessUnitId=${unit}`).then(setFin).catch(() => setFinErr(true)); } }, [unit]);
  if (err) return <div className="grid gap-5"><PageHeader title="Overview" /><ErrorState message={err} onRetry={load} /></div>;
  if (!d) return <div className="grid gap-5"><PageHeader title="Overview" /><SkeletonStats count={5} /><div className="grid gap-5 lg:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div></div>;
  const max = Math.max(1, ...d.stages.map((s: any) => s.count));
  const first = me?.user.fullName.split(' ')[0];
  return (
    <div className="grid gap-6">
      <PageHeader title="Overview" subtitle={first ? `Welcome back, ${first}.` : undefined} />
      <section aria-label="Leads and pipeline" className={`grid grid-cols-2 gap-3 ${d.activeClients != null ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
        <Stat icon="target" label="New leads (30 days)" value={d.newLeads30d} />
        <Stat icon="clock" label="Follow-ups due" value={d.followUpsDue} />
        <Stat icon="trend" label="Open pipeline (estimated)" value={inr(d.openPipelineValue)} note={`${d.openLeads} open ${d.openLeads === 1 ? 'lead' : 'leads'}`} />
        <Stat icon="chart" label="Win rate" value={d.winRatePercent == null ? 'No data' : `${d.winRatePercent}%`} note={`${d.won} won, ${d.lost} lost`} />
        {d.activeClients != null && <Stat icon="users" label="Active clients" value={d.activeClients} />}
      </section>

      {can('finance.read') && <section aria-label="Money this month" className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 className="text-xl font-bold">Money this month</h2>
          <div className="w-full sm:w-64"><label htmlFor="dunit" className="font-semibold block mb-1 text-heading">Business unit</label><select id="dunit" className="field" value={unit} onChange={(e) => setUnit(e.target.value)}><option value="">All business units</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}<option value="none">Not assigned</option></select></div>
        </div>
        {finErr ? <ErrorState message="The money figures could not be loaded." onRetry={() => { setFinErr(false); api(`/admin/dashboard/finance?businessUnitId=${unit}`).then(setFin).catch(() => setFinErr(true)); }} />
          : !fin ? <SkeletonStats count={4} />
          : <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat icon="wallet" label="Collected" value={money(fin.collected.amount)} note="Payments received" />
            <Stat icon="receipt" label="Invoiced" value={money(fin.invoiced.amount)} note="Issued invoices" />
            <Stat icon="trend" label="Expenses recorded" value={money(fin.expenses.recorded)} />
            <Stat icon="clock" label="Owed to you" value={money(fin.outstandingReceivables.amount)} note={`${money(fin.outstandingReceivables.overdueAmount)} overdue`} />
            <Stat icon="chart" label="Profit estimate" value={money(fin.profitEstimate.amount)} note="Collected minus expenses" />
            <Stat icon="briefcase" label="Active projects" value={fin.projects.active} />
            <Stat icon="check" label="Completed projects" value={fin.projects.completed} />
          </div>}
      </section>}

      {can('finance.read') && <Trend />}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card><div className="flex items-center justify-between gap-3 mb-4"><h2 className="text-lg font-bold">Pipeline</h2>{can('leads.read') && <Link to="/pipeline" className="text-sm font-semibold text-heading underline underline-offset-4">View pipeline</Link>}</div>
          {d.stages.length === 0 ? <EmptyState icon="kanban" title="No pipeline stages yet">Stages appear here once they are set up.</EmptyState> :
            <ul className="grid gap-4">{d.stages.map((s: any) => (
              <li key={s.key}><div className="flex flex-wrap justify-between gap-x-3 text-sm"><span className="font-semibold text-heading">{s.name}</span><span className="text-muted">{s.count} · {inr(s.value)}</span></div>
                <div className="h-2 rounded-full bg-subtle mt-1.5 overflow-hidden" role="img" aria-label={`${s.name}: ${s.count} of the busiest stage's ${max}`}><div className="h-2 rounded-full bg-plum transition-[width] duration-500" style={{ width: `${(s.count / max) * 100}%` }} /></div></li>))}</ul>}</Card>
        <Card><div className="flex items-center justify-between gap-3 mb-3"><h2 className="text-lg font-bold">Follow-ups due</h2>{can('leads.read') && <Link to="/leads" className="text-sm font-semibold text-heading underline underline-offset-4">All leads</Link>}</div>
          {d.followUps.length === 0 ? <EmptyState icon="check" title="Nothing due">New follow-up dates you set will show up here.</EmptyState> :
            <ul className="divide-y divide-line">{d.followUps.map((l: any) => (
              <li key={l.id}><Link to={`/leads/${l.id}`} className="flex flex-wrap items-center justify-between gap-3 min-h-14 py-2.5 -mx-2 px-2 rounded-lg hover:bg-tint">
                <span className="min-w-0"><span className="font-semibold text-heading block truncate">{l.name}</span><span className="text-sm text-muted">{l.company || l.service}</span></span>
                <Badge tone="red">{fmtDate(l.nextFollowUp)}</Badge></Link></li>))}</ul>}</Card>
      </div>
      <p className="text-sm text-muted">Pipeline amounts are estimates entered on leads, not money received. Collected money comes only from recorded payments.</p>
    </div>
  );
}
