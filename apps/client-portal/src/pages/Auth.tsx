import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { Alert, Field } from '../ui';

function Shell({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-plum grid place-items-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-surface p-6 grid gap-4">
        <div><p className="font-display text-sm font-bold text-heading">JD Web Studios</p><h1 className="text-2xl font-bold text-heading">{title}</h1>{sub && <p className="text-sm text-muted mt-1">{sub}</p>}</div>{children}
      </div>
    </div>
  );
}

export function Login() {
  const { me, refresh } = useAuth(); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  if (me) return <Navigate to="/" replace />;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true); const d = new FormData(e.currentTarget);
    try {
      const r = await api('/auth/login', { method: 'POST', body: { email: d.get('email'), password: d.get('password') } });
      if (r.user.userType !== 'client') { await api('/auth/logout', { method: 'POST', body: {} }); setErr('This sign-in is for clients. Team members use JD Central.'); } else await refresh();
    } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not sign in.'); }
    setBusy(false);
  }
  return (
    <Shell title="Client portal" sub="Sign in to see your projects, invoices and support requests.">
      <form onSubmit={submit} className="grid gap-4" aria-label="Sign in">
        {err && <Alert>{err}</Alert>}
        <Field id="email" label="Email"><input id="email" name="email" type="email" autoComplete="username" required className="field" /></Field>
        <Field id="password" label="Password"><input id="password" name="password" type="password" autoComplete="current-password" required className="field" /></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="text-sm">Forgot your password? Ask JD Web Studios for a reset link.</p>
      </form>
    </Shell>
  );
}

export function Invite() {
  const [params] = useSearchParams(); const token = params.get('token') ?? ''; const nav = useNavigate();
  const [info, setInfo] = useState<{ email: string; clientName: string } | null>(null); const [err, setErr] = useState(''); const [fields, setFields] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true);
  useEffect(() => { api('/portal/invite-info', { method: 'POST', body: { token } }).then(setInfo).catch((e) => setErr(e.message)).finally(() => setLoading(false)); }, [token]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setFields({}); setBusy(true); const d = new FormData(e.currentTarget);
    if (d.get('password') !== d.get('again')) { setErr('The two passwords do not match.'); setBusy(false); return; }
    try { await api('/portal/accept-invite', { method: 'POST', body: { token, fullName: d.get('fullName'), password: d.get('password') } }); nav('/login', { replace: true, state: { created: true } }); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not create your account.'); }
    setBusy(false);
  }
  if (loading) return <Shell title="Welcome"><p role="status">Checking your invitation…</p></Shell>;
  if (!info) return <Shell title="Invitation problem"><Alert>{err}</Alert><Link to="/login" className="underline inline-flex min-h-11 items-center">Go to sign in</Link></Shell>;
  return (
    <Shell title="Create your account" sub={`For ${info.clientName} (${info.email})`}>
      <form onSubmit={submit} className="grid gap-4" aria-label="Create account">
        {err && <Alert>{err}</Alert>}
        <Field id="fullName" label="Your name" error={fields.fullName}><input id="fullName" name="fullName" autoComplete="name" required className="field" /></Field>
        <Field id="password" label="Choose a password" error={fields.password}><input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} className="field" /></Field>
        <p className="text-sm -mt-2">At least 12 characters, with a letter and a number.</p>
        <Field id="again" label="Repeat the password"><input id="again" name="again" type="password" autoComplete="new-password" required className="field" /></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
    </Shell>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams(); const token = params.get('token') ?? ''; const nav = useNavigate(); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true); const d = new FormData(e.currentTarget);
    if (d.get('password') !== d.get('again')) { setErr('The two passwords do not match.'); setBusy(false); return; }
    try { await api('/auth/reset', { method: 'POST', body: { token, newPassword: d.get('password') } }); nav('/login', { replace: true }); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not reset your password.'); }
    setBusy(false);
  }
  return (
    <Shell title="Choose a new password">
      <form onSubmit={submit} className="grid gap-4" aria-label="Reset password">
        {err && <Alert>{err}</Alert>}
        <Field id="password" label="New password"><input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} className="field" /></Field>
        <Field id="again" label="Repeat the password"><input id="again" name="again" type="password" autoComplete="new-password" required className="field" /></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </Shell>
  );
}
