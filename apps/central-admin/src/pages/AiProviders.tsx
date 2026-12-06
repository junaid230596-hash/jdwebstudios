import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDateTime } from '../api';
import { Alert, Badge, Card, Field, PageHeader, Spinner } from '../ui';
import { ask } from '../components/overlay';

const msg = (x: unknown, d: string) => (x instanceof ApiError ? x.message : d);

function Provider({ p, ready, onChange }: { p: any; ready: boolean; onChange: () => void }) {
  const [key, setKey] = useState(''); const [model, setModel] = useState(p.defaultModel ?? ''); const [limit, setLimit] = useState(p.monthlyLimit == null ? '' : String(p.monthlyLimit)); const [name, setName] = useState(p.displayName);
  const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, done: string) => { setBusy(true); setErr(''); setOk(''); try { await fn(); setOk(done); onChange(); } catch (x) { setErr(msg(x, 'Something went wrong.')); } setBusy(false); };
  const saveKey = (e: FormEvent) => { e.preventDefault(); run(async () => { await api(`/admin/ai-providers/${p.provider}/key`, { method: 'PUT', body: { apiKey: key } }); setKey(''); }, 'Key saved. It is encrypted and will not be shown again.'); };
  const saveSettings = (e: FormEvent) => { e.preventDefault(); run(() => api(`/admin/ai-providers/${p.provider}`, { method: 'PATCH', body: { defaultModel: model, monthlyLimit: limit, ...(p.provider === 'other' ? { displayName: name } : {}) } }), 'Settings saved.'); };
  const id = `ai-${p.provider}`;
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 mb-2"><h2 className="text-xl font-bold text-heading break-words">{p.displayName}</h2><Badge tone={p.enabled ? 'green' : 'grey'}>{p.enabled ? 'Enabled' : 'Off'}</Badge><Badge tone={p.hasKey ? 'green' : 'grey'}>{p.hasKey ? `Key saved (ends ${p.keyLast4})` : 'No key'}</Badge></div>
      {p.hasKey && p.keyUpdatedAt && <p className="text-sm">Key saved {fmtDateTime(p.keyUpdatedAt)}. Not tested; nothing calls this provider yet.</p>}
      <form onSubmit={saveKey} className="grid gap-2 my-3" aria-label={`API key for ${p.displayName}`}>
        <Field id={`${id}-key`} label={p.hasKey ? 'Replace the API key' : 'API key'}><input id={`${id}-key`} type="password" autoComplete="off" spellCheck={false} className="field" value={key} onChange={(e) => setKey(e.target.value)} disabled={!ready} /></Field>
        <div className="flex flex-wrap gap-2"><button className="btn btn-primary" disabled={busy || !ready || key.length < 16}>Save key</button>{p.hasKey && <button type="button" className="btn btn-ghost text-heading" disabled={busy} onClick={async () => { if (await ask('Remove this key? The provider will be switched off.')) run(() => api(`/admin/ai-providers/${p.provider}/key`, { method: 'DELETE' }), 'Key removed.'); }}>Remove key</button>}</div></form>
      <form onSubmit={saveSettings} className="grid gap-3" aria-label={`Settings for ${p.displayName}`}><div className="grid gap-3 sm:grid-cols-2">
        {p.provider === 'other' && <Field id={`${id}-name`} label="Provider name"><input id={`${id}-name`} className="field" minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></Field>}
        <Field id={`${id}-model`} label="Default model"><input id={`${id}-model`} className="field" maxLength={100} value={model} onChange={(e) => setModel(e.target.value)} placeholder="as named by the provider" /></Field>
        <Field id={`${id}-limit`} label="Monthly limit in rupees (recorded, not enforced yet)"><input id={`${id}-limit`} inputMode="decimal" className="field" value={limit} onChange={(e) => setLimit(e.target.value)} /></Field></div>
        <div className="flex flex-wrap gap-2"><button className="btn btn-primary" disabled={busy}>Save settings</button>
          <button type="button" className="btn btn-ghost text-heading" disabled={busy || (!p.hasKey && !p.enabled)} onClick={() => run(() => api(`/admin/ai-providers/${p.provider}`, { method: 'PATCH', body: { enabled: !p.enabled } }), p.enabled ? 'Switched off.' : 'Switched on.')}>{p.enabled ? 'Switch off' : 'Switch on'}</button></div></form>
      {err && <div className="mt-2"><Alert>{err}</Alert></div>}{ok && <p role="status" className="mt-2 font-semibold text-ok-fg">{ok}</p>}
    </Card>
  );
}

export default function AiProviders() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const load = () => api('/admin/ai-providers').then(setD).catch((e) => setErr(msg(e, 'Could not load.'))); useEffect(() => { load(); }, []);
  if (err) return <Alert>{err}</Alert>; if (!d) return <Spinner />;
  return (
    <div className="grid gap-4">
      <PageHeader title="AI providers" subtitle="Settings for the AI services your assistants will use. Founder only." />
      <Card><ul className="list-disc pl-5 grid gap-1">{d.notes.map((n: string) => <li key={n}>{n}</li>)}</ul></Card>
      {!d.encryptionReady && <Alert>Keys cannot be saved until LM_ENCRYPTION_KEY is set on the server.</Alert>}
      {d.providers.map((p: any) => <Provider key={p.provider} p={p} ready={d.encryptionReady} onChange={load} />)}
    </div>
  );
}
