import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../api';
import { Alert, Field } from '../ui';

export default function ResetPassword() {
  const [params] = useSearchParams(); const token = params.get('token') ?? ''; const nav = useNavigate(); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setBusy(true); const d = new FormData(e.currentTarget);
    if (d.get('password') !== d.get('again')) { setErr('The two passwords do not match.'); setBusy(false); return; }
    try { await api('/auth/reset', { method: 'POST', body: { token, newPassword: d.get('password') } }); nav('/login', { replace: true }); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not reset the password.'); }
    setBusy(false);
  }
  return (
    <div className="min-h-screen bg-plum grid place-items-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl bg-white p-6 grid gap-4" aria-label="Reset password">
        <div><h1 className="text-2xl font-bold text-plum">Choose a new password</h1><p className="text-sm text-ink/75">JD Central, JD Web Studios team</p></div>
        {err && <Alert>{err}</Alert>}
        <Field id="password" label="New password (12+ characters, letters and numbers)"><input id="password" name="password" type="password" autoComplete="new-password" required minLength={12} className="field" /></Field>
        <Field id="again" label="Repeat the password"><input id="again" name="again" type="password" autoComplete="new-password" required className="field" /></Field>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </div>
  );
}
