import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, downloadFile, fmtDateTime, todayIST } from '../api';
import { Alert, Card } from '../ui';

const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
const STATUS: Record<string, string> = { waiting: 'Waiting for approval', ready: 'Ready to download', downloaded: 'Downloaded', expired: 'Expired', rejected: 'Not approved' };

/** `base` is the exports endpoint, e.g. /portal/lm/exports. Files hold personal data, so each needs approval and can be downloaded once. */
export function ExportCard({ base, who }: { base: string; who: string }) {
  const [items, setItems] = useState<any[] | null>(null); const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [from, setFrom] = useState(addDays(todayIST(), -29)); const [to, setTo] = useState(todayIST());
  const load = useCallback(() => api(base).then((d) => setItems(d.exports)).catch((e) => setErr(e.message)), [base]);
  useEffect(() => { load(); }, [load]);
  async function request(e: FormEvent) {
    e.preventDefault(); setErr(''); setMsg(''); setBusy(true);
    try { const r = await api(base, { method: 'POST', body: { from, to } }); setMsg(r.status === 'ready' ? `Ready: ${r.rows} lead(s). Download it below.` : `Requested ${r.rows} lead(s). ${who} will review it; the download appears below once approved.`); await load(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not request the export.'); }
    setBusy(false);
  }
  async function download(id: number) { setErr(''); setMsg(''); try { await downloadFile(`${base}/${id}/download`, 'leads.csv'); setMsg('Download started. This file can not be downloaded again.'); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not download.'); } await load(); }
  return (
    <Card className="grid gap-3"><h2 className="text-xl font-bold text-plum">Download leads (CSV)</h2>
      <p className="text-sm">The file has names, emails, phone numbers and messages, so each download needs approval. It can be downloaded once, within 48 hours of approval.</p>
      {err && <Alert>{err}</Alert>}{msg && <p role="status" className="rounded-lg bg-[#dff3e4] p-3 font-semibold">{msg}</p>}
      <form onSubmit={request} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end" aria-label="Request export">
        <div><label htmlFor="efrom" className="font-semibold block">Received from</label><input id="efrom" type="date" className="field" value={from} max={to} onChange={(e) => setFrom(e.target.value)} required /></div>
        <div><label htmlFor="eto" className="font-semibold block">to</label><input id="eto" type="date" className="field" value={to} min={from} max={todayIST()} onChange={(e) => setTo(e.target.value)} required /></div>
        <button className="btn btn-primary" disabled={busy}>Request export</button></form>
      {items && items.length > 0 && <ul className="divide-y divide-plum-100" aria-label="Your exports">{items.map((x) => (
        <li key={x.id} className="py-3 flex flex-wrap items-center justify-between gap-2"><span><span className="font-semibold">{x.from} to {x.to}</span><span className="block text-sm">{STATUS[x.status]}{x.note && x.status === 'rejected' ? `: ${x.note}` : ''} · asked {fmtDateTime(x.createdAt)}</span></span>
          {x.status === 'ready' && <button className="btn btn-primary" onClick={() => download(x.id)}>Download</button>}</li>))}</ul>}
    </Card>
  );
}
