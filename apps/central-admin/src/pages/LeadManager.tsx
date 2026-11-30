import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, fmtDateTime, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, Spinner, clientLabel, useClients } from '../ui';
import { ReportView } from './ReportView';
import { ExportCard } from './ExportCard';

function useLoad<T = any>(path: string | null) {
  const [data, setData] = useState<T | null>(null); const [err, setErr] = useState('');
  const load = useCallback(() => (path ? api<T>(path).then((d) => { setData(d); setErr(''); }).catch((e) => setErr(e.message)) : Promise.resolve()), [path]);
  useEffect(() => { load(); }, [load]);
  return { data, err, load };
}
const tone = (s: string) => (s === 'active' ? 'green' : s === 'suspended' ? 'red' : 'grey') as 'green' | 'red' | 'grey';
const lines = (s: string) => s.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);

export function LeadManagerHome() {
  const { can } = useAuth(); const { data, err, load } = useLoad('/admin/lm/workspaces'); const clients = useClients();
  const [e2, setE2] = useState(''); const [busy, setBusy] = useState(false);
  async function create(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setE2(''); setBusy(true);
    const mode = String(d.get('accessMode')); const sub = String(d.get('subdomain') || '').trim();
    try {
      await api('/admin/lm/workspaces', { method: 'POST', body: { clientId: Number(d.get('clientId')), name: d.get('name'), slug: String(d.get('slug')).trim().toLowerCase(), accessMode: mode, ...(sub && { subdomain: sub.toLowerCase() }), allowedOrigins: lines(String(d.get('origins') || '')) } });
      form.reset(); await load();
    } catch (x) { setE2(x instanceof ApiError ? x.message : 'Could not create the workspace.'); }
    setBusy(false);
  }
  if (err) return <Alert>{err}</Alert>; if (!data) return <Spinner />;
  return (
    <div className="grid gap-5">
      <div><h1 className="text-3xl font-bold text-plum">JD Web Studios Lead Manager</h1><p>One private workspace per client. Leads from a client's website land in their workspace only.</p><Link to="/lead-manager/reports" className="btn btn-ghost text-plum mt-2 inline-flex">Reports</Link></div>
      <Card>{data.workspaces.length === 0 ? <p>No client workspaces yet.</p> : <ul className="divide-y divide-plum-100">{data.workspaces.map((w: any) => (
        <li key={w.id}><Link to={`/lead-manager/${w.id}`} className="block py-3 min-h-14"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{w.name}</span><Badge tone={tone(w.status)}>{label(w.status)}</Badge></div>
          <p className="text-sm">{w.client_name ?? 'Internal'} · {w.lead_count} leads{w.unread_count ? ` · ${w.unread_count} new` : ''} · {w.access_mode === 'subdomain' ? `${w.subdomain} (subdomain)` : 'same domain'}</p></Link></li>))}</ul>}</Card>
      {can('leadmanager.manage') && <Card><h2 className="text-xl font-bold text-plum mb-3">New client workspace</h2>
        <form onSubmit={create} className="grid gap-3" aria-label="New workspace">{e2 && <Alert>{e2}</Alert>}
          <Field id="clientId" label="Client"><select id="clientId" name="clientId" className="field" required defaultValue=""><option value="" disabled>Choose a client</option>{clients.map((c) => <option key={c.id} value={c.id}>{clientLabel(c)}</option>)}</select></Field>
          <div className="grid gap-3 sm:grid-cols-2"><Field id="name" label="Workspace name"><input id="name" name="name" className="field" required minLength={2} /></Field>
            <Field id="slug" label="Short name (letters, numbers, hyphens)"><input id="slug" name="slug" className="field" required pattern="[a-z0-9]([a-z0-9\-]*[a-z0-9])?" /></Field></div>
          <div className="grid gap-3 sm:grid-cols-2"><Field id="accessMode" label="Client access"><select id="accessMode" name="accessMode" className="field"><option value="same_domain">Same domain (client portal)</option><option value="subdomain">Dedicated subdomain</option></select></Field>
            <Field id="subdomain" label="Subdomain (only for subdomain access)"><input id="subdomain" name="subdomain" className="field" pattern="[a-z0-9]([a-z0-9\-]*[a-z0-9])?" /></Field></div>
          <Field id="origins" label="Allowed websites (one per line, https://…)"><textarea id="origins" name="origins" rows={2} className="field" placeholder="https://clientwebsite.com" /></Field>
          <button className="btn btn-primary justify-self-start" disabled={busy}>Create workspace</button></form></Card>}
    </div>
  );
}

export function WorkspaceDetail() {
  const { id } = useParams(); const { can } = useAuth(); const manage = can('leadmanager.manage');
  const ws = useLoad('/admin/lm/workspaces'); const leads = useLoad(`/admin/lm/workspaces/${id}/leads`);
  const creds = useLoad(manage ? `/admin/lm/workspaces/${id}/credentials` : null); const logs = useLoad(manage ? `/admin/lm/workspaces/${id}/integration-logs` : null); const snip = useLoad(manage ? `/admin/lm/workspaces/${id}/snippet` : null);
  const settings = useLoad(manage ? `/admin/lm/workspaces/${id}/settings` : null); const hooks = useLoad(manage ? `/admin/lm/workspaces/${id}/webhooks` : null);
  const [newSecret, setNewSecret] = useState(''); const [emails, setEmails] = useState<string | null>(null); const [testOut, setTestOut] = useState<Record<number, string>>({});
  const [newKey, setNewKey] = useState(''); const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [origins, setOrigins] = useState<string | null>(null);
  const w = ws.data?.workspaces.find((x: any) => String(x.id) === id);
  const run = async (fn: () => Promise<unknown>, ok: string) => { setErr(''); setMsg(''); try { await fn(); setMsg(ok); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Something went wrong.'); } };
  async function addKey(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setNewKey('');
    await run(async () => { const r = await api(`/admin/lm/workspaces/${id}/credentials`, { method: 'POST', body: { label: d.get('label'), scopes: [d.get('scope')] } }); setNewKey(r.key); form.reset(); await creds.load(); }, 'Key created. Copy it now.');
  }
  if (ws.err) return <Alert>{ws.err}</Alert>; if (!ws.data) return <Spinner />; if (!w) return <div className="grid gap-3"><Alert>Workspace not found.</Alert><Link to="/lead-manager" className="underline">All workspaces</Link></div>;
  return (
    <div className="grid gap-4">
      <Link to="/lead-manager" className="inline-flex min-h-11 items-center underline">All workspaces</Link>
      <Card><div className="flex flex-wrap justify-between gap-2"><h1 className="text-3xl font-bold text-plum">{w.name}</h1><Badge tone={tone(w.status)}>{label(w.status)}</Badge></div><p>{w.client_name} · {w.lead_count} leads</p></Card>
      {err && <Alert>{err}</Alert>}{msg && <p role="status" className="rounded-lg bg-[#dff3e4] p-3 font-semibold">{msg}</p>}
      {manage && <>
        <Card className="grid gap-3"><h2 className="text-xl font-bold text-plum">Settings</h2>
          <Field id="origins" label="Allowed websites (browser forms), one per line"><textarea id="origins" rows={3} className="field" value={origins ?? (settings.data?.allowedOrigins ?? []).join('\n')} onChange={(e) => setOrigins(e.target.value)} placeholder="https://clientwebsite.com" /></Field>
          <div className="flex flex-wrap gap-2"><button className="btn btn-primary" onClick={() => run(async () => { await api(`/admin/lm/workspaces/${id}`, { method: 'PATCH', body: { allowedOrigins: lines(origins ?? '') } }); await settings.load(); setOrigins(null); }, 'Allowed websites replaced.')} disabled={origins === null}>Save websites</button>
            <button className="btn btn-ghost text-plum" onClick={() => run(async () => { await api(`/admin/lm/workspaces/${id}`, { method: 'PATCH', body: { status: w.status === 'active' ? 'suspended' : 'active' } }); await ws.load(); await settings.load(); }, w.status === 'active' ? 'Workspace paused.' : 'Workspace resumed.')}>{w.status === 'active' ? 'Pause workspace' : 'Resume workspace'}</button></div>
          <p className="text-sm text-ink/75">Saving replaces the whole list.</p></Card>
        <Card><h2 className="text-xl font-bold text-plum mb-2">Connection keys</h2>
          {newKey && <div className="rounded-lg bg-amber/30 p-3 mb-3"><p className="font-semibold">Copy this key now. It will not be shown again.</p><p className="break-all font-mono text-sm mt-1" data-testid="new-key">{newKey}</p><button className="btn btn-ghost text-plum mt-2" onClick={() => navigator.clipboard?.writeText(newKey)}>Copy key</button></div>}
          {creds.data && (creds.data.credentials.length === 0 ? <p>No keys yet.</p> : <ul className="divide-y divide-plum-100">{creds.data.credentials.map((c: any) => (
            <li key={c.id} className="py-3 grid gap-2"><div className="flex flex-wrap justify-between gap-2"><span><span className="font-semibold">{c.label}</span><span className="block text-sm break-all">{c.key_prefix}… · {c.scopes.includes('leads:embed') ? 'browser form' : 'server'}</span></span><Badge tone={c.status === 'active' ? 'green' : 'grey'}>{label(c.status)}</Badge></div>
              {c.last_used_at && <p className="text-sm">Last used {fmtDateTime(c.last_used_at)}</p>}
              {c.status === 'active' && <div className="flex flex-wrap gap-2"><button className="btn btn-ghost text-plum" onClick={() => { if (confirm('Replace this key? The old key stops working immediately.')) run(async () => { const r = await api(`/admin/lm/workspaces/${id}/credentials/${c.id}/regenerate`, { method: 'POST', body: {} }); setNewKey(r.key); await creds.load(); }, 'New key created. Copy it now.'); }}>Regenerate</button>
                <button className="btn btn-ghost text-[#8a1c14]" onClick={() => { if (confirm('Revoke this key? It stops working immediately.')) run(async () => { await api(`/admin/lm/workspaces/${id}/credentials/${c.id}/revoke`, { method: 'POST', body: {} }); await creds.load(); }, 'Key revoked.'); }}>Revoke</button></div>}</li>))}</ul>)}
          <form onSubmit={addKey} className="grid gap-3 mt-4" aria-label="New key"><div className="grid gap-3 sm:grid-cols-2"><Field id="label" label="Key name"><input id="label" name="label" className="field" required minLength={2} placeholder="Main website" /></Field>
            <Field id="scope" label="Used from"><select id="scope" name="scope" className="field"><option value="leads:create">Server / API</option><option value="leads:embed">Browser form (needs allowed websites)</option></select></Field></div>
            <button className="btn btn-primary justify-self-start">Create key</button></form></Card>
        <Card className="grid gap-3"><h2 className="text-xl font-bold text-plum">Email notifications</h2>
          <p className="text-sm">New lead, follow-up due and 3-day no-activity emails go to these addresses (up to 5). Emails are queued but not sent until an email provider is connected to the server.</p>
          <Field id="notify" label="Email addresses, one per line"><textarea id="notify" rows={3} className="field" value={emails ?? (settings.data?.notifyEmails ?? []).join('\n')} onChange={(e) => setEmails(e.target.value)} /></Field>
          <button className="btn btn-primary justify-self-start" disabled={emails === null} onClick={() => run(async () => { await api(`/admin/lm/workspaces/${id}`, { method: 'PATCH', body: { notifyEmails: lines(emails ?? '') } }); await settings.load(); setEmails(null); }, 'Notification emails saved.')}>Save emails</button></Card>
        <Card><h2 className="text-xl font-bold text-plum mb-2">Webhooks</h2><p className="text-sm mb-2">Sends each new lead (and stage changes) to the client's own system. Signed, https only, retried automatically.</p>
          {newSecret && <div className="rounded-lg bg-amber/30 p-3 mb-3"><p className="font-semibold">Copy this signing secret now. It will not be shown again.</p><p className="break-all font-mono text-sm mt-1" data-testid="new-secret">{newSecret}</p></div>}
          {hooks.data && (hooks.data.webhooks.length === 0 ? <p>No webhooks yet.</p> : <ul className="divide-y divide-plum-100">{hooks.data.webhooks.map((h: any) => (
            <li key={h.id} className="py-3 grid gap-2"><div className="flex flex-wrap justify-between gap-2"><span className="break-all font-semibold">{h.url}</span><Badge tone={h.is_active ? 'green' : 'red'}>{h.is_active ? 'Active' : 'Off'}</Badge></div>
              <p className="text-sm">{h.events.join(', ')}{h.disabled_reason ? ` · ${h.disabled_reason}` : ''}{testOut[h.id] ? ` · Test: ${testOut[h.id]}` : ''}</p>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-ghost text-plum" onClick={() => run(async () => { const r = await api(`/admin/lm/workspaces/${id}/webhooks/${h.id}/test`, { method: 'POST', body: {} }); setTestOut({ ...testOut, [h.id]: r.outcome === 'delivered' ? 'delivered' : `${r.error ?? r.outcome}` }); await hooks.load(); }, 'Test sent.')}>Send test</button>
                <button className="btn btn-ghost text-plum" onClick={() => run(async () => { await api(`/admin/lm/workspaces/${id}/webhooks/${h.id}`, { method: 'PATCH', body: { isActive: !h.is_active } }); await hooks.load(); }, h.is_active ? 'Webhook turned off.' : 'Webhook turned on.')}>{h.is_active ? 'Turn off' : 'Turn on'}</button>
                <button className="btn btn-ghost text-[#8a1c14]" onClick={() => { if (confirm('Delete this webhook?')) run(async () => { await api(`/admin/lm/workspaces/${id}/webhooks/${h.id}`, { method: 'DELETE' }); await hooks.load(); }, 'Webhook deleted.'); }}>Delete</button></div></li>))}</ul>)}
          <form className="grid gap-3 mt-4" aria-label="New webhook" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setNewSecret('');
            run(async () => { const r = await api(`/admin/lm/workspaces/${id}/webhooks`, { method: 'POST', body: { url: d.get('url'), events: d.getAll('events') } }); setNewSecret(r.signingSecret); form.reset(); await hooks.load(); }, 'Webhook added. Copy the secret now.'); }}>
            <Field id="url" label="Client's https address"><input id="url" name="url" type="url" required className="field" placeholder="https://client.example.com/hooks/leads" /></Field>
            <fieldset className="grid gap-1"><legend className="font-semibold">Send these events</legend>{(hooks.data?.events ?? ['lead.created', 'lead.stage_changed']).map((ev: string) => <label key={ev} className="flex items-center gap-2 min-h-11"><input type="checkbox" className="size-6" name="events" value={ev} defaultChecked={ev === 'lead.created'} />{ev}</label>)}</fieldset>
            <button className="btn btn-primary justify-self-start">Add webhook</button></form></Card>
        {snip.data && <Card><h2 className="text-xl font-bold text-plum mb-2">Instructions for the client's developer</h2><p className="text-sm mb-2">{snip.data.note}</p>
          <p className="font-semibold">Server / API</p><pre className="overflow-x-auto rounded-lg bg-mist p-3 text-sm">{snip.data.curl}</pre>
          <p className="font-semibold mt-3">Website form</p><pre className="overflow-x-auto rounded-lg bg-mist p-3 text-sm">{snip.data.html}</pre></Card>}
        {logs.data && <Card><h2 className="text-xl font-bold text-plum mb-2">Integration activity</h2>{logs.data.logs.length === 0 ? <p>Nothing received yet.</p> : <ul className="divide-y divide-plum-100">{logs.data.logs.map((l: any) => <li key={l.id} className="py-2 flex flex-wrap justify-between gap-2"><span>{label(l.channel)} · {label(l.outcome)}{l.reason ? ` (${l.reason})` : ''}</span><span className="text-sm">{fmtDateTime(l.created_at)}</span></li>)}</ul>}</Card>}
      </>}
      {can('leadmanager.export') && <ExportCard base={`/admin/lm/workspaces/${id}/exports`} who="The founder" />}
      <Link to={`/lead-manager/reports?workspaceId=${id}`} className="btn btn-ghost text-plum justify-self-start">Reports for this workspace</Link>
      <Card><h2 className="text-xl font-bold text-plum mb-2">Leads in this workspace</h2>{!leads.data ? <Spinner /> : leads.data.leads.length === 0 ? <p>No leads yet.</p> : <ul className="divide-y divide-plum-100">{leads.data.leads.map((l: any) => (
        <li key={l.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className={l.is_read ? 'font-semibold' : 'font-bold'}>{l.name}</span><Badge tone="plum">{l.stage_name}</Badge></div><p className="text-sm break-words">{[l.company, l.email, l.phone].filter(Boolean).join(' · ')} · {fmtDateTime(l.created_at)}</p></li>))}</ul>}</Card>
    </div>
  );
}

export function LeadManagerReports() {
  const { data } = useLoad('/admin/lm/workspaces'); const [ws, setWs] = useState(new URLSearchParams(location.search).get('workspaceId') ?? '');
  return (
    <div className="grid gap-4">
      <Link to="/lead-manager" className="inline-flex min-h-11 items-center underline">All workspaces</Link>
      <h1 className="text-3xl font-bold text-plum">Lead Manager reports</h1>
      <Card><label htmlFor="rws" className="font-semibold block">Workspace</label><select id="rws" className="field" value={ws} onChange={(e) => setWs(e.target.value)}><option value="">All client workspaces</option>{(data?.workspaces ?? []).map((w: any) => <option key={w.id} value={w.id}>{w.name}</option>)}</select></Card>
      <ReportView path="/admin/lm/reports" workspaceId={ws}>{(r) => r.workspaces && (
        <Card><h2 className="text-xl font-bold text-plum mb-2">By client workspace</h2>{r.workspaces.length === 0 ? <p>No workspaces yet.</p> : <ul className="divide-y divide-plum-100">{r.workspaces.map((w: any) => (
          <li key={w.id} className="py-2 flex flex-wrap justify-between gap-2"><Link to={`/lead-manager/${w.id}`} className="underline min-h-11 inline-flex items-center">{w.name}</Link><span className="text-sm">{w.total} new · {w.won} won · {w.lost} lost</span></li>))}</ul>}</Card>)}</ReportView>
    </div>
  );
}
