import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api } from '../api';
import { useAuth } from '../auth';

export function Topbar() {
  const { can } = useAuth(); const { pathname } = useLocation();
  const [open, setOpen] = useState<'search' | 'alerts' | null>(null);
  const [q, setQ] = useState(''); const [results, setResults] = useState<any[]>([]);
  const [alerts, setAlerts] = useState<any[]>([]); const [failed, setFailed] = useState(false);
  useEffect(() => { setOpen(null); api('/admin/alerts').then((r) => setAlerts(r.alerts)).catch(() => setFailed(true)); }, [pathname]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen('search'); }
      if (e.key === 'Escape') setOpen(null);
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, []);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => { api(`/admin/search?q=${encodeURIComponent(q)}`).then((r) => live && setResults(r.results)).catch(() => live && setResults([])); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q]);
  const total = alerts.reduce((n, a) => n + a.count, 0);
  const row = 'flex min-h-11 items-center justify-between gap-3 rounded-lg px-2 hover:bg-tint';
  const quick = [['finance.write', 'New invoice', '/invoices/new'], ['leads.read', 'Open leads', '/leads'], ['clients.read', 'Open clients', '/clients'], ['projects.read', 'Open projects', '/projects']].filter(([p]) => can(p));
  return (<>
    <button type="button" className="icon-btn" aria-label="Search (Ctrl+K)" onClick={() => setOpen(open === 'search' ? null : 'search')}>🔍</button>
    <button type="button" className="icon-btn relative" aria-label={`Alerts: ${total}`} onClick={() => setOpen(open === 'alerts' ? null : 'alerts')}>🔔{total > 0 && <span className="absolute right-0 top-0 rounded-full bg-surface px-1 text-xs font-bold text-heading">{total > 99 ? '99+' : total}</span>}</button>
    {open && <div role="dialog" aria-label={open === 'search' ? 'Search' : 'Alerts'} className="absolute inset-x-2 top-full mt-1 max-h-[70vh] overflow-y-auto rounded-xl border border-line bg-surface p-3 shadow-xl sm:left-auto sm:w-96">
      {open === 'search' ? <>
        <input autoFocus className="field" placeholder="Search leads, clients, projects…" aria-label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        {q.trim().length < 2 ? quick.map(([, label, to]) => <Link key={to} to={to} className={row} onClick={() => setOpen(null)}>{label}</Link>)
          : results.length === 0 ? <p className="p-2">No matches.</p>
          : results.map((x, i) => <Link key={i} to={x.to} className={row} onClick={() => setOpen(null)}><span className="truncate">{x.label}</span><span className="text-sm text-muted">{x.type}</span></Link>)}
      </> : failed ? <p>Alerts could not be loaded. Refresh the page.</p>
        : alerts.length === 0 ? <p>Nothing needs attention.</p>
        : alerts.map((a) => <Link key={a.label} to={a.to} className={row} onClick={() => setOpen(null)}><span>{a.label}</span><strong>{a.count}</strong></Link>)}
    </div>}
  </>);
}
