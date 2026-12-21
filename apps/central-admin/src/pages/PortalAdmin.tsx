import { KnowledgeBase, SupportAnalytics, Testimonials } from '../components/SupportExtras';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError, fmtDateTime, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, Spinner, useTeam } from '../ui';
import { ask } from '../components/overlay';

/** Portal access and shared documents for one client. Shown on the client page. */
export function ClientPortalSection({ clientId }: { clientId: number }) {
  const { can } = useAuth(); const w = can('clients.write');
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [link, setLink] = useState<{ text: string; what: string } | null>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/admin/clients/${clientId}/portal`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), [clientId]);
  useEffect(() => { load(); }, [load]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Action failed.'); } };
  async function invite(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); setErr(''); setBusy(true);
    try { const r = await api(`/admin/clients/${clientId}/portal/invites`, { method: 'POST', body: { email: f.get('email') } }); setLink({ text: r.link, what: `Invitation for ${f.get('email')}` }); form.reset(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not create invitation.'); }
    setBusy(false);
  }
  async function addDoc(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); setErr(''); setBusy(true);
    try { await api(`/admin/clients/${clientId}/documents`, { method: 'POST', body: { title: f.get('dtitle'), url: f.get('durl'), description: f.get('ddesc') } }); form.reset(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not share the link.'); }
    setBusy(false);
  }
  if (!d) return err ? <Alert>{err}</Alert> : <Spinner />;
  return (
    <>
      <Card><h2 className="text-xl font-bold text-heading mb-1">Client portal access</h2>
        <p className="text-sm mb-3">Clients sign in to the portal to see their own projects, invoices and support requests. No email is sent from here: copy the link and send it to them yourself.</p>
        {err && <Alert>{err}</Alert>}
        {link && <div role="status" className="rounded-lg bg-warn-bg p-3 my-3"><p className="font-semibold">{link.what}. Copy it now, it will not be shown again.</p><p className="break-all font-mono text-sm mt-1" data-testid="portal-link">{link.text}</p></div>}
        {d.users.length === 0 ? <p>No one has portal access yet.</p> : <ul className="divide-y divide-line">{d.users.map((u: any) => (
          <li key={u.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold break-all">{u.fullName} · {u.email}</span><Badge tone={u.isActive ? 'green' : 'grey'}>{u.isActive ? 'Active' : 'Blocked'}</Badge></div>
            <p className="text-sm">{u.lastLogin ? `Last signed in ${fmtDateTime(u.lastLogin)}` : 'Has not signed in yet'}</p>
            {w && <div className="flex flex-col sm:flex-row gap-2 mt-2">
              <button className="btn btn-ghost text-heading" onClick={() => act(async () => { const r = await api(`/admin/portal/users/${u.id}/reset-link`, { method: 'POST', body: {} }); setLink({ text: r.link, what: `Password reset link for ${u.email}` }); })}>Create reset link</button>
              <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask(u.isActive ? 'Block this person from the portal?' : 'Allow this person back in?')) act(() => api(`/admin/portal/users/${u.id}/active`, { method: 'PATCH', body: { isActive: !u.isActive } })); }}>{u.isActive ? 'Block access' : 'Restore access'}</button></div>}</li>))}</ul>}
        {d.invites.length > 0 && <div className="mt-3"><p className="font-semibold">Waiting to be accepted</p><ul>{d.invites.map((i: any) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-1"><span className="break-all">{i.email}</span>{w && <button className="btn btn-ghost text-heading" onClick={() => act(() => api(`/admin/portal/invites/${i.id}`, { method: 'DELETE' }))}>Cancel invitation</button>}</li>)}</ul></div>}
        {w && <form onSubmit={invite} className="grid gap-3 mt-4 border-t border-line pt-4" aria-label="Invite to portal"><Field id="pemail" label="Invite a contact (their email)"><input id="pemail" name="email" type="email" required className="field" /></Field><button className="btn btn-primary" disabled={busy}>Create invitation link</button></form>}
      </Card>
      <Card><h2 className="text-xl font-bold text-heading mb-1">Shared documents</h2><p className="text-sm mb-3">Links to files kept elsewhere (for example a shared folder). Clients see these in their portal.</p>
        {d.documents.length === 0 ? <p>Nothing shared yet.</p> : <ul className="divide-y divide-line">{d.documents.map((x: any) => (
          <li key={x.id} className="py-2 flex flex-wrap items-center justify-between gap-2"><span className="min-w-0"><a className="font-semibold underline inline-flex min-h-11 items-center break-all" href={x.url} target="_blank" rel="noopener noreferrer">{x.title}</a>{x.projectName && <span className="block text-sm">Project: {x.projectName}</span>}</span>
            {w && <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask('Stop sharing this link?')) act(() => api(`/admin/documents/${x.id}`, { method: 'DELETE' })); }}>Remove</button>}</li>))}</ul>}
        {w && <form onSubmit={addDoc} className="grid gap-3 mt-4 border-t border-line pt-4" aria-label="Share a document"><Field id="dtitle" label="Title"><input id="dtitle" name="dtitle" className="field" required minLength={2} /></Field>
          <Field id="durl" label="Link (https://)"><input id="durl" name="durl" type="url" className="field" required /></Field><Field id="ddesc" label="Note (optional)"><input id="ddesc" name="ddesc" className="field" maxLength={500} /></Field><button className="btn btn-primary" disabled={busy}>Share link</button></form>}
      </Card>
    </>
  );
}

const STATUSES = ['open', 'in_progress', 'waiting_on_client', 'resolved', 'closed'];
const stone = (s: string) => (s === 'resolved' || s === 'closed' ? 'green' : s === 'waiting_on_client' ? 'grey' : 'plum') as 'green' | 'grey' | 'plum';

export function Support() {
  const [status, setStatus] = useState('active'); const [mine, setMine] = useState(false); const [data, setData] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { const p = new URLSearchParams(); if (status) p.set('status', status); if (mine) p.set('assigned', 'me'); api(`/admin/support/tickets?${p}`).then(setData).catch((e) => setErr(e.message)); }, [status, mine]);
  return (
    <div className="grid gap-4"><h1>Support</h1>
      <SupportAnalytics />
      <Card className="grid gap-3 sm:grid-cols-2"><Field id="ss" label="Show"><select id="ss" className="field" value={status} onChange={(e) => setStatus(e.target.value)}><option value="active">Needs attention</option><option value="">Everything</option>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        <label className="flex items-center gap-3 min-h-11 sm:self-end"><input type="checkbox" className="size-5" checked={mine} onChange={(e) => setMine(e.target.checked)} />Assigned to me</label></Card>
      {err && <Alert>{err}</Alert>}
      {!data ? <Spinner /> : <Card>{data.tickets.length === 0 ? <p>No tickets here.</p> : <ul className="divide-y divide-line">{data.tickets.map((t: any) => (
        <li key={t.id}><Link to={`/support/${t.id}`} className="list-row"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">#{t.id} {t.subject}</span><span className="flex gap-2">{t.priority === 'high' && <Badge tone="red">Urgent</Badge>}<Badge tone={stone(t.status)}>{label(t.status)}</Badge></span></div>
          <p className="text-sm">{t.clientName}{t.assignedName ? ` · ${t.assignedName}` : ' · Unassigned'} · {fmtDateTime(t.updatedAt)}</p></Link></li>))}</ul>}</Card>}
      <KnowledgeBase />
      <Testimonials />
    </div>
  );
}

export function SupportDetail() {
  const { id } = useParams(); const { can } = useAuth(); const w = can('support.write'); const team = useTeam();
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/admin/support/tickets/${id}`).then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), [id]);
  useEffect(() => { load(); }, [load]);
  const patch = async (body: object) => { try { await api(`/admin/support/tickets/${id}`, { method: 'PATCH', body }); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); } };
  async function reply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); setErr(''); setBusy(true);
    try { await api(`/admin/support/tickets/${id}/messages`, { method: 'POST', body: { body: f.get('body'), internal: f.get('internal') === 'on' } }); form.reset(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not send.'); }
    setBusy(false);
  }
  if (err && !d) return <div className="grid gap-3"><Alert>{err}</Alert><Link to="/support" className="underline">Back to support</Link></div>; if (!d) return <Spinner />;
  const t = d.ticket;
  return (
    <div className="grid gap-4"><Link to="/support" className="inline-flex min-h-11 items-center underline">All tickets</Link>{err && <Alert>{err}</Alert>}
      <Card><div className="flex flex-wrap justify-between gap-2"><h1 className="text-2xl font-bold text-heading break-words min-w-0">#{t.id} {t.subject}</h1><Badge tone={stone(t.status)}>{label(t.status)}</Badge></div>
        <p className="text-sm mt-1">{t.clientName}{t.projectName ? ` · ${t.projectName}` : ''} · opened {fmtDateTime(t.createdAt)}</p>
        {w && <div className="grid gap-3 sm:grid-cols-3 mt-4">
          <Field id="tst" label="Status"><select id="tst" className="field" value={t.status} onChange={(e) => patch({ status: e.target.value })}>{STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
          <Field id="tpr" label="Priority"><select id="tpr" className="field" value={t.priority} onChange={(e) => patch({ priority: e.target.value })}>{['low', 'normal', 'high'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
          <Field id="tas" label="Assigned to"><select id="tas" className="field" value={t.assignedTo ?? ''} onChange={(e) => patch({ assignedTo: e.target.value || null })}><option value="">Unassigned</option>{team.map((u) => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></Field></div>}
        {w && <form className="grid gap-2 mt-3" onSubmit={(e) => { e.preventDefault(); patch({ resolutionNotes: new FormData(e.currentTarget).get('rn') }); }} aria-label="Resolution notes"><Field id="rn" label="Resolution notes (internal)"><textarea id="rn" name="rn" rows={2} className="field" defaultValue={t.resolutionNotes ?? ''} /></Field><button className="btn btn-ghost text-heading">Save notes</button></form>}
      </Card>
      <ul className="grid gap-3" aria-label="Conversation">{d.messages.map((m: any) => (
        <li key={m.id} className={`rounded-xl p-4 ${m.internal ? 'bg-warn-bg' : m.from === 'staff' ? 'bg-tint' : 'bg-surface border border-line'}`}><p className="text-sm text-muted">{m.author ?? 'Unknown'} · {m.from === 'client' ? 'Client' : 'Team'}{m.internal ? ' · Internal note, not visible to the client' : ''} · {fmtDateTime(m.createdAt)}</p><p className="whitespace-pre-wrap break-words mt-1">{m.body}</p></li>))}</ul>
      {w && t.status !== 'closed' && <Card><form onSubmit={reply} className="grid gap-3" aria-label="Reply"><Field id="body" label="Reply"><textarea id="body" name="body" rows={4} className="field" required maxLength={4000} /></Field>
        <label className="flex items-center gap-3 min-h-11"><input type="checkbox" name="internal" className="size-5" />Internal note (the client will not see it)</label><button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send'}</button></form></Card>}
    </div>
  );
}
