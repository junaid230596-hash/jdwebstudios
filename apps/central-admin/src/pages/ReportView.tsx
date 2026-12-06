import { useEffect, useState } from 'react';
import { api, ApiError, label, todayIST } from '../api';
import { Alert, Card, Spinner } from '../ui';

const SOURCES: Record<string, string> = { api: 'Website (server connection)', embed_form: 'Website form', manual: 'Added by hand', jd_website: 'JD Web Studios website', webhook: 'Webhook', wordpress: 'WordPress', import: 'Import', other: 'Other' };
const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
const Box = ({ title, value, hint }: { title: string; value: string | number; hint?: string }) => (
  <div className="rounded-xl border border-line bg-surface p-3"><p className="text-sm">{title}</p><p className="text-2xl font-bold text-heading">{value}</p>{hint && <p className="text-xs text-muted">{hint}</p>}</div>);
function Bars({ rows, name }: { rows: { key: string; label: string; count: number }[]; name: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return rows.length === 0 ? <p>No leads in this range.</p> : <ul className="grid gap-2" aria-label={name}>{rows.map((r) => (
    <li key={r.key}><div className="flex justify-between gap-2 text-sm"><span>{r.label}</span><span className="font-semibold">{r.count}</span></div><div className="h-3 rounded bg-subtle" aria-hidden="true"><div className="h-3 rounded bg-plum" style={{ width: `${(r.count / max) * 100}%` }} /></div></li>))}</ul>;
}

/** `path` is the report endpoint without query string. `workspaceId` (admin only) narrows to one workspace; empty means all. */
export function ReportView({ path, workspaceId, children }: { path: string; workspaceId?: string; children?: (r: any) => React.ReactNode }) {
  const [from, setFrom] = useState(addDays(todayIST(), -29)); const [to, setTo] = useState(todayIST()); const [applied, setApplied] = useState({ from, to });
  const [data, setData] = useState<any>(null); const [err, setErr] = useState('');
  const qs = new URLSearchParams({ from: applied.from, to: applied.to, ...(workspaceId ? { workspaceId } : {}) }).toString();
  useEffect(() => { setData(null); setErr(''); api(`${path}?${qs}`).then(setData).catch((e) => setErr(e instanceof ApiError ? e.message : 'Could not load the report.')); }, [path, qs]);
  const s = data?.summary; const maxDay = Math.max(1, ...(data?.byDay ?? []).map((d: any) => d.count));
  return (
    <div className="grid gap-4">
      <Card><form className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" aria-label="Report dates" onSubmit={(e) => { e.preventDefault(); setApplied({ from, to }); }}>
        <div><label htmlFor="rfrom" className="font-semibold block">From</label><input id="rfrom" type="date" className="field" value={from} max={to} onChange={(e) => setFrom(e.target.value)} required /></div>
        <div><label htmlFor="rto" className="font-semibold block">To</label><input id="rto" type="date" className="field" value={to} min={from} max={todayIST()} onChange={(e) => setTo(e.target.value)} required /></div>
        <button className="btn btn-primary">Show report</button></form>
        <div className="flex flex-wrap gap-2 mt-3">{[['Last 7 days', 6], ['Last 30 days', 29], ['Last 90 days', 89]].map(([t, n]) => <button key={t as string} type="button" className="btn btn-ghost text-heading" onClick={() => { const f = addDays(todayIST(), -(n as number)); setFrom(f); setTo(todayIST()); setApplied({ from: f, to: todayIST() }); }}>{t as string}</button>)}</div></Card>
      {err ? <Alert>{err}</Alert> : !data ? <Spinner /> : <>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" role="group" aria-label="Summary">
          <Box title="New leads" value={s.total} /><Box title="Won" value={s.won} hint={s.conversionRate == null ? undefined : `${s.conversionRate}% of new leads`} /><Box title="Lost" value={s.lost} /><Box title="Still open" value={s.open} />
          <Box title="First response" value={s.avgFirstResponseHours == null ? 'None yet' : `${s.avgFirstResponseHours} h`} hint="average, to first action" /><Box title="Unread now" value={data.now.unread} hint="all time" /><Box title="Follow-ups due" value={data.now.followUpsDue} hint="right now" /></div>
        <Card><h2 className="text-xl font-bold text-heading mb-2">By stage</h2><Bars name="Leads by stage" rows={data.byStage.map((r: any) => ({ key: r.key, label: r.name, count: r.count }))} /></Card>
        <Card><h2 className="text-xl font-bold text-heading mb-2">Where leads come from</h2><Bars name="Leads by source" rows={data.bySource.map((r: any) => ({ key: r.source, label: SOURCES[r.source] ?? label(r.source), count: r.count }))} /></Card>
        <Card><h2 className="text-xl font-bold text-heading mb-2">Per day</h2>
          <div className="flex h-24 items-end gap-px overflow-x-auto" role="img" aria-label={`New leads per day, ${data.byDay.length} days, highest ${maxDay}`}>{data.byDay.map((d: any) => <div key={d.day} title={`${d.day}: ${d.count}`} className="min-w-1 flex-1 rounded-t bg-plum" style={{ height: `${Math.max(d.count ? 6 : 2, (d.count / maxDay) * 100)}%`, opacity: d.count ? 1 : 0.2 }} />)}</div>
          <p className="text-sm mt-2">{data.range.from} to {data.range.to}. Days are Indian days.</p></Card>
        {children?.(data)}
      </>}
    </div>
  );
}
