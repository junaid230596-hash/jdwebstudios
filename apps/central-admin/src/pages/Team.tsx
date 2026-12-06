import { Link } from 'react-router-dom';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDateTime, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, Spinner } from '../ui';
import { ask } from '../components/overlay';

const ROLES: [string, string][] = [['department_manager', 'Department manager'], ['sales', 'Sales'], ['project_member', 'Project team member'], ['finance', 'Finance'], ['support', 'Support']];

export default function Team() {
  const { me, can } = useAuth();
  const [d, setD] = useState<any>(null); const [logs, setLogs] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [adding, setAdding] = useState(false); const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ text: string; who: string } | null>(null); const [showLogs, setShowLogs] = useState(false);
  const load = useCallback(() => api('/admin/users').then((r) => { setD(r); setErr(''); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (showLogs && can('audit.read')) api('/admin/audit-logs?pageSize=100').then((r) => setLogs(r.logs)).catch((e) => setErr(e.message)); }, [showLogs]);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Action failed.'); } };
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const f = new FormData(form); setErr(''); setBusy(true);
    const roles = ROLES.map(([k]) => k).filter((k) => f.get(`role-${k}`) === 'on');
    try { await api('/admin/users', { method: 'POST', body: { email: f.get('email'), fullName: f.get('fullName'), password: f.get('password'), roles } }); form.reset(); setAdding(false); await load(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not add this person.'); }
    setBusy(false);
  }
  if (!d) return err ? <Alert>{err}</Alert> : <Spinner />;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><h1>Team</h1><button className="btn btn-primary" onClick={() => setAdding(!adding)}>{adding ? 'Close' : 'Add team member'}</button></div>
      {err && <Alert>{err}</Alert>}
      {link && <div role="status" className="rounded-lg bg-warn-bg p-3"><p className="font-semibold">Reset link for {link.who}. Copy it now and give it to them yourself; it works once and will not be shown again.</p><p className="break-all font-mono text-sm mt-1" data-testid="reset-link">{link.text}</p></div>}
      {adding && <Card><form className="grid gap-3" onSubmit={add} aria-label="Add team member">
        <Field id="fullName" label="Full name"><input id="fullName" name="fullName" className="field" required minLength={2} /></Field>
        <Field id="email" label="Email (they sign in with this)"><input id="email" name="email" type="email" className="field" required /></Field>
        <Field id="password" label="Starting password (12+ characters, letters and numbers)"><input id="password" name="password" type="text" autoComplete="off" className="field" required minLength={12} /></Field>
        <fieldset className="grid gap-1"><legend className="font-semibold">What can they do?</legend>
          {ROLES.map(([k, l]) => <label key={k} className="flex items-center gap-3 min-h-11"><input type="checkbox" name={`role-${k}`} className="size-5" />{l}</label>)}</fieldset>
        <p className="text-sm">Tell them the password in person or by phone, and ask them to change it after signing in. Only the founder account is created from the server command, and cannot be created here.</p>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Adding…' : 'Add team member'}</button></form></Card>}
      <Card>{d.users.length === 0 ? <p>No team members yet.</p> : <ul className="divide-y divide-line">{d.users.map((u: any) => (
        <li key={u.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold break-all">{u.fullName} · {u.email}</span><Badge tone={u.isActive ? 'green' : 'grey'}>{u.isActive ? 'Active' : 'Blocked'}</Badge></div>
          <p className="text-sm">{u.roles.length ? u.roles.map(label).join(', ') : 'No role'}</p>
          {u.email !== me!.user.email && <div className="flex flex-col sm:flex-row gap-2 mt-2">
            <button className="btn btn-ghost text-heading" disabled={!u.isActive} onClick={() => act(async () => { const r = await api(`/admin/users/${u.id}/reset-link`, { method: 'POST', body: {} }); setLink({ text: r.link, who: u.email }); })}>Create reset link</button>
            <button className="btn btn-ghost text-heading" onClick={async () => { if (await ask(u.isActive ? `Block ${u.fullName}? They are signed out straight away.` : `Let ${u.fullName} sign in again?`)) act(() => api(`/admin/users/${u.id}/active`, { method: 'PATCH', body: { isActive: !u.isActive } })); }}>{u.isActive ? 'Block' : 'Restore'}</button></div>}</li>))}</ul>}</Card>
      {can('audit.read') && <Card><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-xl font-bold text-heading">Activity log</h2><button className="btn btn-ghost text-heading" onClick={() => setShowLogs(!showLogs)}>{showLogs ? 'Hide' : 'Show latest 100'}</button></div>
        {showLogs && (!logs ? <Spinner /> : <ul className="divide-y divide-line mt-2">{logs.map((l) => (
          <li key={l.id} className="py-2"><p className="font-semibold break-words">{l.action.replace(/[._]/g, ' ')}</p><p className="text-sm break-words">{fmtDateTime(l.created_at)} · {l.user_email ?? 'not signed in'}{l.entity ? ` · ${l.entity} ${l.entity_id ?? ''}` : ''}{l.ip ? ` · ${l.ip}` : ''}</p></li>))}</ul>)}
        <p className="text-sm mt-2 text-muted">Sign-ins, money changes, exports, access changes and more are recorded here. Passwords and keys are never written to it. <Link to="/activity" className="underline inline-flex items-center min-h-11">Open the full log with filters</Link>.</p></Card>}
    </div>
  );
}
