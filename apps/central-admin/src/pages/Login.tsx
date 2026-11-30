import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { Alert, Field } from '../ui';

export default function Login() {
  const { me, refresh } = useAuth();
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  if (me) return <Navigate to="/" replace />;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true);
    const d = new FormData(e.currentTarget);
    try {
      const r = await api('/auth/login', { method: 'POST', body: { email: d.get('email'), password: d.get('password') } });
      if (r.user.userType !== 'internal') { await api('/auth/logout', { method: 'POST', body: {} }); setErr('This sign-in is for the JD Web Studios team. Clients sign in to the client portal.'); } else await refresh();
    }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not sign in.'); }
    setBusy(false);
  }
  return (
    <div className="min-h-screen bg-plum grid place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6 grid gap-4" aria-label="Sign in">
        <div><h1 className="text-2xl font-bold text-plum">JD Central</h1><p className="text-sm text-ink/75">JD Web Studios team sign-in</p></div>
        {err && <Alert>{err}</Alert>}
        <Field id="email" label="Email"><input id="email" name="email" type="email" autoComplete="username" required className="field" /></Field>
        <Field id="password" label="Password"><input id="password" name="password" type="password" autoComplete="current-password" required className="field" /></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  );
}
