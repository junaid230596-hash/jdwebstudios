import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Alert, Field } from '../ui';

export default function Security() {
  const { me, refresh } = useAuth(); const on = !!(me as any)?.twoFactorEnabled;
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]); const [err, setErr] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); const form = e.currentTarget; const body: Record<string, string> = {}; new FormData(form).forEach((v, k) => { body[k] = String(v); });
    try {
      if (on) { await api('/auth/2fa/disable', { method: 'POST', body }); setCodes([]); await refresh(); }
      else if (setup) { setCodes((await api('/auth/2fa/enable', { method: 'POST', body })).recoveryCodes); setSetup(null); await refresh(); }
      else setSetup(await api('/auth/2fa/setup', { method: 'POST', body }));
      form.reset();
    } catch (x) { setErr((x as Error).message); }
  }
  return (
    <div className="grid max-w-md gap-4">
      <h1 className="text-xl font-semibold">Two-factor sign-in: {on ? 'on' : 'off'}</h1>
      {err && <Alert>{err}</Alert>}
      {codes.length > 0 && <div><p>Save these recovery codes now. Each works once and they will not be shown again.</p><pre>{codes.join('\n')}</pre></div>}
      {setup && <p className="break-all">In your authenticator app, add this key: <strong>{setup.secret}</strong>. On this phone you can <a className="underline" href={setup.uri}>open the app directly</a>.</p>}
      <form onSubmit={submit} className="grid gap-3">
        {(on || !setup) && <Field id="password" label="Password"><input id="password" name="password" type="password" autoComplete="current-password" required className="field" /></Field>}
        {(on || setup) && <Field id="code" label={on ? 'Authenticator or recovery code' : '6-digit code'}><input id="code" name="code" autoComplete="one-time-code" required className="field" /></Field>}
        <button className="btn btn-primary">{on ? 'Turn off' : setup ? 'Turn on' : 'Set up'}</button>
      </form>
    </div>
  );
}
