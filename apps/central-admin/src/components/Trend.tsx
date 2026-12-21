import { useEffect, useState } from 'react';
import { api, money } from '../api';
import { Card } from '../ui';

export function Trend() {
  const [months, setMonths] = useState<any[] | null>(null); const [failed, setFailed] = useState(false);
  useEffect(() => { api('/admin/trend').then((r) => setMonths(r.months)).catch(() => setFailed(true)); }, []);
  if (failed) return <Card><p>The six month trend could not be loaded.</p></Card>;
  if (!months?.length) return null;
  const max = Math.max(1, ...months.flatMap((m) => [m.collected, m.expenses]));
  return (
    <Card><h2 className="text-lg font-bold mb-3">Last 6 months, all units</h2>
      <ul className="grid gap-3">{months.map((m) => <li key={m.month} className="text-sm">
        <div className="flex flex-wrap justify-between gap-2"><strong>{m.month}</strong><span>In {money(m.collected)} · Out {money(m.expenses)}</span></div>
        <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-plum" style={{ width: `${(m.collected / max) * 100}%` }} />
        <div aria-hidden="true" className="mt-1 h-2 rounded-full bg-amber" style={{ width: `${(m.expenses / max) * 100}%` }} />
      </li>)}</ul></Card>
  );
}
