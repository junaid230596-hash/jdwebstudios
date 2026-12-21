import { useEffect, useState } from 'react';
import { api } from '../api';

/** Shown above the website editors: opens the preview site, which shows drafts, and rebuilds it. Nothing here changes the live site. */
export function PreviewBar() {
  const [p, setP] = useState<{ configured: boolean; url: string } | null>(null); const [msg, setMsg] = useState('');
  useEffect(() => { api('/admin/site/preview').then(setP).catch(() => setP(null)); }, []);
  if (!p?.configured) return null;
  return (<div className="flex flex-wrap items-center gap-2 rounded-xl border border-line p-3"><span className="text-sm">Preview site shows your drafts.</span>
    <button type="button" className="btn btn-ghost min-h-11" onClick={async () => { setMsg(''); try { await api('/admin/site/preview/rebuild', { method: 'POST' }); setMsg('Preview is rebuilding (about 1 to 2 minutes).'); } catch (e) { setMsg((e as Error).message); } }}>Update preview</button>
    {p.url && <a className="btn btn-ghost inline-flex min-h-11 items-center" href={p.url} target="_blank" rel="noopener noreferrer">Open preview site</a>}{msg && <span role="status" className="text-sm">{msg}</span>}</div>);
}
