import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, Spinner } from '../ui';

type S = { key: string; label: string; group: string; value: string };
const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED'];

export default function Settings() {
  const { can } = useAuth(); const canEdit = can('settings.manage');
  const [items, setItems] = useState<S[] | null>(null); const [form, setForm] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<any>(null); const [err, setErr] = useState(''); const [ok, setOk] = useState(''); const [fields, setFields] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  const load = () => api('/admin/settings').then((r) => { setItems(r.settings); setForm(Object.fromEntries(r.settings.map((s: S) => [s.key, s.value]))); }).catch((e) => setErr(e instanceof ApiError ? e.message : 'Could not load settings.'));
  useEffect(() => { load(); if (canEdit) api('/admin/settings/status').then(setStatus).catch(() => undefined); }, [canEdit]);
  const save = async (e: FormEvent) => {
    e.preventDefault(); if (!items) return; setBusy(true); setErr(''); setOk(''); setFields({});
    const changed = Object.fromEntries(items.filter((s) => form[s.key] !== s.value).map((s) => [s.key, form[s.key]]));
    if (!Object.keys(changed).length) { setBusy(false); setOk('Nothing has changed.'); return; }
    try { await api('/admin/settings', { method: 'PATCH', body: changed }); setOk('Settings saved.'); await load(); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not save. Please try again.'); }
    setBusy(false);
  };
  if (!items) return err ? <Alert>{err}</Alert> : <Spinner />;
  const groups = [...new Set(items.map((s) => s.group))];
  const input = (s: S) => {
    const id = `set-${s.key.replace(/\./g, '-')}`; const common = { id, className: 'field', value: form[s.key] ?? '', disabled: !canEdit, 'aria-describedby': fields[s.key] ? `${id}-err` : undefined, 'aria-invalid': fields[s.key] ? true : undefined } as const;
    const set = (v: string) => setForm({ ...form, [s.key]: v });
    const el = s.key === 'finance.default_currency' ? <select {...common} onChange={(e) => set(e.target.value)}>{CURRENCIES.map((c) => <option key={c}>{c}</option>)}</select>
      : s.key.endsWith('address') || s.key.endsWith('invoice_note') ? <textarea {...common} rows={3} onChange={(e) => set(e.target.value)} />
      : <input {...common} type={s.key.endsWith('email') ? 'email' : s.key.endsWith('website') ? 'url' : s.key.endsWith('days') ? 'number' : 'text'} inputMode={s.key.endsWith('days') ? 'numeric' : undefined} onChange={(e) => set(e.target.value)} />;
    return <Field key={s.key} id={id} label={s.label} error={fields[s.key]}>{el}</Field>;
  };
  return (
    <div className="grid gap-4">
      <div><h1 className="text-3xl font-bold text-plum">System settings</h1><p>Company details and finance defaults. {canEdit ? 'Only you (the founder) can change these.' : 'You can view these; only the founder can change them.'}</p></div>
      <Card><p className="text-sm">Passwords, API keys and other secrets are never stored here. They stay in the server's private configuration.</p></Card>
      <form onSubmit={save} className="grid gap-4" aria-label="System settings">
        {groups.map((g) => <Card key={g}><h2 className="text-xl font-bold text-plum mb-3">{g}</h2><div className="grid gap-3 sm:grid-cols-2">{items.filter((s) => s.group === g).map(input)}</div></Card>)}
        {err && <Alert>{err}</Alert>}{ok && <p role="status" className="font-semibold text-[#14532d]">{ok}</p>}
        {canEdit && <div><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</button></div>}
      </form>
      {canEdit && status && (
        <Card>
          <h2 className="text-xl font-bold text-plum mb-3">What is connected</h2>
          <ul className="grid gap-2" aria-label="Connection status">
            <li className="flex flex-wrap items-center gap-2"><Badge tone="plum">{status.environment}</Badge><span>Server environment · sessions last {status.sessionHours} hours</span></li>
            <li className="flex flex-wrap items-center gap-2"><Badge tone={status.emailProvider.connected ? 'green' : 'grey'}>{status.emailProvider.connected ? 'Connected' : 'Not connected'}</Badge><span>Email · {status.emailProvider.note}</span></li>
            <li className="flex flex-wrap items-center gap-2"><Badge tone={status.leadManagerEncryptionKey.configured ? 'green' : 'red'}>{status.leadManagerEncryptionKey.configured ? 'Set' : 'Not set'}</Badge><span>Lead Manager encryption key (needed in production for webhooks)</span></li>
            <li className="flex flex-wrap items-center gap-2"><Badge tone={status.aiProviders.connected ? 'green' : 'grey'}>{status.aiProviders.connected ? 'Connected' : 'Not connected'}</Badge><span>AI providers · {status.aiProviders.note}</span></li>
          </ul>
        </Card>)}
    </div>
  );
}
