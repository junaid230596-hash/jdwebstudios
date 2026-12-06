import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDateTime, label } from '../api';
import { Alert, Badge, Card, Field, PageHeader, Spinner } from '../ui';
import { ask } from '../components/overlay';

const msg = (x: unknown, d: string) => (x instanceof ApiError ? x.message : d);
const STAGES = ['applied', 'screening', 'interview', 'offer', 'rejected', 'withdrawn'];
const OSTATUS = ['draft', 'open', 'on_hold', 'filled', 'closed'];

function Onboarding({ profileId }: { profileId: number }) {
  const [items, setItems] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const load = () => api(`/admin/recruitment/onboarding/${profileId}`).then((r) => setItems(r.items)).catch((e) => setErr(msg(e, 'Could not load.'))); useEffect(() => { load(); }, [profileId]);
  const toggle = async (i: any) => { setErr(''); try { await api(`/admin/recruitment/onboarding/items/${i.id}`, { method: 'PATCH', body: { isDone: !i.isDone } }); await load(); } catch (x) { setErr(msg(x, 'Could not save.')); } };
  if (!items) return err ? <Alert>{err}</Alert> : <Spinner />;
  return <div><h4 className="font-bold mt-3">Onboarding checklist</h4><ul aria-label="Onboarding checklist">{items.map((i) => <li key={i.id}><label className="flex items-start gap-3 min-h-11 py-2"><input type="checkbox" className="mt-1 h-6 w-6" checked={i.isDone} onChange={() => toggle(i)} /><span className="break-words">{i.title}</span></label></li>)}</ul>{err && <Alert>{err}</Alert>}</div>;
}

function Candidate({ id, onChange }: { id: number; onChange: () => void }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const load = () => api(`/admin/recruitment/candidates/${id}`).then(setD).catch((e) => setErr(msg(e, 'Could not load.'))); useEffect(() => { setD(null); load(); }, [id]);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await fn(); await load(); onChange(); } catch (x) { setErr(msg(x, 'Something went wrong.')); } setBusy(false); };
  if (!d) return err ? <Alert>{err}</Alert> : <Spinner />;
  const c = d.candidate; const hired = c.stage === 'hired';
  return (
    <div className="grid gap-2 pb-3">
      <p className="break-words"><a className="underline inline-flex items-center min-h-11" href={`mailto:${c.email}`}>{c.email}</a>{c.phone ? <> · <a className="underline inline-flex items-center min-h-11" href={`tel:${c.phone}`}>{c.phone}</a></> : ''}{c.source ? ` · via ${c.source}` : ''}</p>
      {c.notes && <p className="break-words">{c.notes}</p>}
      {!hired && <div className="flex flex-wrap items-end gap-2"><Field id={`st-${id}`} label="Stage"><select id={`st-${id}`} className="field" value={c.stage} disabled={busy} onChange={(e) => run(() => api(`/admin/recruitment/candidates/${id}/stage`, { method: 'POST', body: { stage: e.target.value } }))}>{STAGES.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
        {c.stage === 'offer' && <button className="btn btn-primary" disabled={busy} onClick={async () => { if (await ask(`Hire ${c.fullName}? This creates a planned workforce profile. It does not give them a login or any access.`)) run(() => api(`/admin/recruitment/candidates/${id}/hire`, { method: 'POST', body: {} })); }}>Hire</button>}
        <button className="btn btn-ghost text-heading" disabled={busy} onClick={async () => { if (await ask('Permanently erase this candidate\'s details? This cannot be undone.')) run(async () => { await api(`/admin/recruitment/candidates/${id}`, { method: 'DELETE' }); }); }}>Erase details</button></div>}
      {hired && <p><Badge tone="green">Hired</Badge> A planned workforce profile was created. Give them a login and access separately, through Team and permissions.</p>}
      {hired && c.workforceProfileId && <Onboarding profileId={c.workforceProfileId} />}
      {err && <Alert>{err}</Alert>}
      <h4 className="font-bold mt-2">History</h4><ul className="text-sm">{d.history.map((h: any, n: number) => <li key={n} className="break-words">{h.from ? `${label(h.from)} → ` : ''}{label(h.to)} · {fmtDateTime(h.at)}{h.by ? ` · ${h.by}` : ''}</li>)}</ul>
    </div>
  );
}

export default function Recruitment() {
  const [openings, setOpenings] = useState<any[] | null>(null); const [opts, setOpts] = useState<any>({ departments: [], positions: [] }); const [err, setErr] = useState(''); const [sel, setSel] = useState<number | null>(null);
  const [cands, setCands] = useState<any[]>([]); const [openC, setOpenC] = useState<number | null>(null);
  const blank = { title: '', departmentId: '', positionId: '', status: 'open', headcount: '1', description: '' }; const [f, setF] = useState(blank);
  const cb = { fullName: '', email: '', phone: '', source: '', notes: '', consentRecorded: false }; const [cf, setCf] = useState(cb); const [cerr, setCerr] = useState('');
  const loadO = () => api('/admin/recruitment/openings').then((r) => setOpenings(r.openings)).catch((e) => setErr(msg(e, 'Could not load.')));
  const loadC = (id: number) => api(`/admin/recruitment/candidates?openingId=${id}`).then((r) => setCands(r.candidates)).catch((e) => setCerr(msg(e, 'Could not load candidates.')));
  useEffect(() => { loadO(); api('/admin/recruitment/options').then(setOpts).catch(() => undefined); }, []);
  useEffect(() => { if (sel != null) { setCands([]); setOpenC(null); loadC(sel); } }, [sel]);
  const createO = async (e: FormEvent) => { e.preventDefault(); setErr(''); try { await api('/admin/recruitment/openings', { method: 'POST', body: f }); setF(blank); await loadO(); } catch (x) { setErr(msg(x, 'Could not save.')); } };
  const createC = async (e: FormEvent) => { e.preventDefault(); setCerr(''); try { await api('/admin/recruitment/candidates', { method: 'POST', body: { ...cf, openingId: sel } }); setCf(cb); await loadC(sel!); await loadO(); } catch (x) { setCerr(msg(x, 'Could not save.')); } };
  const setStatus = async (id: number, status: string) => { setErr(''); try { await api(`/admin/recruitment/openings/${id}`, { method: 'PATCH', body: { status } }); await loadO(); } catch (x) { setErr(msg(x, 'Could not save.')); } };
  if (!openings) return err ? <Alert>{err}</Alert> : <Spinner />;
  const cur = openings.find((o) => o.id === sel);
  return (
    <div className="grid gap-4">
      <PageHeader title="Recruitment" subtitle="Openings, candidates and onboarding. Visible to the founder only. Hiring creates a planned workforce profile; it never creates a login or gives access." />
      <Card><h2 className="text-xl font-bold text-heading mb-3">New opening</h2>
        <form onSubmit={createO} className="grid gap-3" aria-label="New opening"><div className="grid gap-3 sm:grid-cols-2">
          <Field id="otitle" label="Job title"><input id="otitle" className="field" required minLength={2} maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field id="ohead" label="People to hire"><input id="ohead" type="number" min={1} max={50} inputMode="numeric" className="field" value={f.headcount} onChange={(e) => setF({ ...f, headcount: e.target.value })} /></Field>
          <Field id="odept" label="Department"><select id="odept" className="field" value={f.departmentId} onChange={(e) => setF({ ...f, departmentId: e.target.value })}><option value="">Not set</option>{opts.departments.map((d: any) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
          <Field id="opos" label="Position"><select id="opos" className="field" value={f.positionId} onChange={(e) => setF({ ...f, positionId: e.target.value })}><option value="">Not set</option>{opts.positions.map((p: any) => <option key={p.id} value={p.id}>{p.title}</option>)}</select></Field></div>
          <Field id="odesc" label="Description (optional)"><textarea id="odesc" className="field" rows={2} maxLength={2000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
          {err && <Alert>{err}</Alert>}<div><button className="btn btn-primary">Add opening</button></div></form></Card>
      <Card>{openings.length === 0 ? <p>No openings yet. Nothing here implies anyone is being hired.</p> : <ul className="divide-y divide-line" aria-label="Openings">{openings.map((o) => (
        <li key={o.id}><button className="w-full text-left py-3 min-h-11" onClick={() => setSel(sel === o.id ? null : o.id)} aria-expanded={sel === o.id}>
          <span className="flex flex-wrap items-center gap-2"><span className="font-semibold break-words">{o.title}</span><Badge tone={o.status === 'open' ? 'green' : 'grey'}>{label(o.status)}</Badge></span>
          <span className="text-sm block break-words">{o.departmentName ?? 'No department'}{o.positionTitle ? ` · ${o.positionTitle}` : ''} · {o.activeCandidates} in progress · {o.hired} of {o.headcount} hired</span></button></li>))}</ul>}</Card>
      {cur && (<Card><div className="flex flex-wrap items-end justify-between gap-2"><h2 className="text-xl font-bold text-heading break-words">{cur.title}: candidates</h2>
        <Field id="ostat" label="Opening status"><select id="ostat" className="field" value={cur.status} onChange={(e) => setStatus(cur.id, e.target.value)}>{OSTATUS.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field></div>
        {!['filled', 'closed'].includes(cur.status) && <form onSubmit={createC} className="grid gap-3 my-3" aria-label="Add a candidate"><div className="grid gap-3 sm:grid-cols-2">
          <Field id="cfn" label="Full name"><input id="cfn" className="field" required minLength={2} value={cf.fullName} onChange={(e) => setCf({ ...cf, fullName: e.target.value })} /></Field>
          <Field id="cfe" label="Email"><input id="cfe" type="email" className="field" required value={cf.email} onChange={(e) => setCf({ ...cf, email: e.target.value })} /></Field>
          <Field id="cfp" label="Phone (optional)"><input id="cfp" type="tel" className="field" value={cf.phone} onChange={(e) => setCf({ ...cf, phone: e.target.value })} /></Field>
          <Field id="cfs" label="Where they came from (optional)"><input id="cfs" className="field" maxLength={60} value={cf.source} onChange={(e) => setCf({ ...cf, source: e.target.value })} /></Field></div>
          <label className="flex items-start gap-3 min-h-11"><input type="checkbox" className="mt-1 h-6 w-6" checked={cf.consentRecorded} onChange={(e) => setCf({ ...cf, consentRecorded: e.target.checked })} /><span>This person agreed that we keep their details for this opening.</span></label>
          {cerr && <Alert>{cerr}</Alert>}<div><button className="btn btn-primary">Add candidate</button></div></form>}
        {cands.length === 0 ? <p>No candidates yet.</p> : <ul className="divide-y divide-line" aria-label="Candidates">{cands.map((c) => (
          <li key={c.id}><button className="w-full text-left py-3 min-h-11" onClick={() => setOpenC(openC === c.id ? null : c.id)} aria-expanded={openC === c.id}><span className="font-semibold break-words">{c.fullName}</span> <Badge tone={c.stage === 'hired' ? 'green' : c.stage === 'rejected' ? 'red' : 'grey'}>{label(c.stage)}</Badge></button>
            {openC === c.id && <Candidate id={c.id} onChange={() => { loadC(sel!); loadO(); }} />}</li>))}</ul>}</Card>)}
    </div>
  );
}
