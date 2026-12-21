import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate } from '../api';
import { Alert, Badge, Card, Field, PageHeader } from '../ui';

const SCOPES = [['events.read', 'Read the event feed'], ['summary.read', 'Read the company summary'], ['proposals.write', 'Propose actions for approval']];
export default function AiAccess() {
  const [profiles, setProfiles] = useState<any[]>([]); const [keys, setKeys] = useState<any[]>([]); const [log, setLog] = useState<any[]>([]); const [err, setErr] = useState(''); const [fresh, setFresh] = useState('');
  const load = useCallback(async () => {
    try { setProfiles((await api('/admin/ai/profiles')).profiles); setKeys((await api('/admin/ai/keys')).keys); setLog((await api('/admin/ai/activity')).activity); } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setFresh(''); const f = new FormData(e.currentTarget);
    try { setFresh((await api('/admin/ai/keys', { method: 'POST', body: { profileId: String(f.get('profile')), scopes: f.getAll('scope').map(String) } })).key); await load(); } catch (x) { setErr((x as Error).message); }
  }
  const revoke = async (id: number) => { setErr(''); try { await api(`/admin/ai/keys/${id}/revoke`, { method: 'POST' }); await load(); } catch (x) { setErr((x as Error).message); } };
  return (<div className="grid gap-4"><PageHeader title="AI access" subtitle="Keys for the JD AI Automation system. A key can read and propose. It can never change data, spend, publish or contact anyone." />
    {err && <Alert>{err}</Alert>}
    <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">New key</h2>
      {profiles.length === 0 ? <p>Add an active AI worker on the JD Group page first.</p> : <form className="grid gap-3" onSubmit={create}>
        <Field id="aip" label="AI worker"><select id="aip" name="profile" className="field">{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <fieldset className="grid gap-1"><legend className="font-semibold">Permissions</legend>{SCOPES.map(([v, t]) => <label key={v} className="flex min-h-11 items-center gap-2"><input type="checkbox" name="scope" value={v} defaultChecked={v === 'events.read'} />{t}</label>)}</fieldset>
        <button className="btn btn-primary">Create key</button></form>}
      {fresh && <div role="status"><p>Copy this key now. It is shown only once.</p><pre className="overflow-x-auto break-all whitespace-pre-wrap rounded-lg bg-subtle p-3">{fresh}</pre></div>}
    </Card>
    <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">Keys</h2>{keys.length === 0 ? <p>No keys yet.</p> : <ul className="divide-y divide-line">{keys.map((k) => <li key={k.id} className="grid gap-1 py-3 sm:flex sm:items-center sm:justify-between">
      <span className="break-words"><strong>{k.name}</strong> · jdai_{k.prefix}… · {k.scopes.join(', ')}<span className="block text-sm">{k.lastUsedAt ? `Last used ${fmtDate(k.lastUsedAt)}` : 'Never used'}</span></span>
      {k.revoked ? <Badge tone="red">Revoked</Badge> : <button className="btn btn-ghost min-h-11" onClick={() => revoke(k.id)}>Revoke</button>}</li>)}</ul>}</Card>
    <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">What the AI has asked for</h2><p>Proposals wait in <Link className="underline" to="/group">Approval requests on the JD Group page</Link>, marked (AI). Nothing happens until you approve.</p>
      {log.length > 0 && <ul className="divide-y divide-line text-sm" aria-label="Recent AI requests">{log.map((a, i) => <li key={i} className="flex flex-wrap justify-between gap-2 py-2"><span className="break-all">{a.name} · {a.method} {a.path}</span><span>{a.status} · {fmtDate(a.at)}</span></li>)}</ul>}</Card>
  </div>);
}
