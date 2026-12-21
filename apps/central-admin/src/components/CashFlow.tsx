import { useEffect, useState } from 'react';
import { api, money } from '../api';
import { Alert, Card } from '../ui';

export function CashFlow() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [n, setN] = useState(12);
  useEffect(() => { setD(null); api(`/admin/reports/cash-flow?months=${n}`).then(setD).catch((e) => setErr(e.message)); }, [n]);
  if (err) return <Alert>{err}</Alert>; if (!d) return null;
  let run = 0; const rows = d.months.map((m: any) => ({ ...m, run: (run += m.net) }));
  const csv = () => {
    const text = ['Month,Money in,Money out,Net,Running net', ...rows.map((m: any) => [m.month, m.in, m.out, m.net, m.run].join(','))].join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = `cash-flow-${n}-months.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  return (<Card className="grid gap-3"><div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-xl font-bold text-heading">Cash flow</h2>
    <div className="flex gap-2"><select aria-label="Months shown" className="field" value={n} onChange={(e) => setN(Number(e.target.value))}>{[6, 12, 24].map((x) => <option key={x} value={x}>Last {x} months</option>)}</select>
      <button className="btn btn-ghost min-h-11" onClick={csv}>Download CSV</button></div></div>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr><th className="p-2">Month</th><th className="p-2">In</th><th className="p-2">Out</th><th className="p-2">Net</th><th className="p-2">Running</th></tr></thead>
      <tbody>{rows.map((m: any) => <tr key={m.month} className="border-t border-line"><td className="p-2">{m.month}</td><td className="p-2">{money(m.in)}</td><td className="p-2">{money(m.out)}</td>
        <td className={`p-2 ${m.net < 0 ? 'text-red-700' : ''}`}>{money(m.net)}</td><td className="p-2">{money(m.run)}</td></tr>)}</tbody></table></div>
    <h3 className="font-bold text-heading">Still to come in</h3>
    {d.receivables.length === 0 ? <p>No unpaid invoices.</p> : <ul className="divide-y divide-line">{d.receivables.map((x: any) => <li key={x.bucket} className="flex justify-between gap-2 py-2"><span>{x.bucket === 'overdue' ? 'Overdue' : `Due ${x.bucket}`} ({x.invoices})</span><strong>{money(x.amount)}</strong></li>)}</ul>}
    {d.unpaidExpenses > 0 && <p>Unpaid expenses still to pay out: <strong>{money(d.unpaidExpenses)}</strong></p>}
    <p className="text-sm">Rupees only. In = recorded payments, Out = expenses marked paid.</p></Card>);
}
