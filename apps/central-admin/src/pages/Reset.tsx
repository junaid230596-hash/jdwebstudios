import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Alert, AuthShell, Field } from '../ui';

export default function ResetPassword() {
  const [params] = useSearchParams(); const token = params.get('token') ?? ''; const nav = useNavigate(); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true); const d = new FormData(e.currentTarget);
    if (d.get('password') !== d.get('again')) { setErr('The two passwords do not match.'); setBusy(false); return; }
    try { await api('/auth/reset', { method: 'POST', body: { token, newPassword: d.get('password') } }); nav('/login', { replace: true }); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not reset the password.'); }
    setBusy(false);
  }
  return (
    <AuthShell title="Choose a new password" subtitle="JD Central, JD Web Studios team">
      <form onSubmit={submit} className="grid gap-4" aria-label="Reset password">
        {err && <Alert>{err}</Alert>}
        <Field id="password" label="New password (12+ characters, letters and numbers)"><input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} className="field" /></Field>
        <Field id="again" label="Repeat the password"><input id="again" name="again" type="password" autoComplete="new-password" required className="field" /></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </AuthShell>
  );
}
