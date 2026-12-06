import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, fmtDate, label, money, monthStartIST, todayIST } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, PageHeader, Spinner, useTeam } from '../ui';
import { ask } from '../components/overlay';

const CHANNELS = ['organic_social', 'paid_social', 'search_ads', 'seo', 'email', 'referral', 'events', 'content', 'other'];
const STATUSES = ['planned', 'active', 'paused', 'completed', 'cancelled'];
const C_CHANNELS = ['instagram', 'linkedin', 'facebook', 'x', 'youtube', 'blog', 'email', 'website', 'other'];
const C_STATUS = ['idea', 'drafting', 'ready', 'published', 'cancelled'];
const msg = (x: unknown, d: string) => (x instanceof ApiError ? x.message : d);
const Sel = ({ id, v, set, opts, none }: { id: string; v: string; set: (s: string) => void; opts: string[]; none?: string }) =>
  <select id={id} className="field" value={v} onChange={(e) => set(e.target.value)}>{none != null && <option value="">{none}</option>}{opts.map((o) => <option key={o} value={o}>{label(o)}</option>)}</select>;
const Note = ({ children }: { children: ReactNode }) => <p className="text-sm text-muted">{children}</p>;

function Campaigns({ canManage }: { canManage: boolean }) {
  const [list, setList] = useState<any>(null); const [err, setErr] = useState(''); const [open, setOpen] = useState<number | null>(null); const [units, setUnits] = useState<any[]>([]);
  const blank = { name: '', channel: 'organic_social', status: 'planned', businessUnitId: '', startDate: '', endDate: '', budget: '', trackingSource: '', notes: '' }; const [f, setF] = useState(blank); const [busy, setBusy] = useState(false);
  const load = () => api('/admin/marketing/campaigns').then(setList).catch((e) => setErr(msg(e, 'Could not load campaigns.')));
  useEffect(() => { load(); api('/admin/business-units').then((r) => setUnits(r.businessUnits)).catch(() => undefined); }, []);
  const create = async (e: FormEvent) => { e.preventDefault(); setBusy(true); setErr(''); try { await api('/admin/marketing/campaigns', { method: 'POST', body: f }); setF(blank); await load(); } catch (x) { setErr(msg(x, 'Could not save.')); } setBusy(false); };
  if (!list) return err ? <Alert>{err}</Alert> : <Spinner />;
  return (
    <div className="grid gap-4">
      {canManage && <Card><h2 className="text-xl font-bold text-heading mb-3">New campaign</h2>
        <form onSubmit={create} className="grid gap-3" aria-label="New campaign"><div className="grid gap-3 sm:grid-cols-2">
          <Field id="cname" label="Name"><input id="cname" className="field" required minLength={2} maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          <Field id="cchan" label="Channel"><Sel id="cchan" v={f.channel} set={(v) => setF({ ...f, channel: v })} opts={CHANNELS} /></Field>
          <Field id="cunit" label="Business unit"><select id="cunit" className="field" value={f.businessUnitId} onChange={(e) => setF({ ...f, businessUnitId: e.target.value })}><option value="">Not set</option>{units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
          <Field id="cstat" label="Status"><Sel id="cstat" v={f.status} set={(v) => setF({ ...f, status: v })} opts={STATUSES} /></Field>
          <Field id="cstart" label="Starts"><input id="cstart" type="date" className="field" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} /></Field>
          <Field id="cend" label="Ends"><input id="cend" type="date" className="field" min={f.startDate} value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
          <Field id="cbud" label="Budget in rupees (optional)"><input id="cbud" inputMode="decimal" className="field" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} /></Field>
          <Field id="csrc" label="Tracking source (optional)"><input id="csrc" className="field" maxLength={60} value={f.trackingSource} onChange={(e) => setF({ ...f, trackingSource: e.target.value })} placeholder="for example diwali-offer" /></Field>
        </div>
          <Note>To count leads, put the same name in the <code>source</code> of the campaign's enquiry form link. Without a tracking source, no lead numbers are shown.</Note>
          {err && <Alert>{err}</Alert>}<div><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Add campaign'}</button></div></form></Card>}
      {!canManage && err && <Alert>{err}</Alert>}
      <Card>{list.campaigns.length === 0 ? <p>No campaigns yet.</p> : (
        <ul className="divide-y divide-line" aria-label="Campaigns">{list.campaigns.map((c: any) => (
          <li key={c.id}><button className="w-full text-left py-3 min-h-11" onClick={() => setOpen(open === c.id ? null : c.id)} aria-expanded={open === c.id}>
            <span className="flex flex-wrap items-center gap-2"><span className="font-semibold break-words">{c.name}</span><Badge tone={c.status === 'active' ? 'green' : 'grey'}>{label(c.status)}</Badge></span>
            <span className="text-sm block break-words">{label(c.channel)}{c.businessUnitName ? ` · ${c.businessUnitName}` : ''}{c.startDate ? ` · ${fmtDate(c.startDate)}` : ''}{c.endDate ? ` to ${fmtDate(c.endDate)}` : ''}</span>
            <span className="text-sm block">{c.leads == null ? 'Leads: not tracked' : `Leads: ${c.leads} · Won: ${c.won}`}{c.spend != null ? ` · Spend: ${money(c.spend)}${c.budget != null ? ` of ${money(c.budget)}` : ''}${c.costPerLead != null ? ` · Cost per lead: ${money(c.costPerLead)}` : ''}` : ''}</span></button>
            {open === c.id && <CampaignDetail id={c.id} canManage={canManage} onChange={load} />}</li>))}</ul>)}
        <Note>{list.note}</Note></Card>
    </div>
  );
}

function CampaignDetail({ id, canManage, onChange }: { id: number; canManage: boolean; onChange: () => void }) {
  const [d, setD] = useState<any>(null); const [un, setUn] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [pick, setPick] = useState('');
  const load = () => api(`/admin/marketing/campaigns/${id}`).then(setD).catch((e) => setErr(msg(e, 'Could not load.')));
  useEffect(() => { load(); if (canManage) api('/admin/marketing/unlinked-expenses').then((r) => setUn(r.expenses)).catch(() => setUn(null)); }, [id]);
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); await load(); onChange(); if (canManage) api('/admin/marketing/unlinked-expenses').then((r) => setUn(r.expenses)).catch(() => undefined); } catch (x) { setErr(msg(x, 'Something went wrong.')); } };
  if (!d) return err ? <Alert>{err}</Alert> : <Spinner />;
  const c = d.campaign;
  return (
    <div className="pb-3 grid gap-2">
      {c.trackingSource && <Note>Tracking source: <code>{c.trackingSource}</code></Note>}{c.notes && <p className="break-words">{c.notes}</p>}
      {canManage && <div className="flex flex-wrap gap-2">{STATUSES.filter((s) => s !== c.status).map((s) => <button key={s} className="btn btn-ghost text-heading" onClick={() => run(() => api(`/admin/marketing/campaigns/${id}`, { method: 'PATCH', body: { status: s } }))}>Mark {s}</button>)}</div>}
      {d.expenses && <><h3 className="font-bold">Linked expenses</h3>{d.expenses.length === 0 ? <p>None linked.</p> : <ul className="divide-y divide-line">{d.expenses.map((e: any) => <li key={e.id} className="py-2 flex flex-wrap justify-between gap-2"><span className="break-words">{fmtDate(e.date)} · {money(e.amount)}{e.vendor ? ` · ${e.vendor}` : ''}</span>{canManage && <button className="btn btn-ghost text-heading" onClick={() => run(() => api(`/admin/marketing/expenses/${e.id}/campaign`, { method: 'PUT', body: { campaignId: null } }))}>Unlink</button>}</li>)}</ul>}</>}
      {canManage && un && un.length > 0 && <div className="flex flex-wrap gap-2 items-end"><Field id={`link-${id}`} label="Link a marketing expense"><select id={`link-${id}`} className="field" value={pick} onChange={(e) => setPick(e.target.value)}><option value="">Choose…</option>{un.map((e) => <option key={e.id} value={e.id}>{fmtDate(e.date)} · {money(e.amount)}{e.vendor ? ` · ${e.vendor}` : ''}</option>)}</select></Field><button className="btn btn-primary" disabled={!pick} onClick={() => run(async () => { await api(`/admin/marketing/expenses/${pick}/campaign`, { method: 'PUT', body: { campaignId: id } }); setPick(''); })}>Link</button></div>}
      {err && <Alert>{err}</Alert>}
    </div>
  );
}

function Acquisition() {
  const [from, setFrom] = useState(monthStartIST()); const [to, setTo] = useState(todayIST()); const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  const go = () => { setErr(''); api(`/admin/marketing/acquisition?from=${from}&to=${to}`).then(setD).catch((e) => setErr(msg(e, 'Could not load.'))); };
  useEffect(go, []);
  return (
    <Card><h2 className="text-xl font-bold text-heading mb-3">Where enquiries came from</h2>
      <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); go(); }} aria-label="Date range">
        <Field id="afrom" label="From"><input id="afrom" type="date" className="field" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field id="ato" label="To"><input id="ato" type="date" className="field" value={to} min={from} max={todayIST()} onChange={(e) => setTo(e.target.value)} /></Field>
        <div className="flex items-end"><button className="btn btn-primary">Show</button></div></form>
      {err && <div className="mt-3"><Alert>{err}</Alert></div>}{!d && !err ? <Spinner /> : d && (<>
        <p className="font-semibold my-3" role="status">{d.total} {d.total === 1 ? 'enquiry' : 'enquiries'} between {fmtDate(d.from)} and {fmtDate(d.to)}</p>
        {d.sources.length === 0 ? <p>No enquiries in this period.</p> : <ul className="divide-y divide-line" aria-label="Sources">{d.sources.map((s: any) => <li key={`${s.source}`} className="py-2 flex flex-wrap justify-between gap-2"><span className="break-words">{s.source}{s.campaign ? ` · ${s.campaign}` : ''}</span><span>{s.leads} {s.leads === 1 ? 'lead' : 'leads'} · {s.won} won</span></li>)}</ul>}
        <Note>{d.note}</Note></>)}</Card>
  );
}

function Content({ canManage }: { canManage: boolean }) {
  const team = useTeam(); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [camps, setCamps] = useState<any[]>([]);
  const blank = { title: '', channel: 'instagram', plannedDate: todayIST(), status: 'idea', campaignId: '', ownerId: '', url: '', notes: '' }; const [f, setF] = useState(blank);
  const load = () => api('/admin/marketing/content').then(setD).catch((e) => setErr(msg(e, 'Could not load.')));
  useEffect(() => { load(); api('/admin/marketing/campaigns').then((r) => setCamps(r.campaigns)).catch(() => undefined); }, []);
  const add = async (e: FormEvent) => { e.preventDefault(); setErr(''); try { await api('/admin/marketing/content', { method: 'POST', body: f }); setF(blank); await load(); } catch (x) { setErr(msg(x, 'Could not save.')); } };
  const setStatus = async (id: number, status: string) => { setErr(''); try { await api(`/admin/marketing/content/${id}`, { method: 'PATCH', body: { status } }); await load(); } catch (x) { setErr(msg(x, 'Could not save.')); } };
  if (!d) return err ? <Alert>{err}</Alert> : <Spinner />;
  return (
    <div className="grid gap-4">
      {canManage && <Card><h2 className="text-xl font-bold text-heading mb-3">Plan a post</h2><form onSubmit={add} className="grid gap-3" aria-label="Plan a post"><div className="grid gap-3 sm:grid-cols-2">
        <Field id="ktitle" label="Title"><input id="ktitle" className="field" required minLength={2} maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field id="kchan" label="Where"><Sel id="kchan" v={f.channel} set={(v) => setF({ ...f, channel: v })} opts={C_CHANNELS} /></Field>
        <Field id="kdate" label="Planned date"><input id="kdate" type="date" required className="field" value={f.plannedDate} onChange={(e) => setF({ ...f, plannedDate: e.target.value })} /></Field>
        <Field id="kstat" label="Status"><Sel id="kstat" v={f.status} set={(v) => setF({ ...f, status: v })} opts={C_STATUS} /></Field>
        <Field id="kcamp" label="Campaign"><select id="kcamp" className="field" value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })}><option value="">None</option>{camps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field id="kown" label="Owner"><select id="kown" className="field" value={f.ownerId} onChange={(e) => setF({ ...f, ownerId: e.target.value })}><option value="">Nobody yet</option>{team.map((t) => <option key={t.id} value={t.id}>{t.fullName}</option>)}</select></Field></div>
        {err && <Alert>{err}</Alert>}<div><button className="btn btn-primary">Add to calendar</button></div></form></Card>}
      <Card>{d.items.length === 0 ? <p>Nothing planned yet.</p> : <ul className="divide-y divide-line" aria-label="Content calendar">{d.items.map((m: any) => (
        <li key={m.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold break-words">{m.title}</span><span>{fmtDate(m.plannedDate)}</span></div>
          <p className="text-sm break-words">{label(m.channel)}{m.campaignName ? ` · ${m.campaignName}` : ''}{m.ownerName ? ` · ${m.ownerName}` : ''}</p>
          <div className="flex flex-wrap items-center gap-2 mt-1"><Badge tone={m.status === 'published' ? 'green' : 'grey'}>{label(m.status)}</Badge>
            {canManage && <select aria-label={`Status of ${m.title}`} className="field !w-auto" value={m.status} onChange={(e) => setStatus(m.id, e.target.value)}>{C_STATUS.map((s) => <option key={s} value={s}>{label(s)}</option>)}</select>}</div></li>))}</ul>}
        {!canManage && err && <Alert>{err}</Alert>}<Note>{d.note}</Note></Card>
    </div>
  );
}

function Seo({ canManage }: { canManage: boolean }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const blank = { keyword: '', pageUrl: '', position: '', recordedOn: todayIST(), note: '' }; const [f, setF] = useState(blank);
  const load = () => api('/admin/marketing/seo').then(setD).catch((e) => setErr(msg(e, 'Could not load.'))); useEffect(() => { load(); }, []);
  const add = async (e: FormEvent) => { e.preventDefault(); setErr(''); try { await api('/admin/marketing/seo', { method: 'POST', body: f }); setF({ ...blank, recordedOn: f.recordedOn }); await load(); } catch (x) { setErr(msg(x, 'Could not save.')); } };
  const del = async (id: number) => { if (!await ask('Delete this reading?')) return; try { await api(`/admin/marketing/seo/${id}`, { method: 'DELETE' }); await load(); } catch (x) { setErr(msg(x, 'Could not delete.')); } };
  if (!d) return err ? <Alert>{err}</Alert> : <Spinner />;
  return (
    <div className="grid gap-4">
      {canManage && <Card><h2 className="text-xl font-bold text-heading mb-3">Record a search position</h2><form onSubmit={add} className="grid gap-3" aria-label="Record a search position"><div className="grid gap-3 sm:grid-cols-2">
        <Field id="skw" label="Keyword"><input id="skw" className="field" required minLength={2} maxLength={120} value={f.keyword} onChange={(e) => setF({ ...f, keyword: e.target.value })} /></Field>
        <Field id="spos" label="Position (1 = top)"><input id="spos" className="field" required inputMode="decimal" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
        <Field id="sdate" label="Date checked"><input id="sdate" type="date" required className="field" max={todayIST()} value={f.recordedOn} onChange={(e) => setF({ ...f, recordedOn: e.target.value })} /></Field>
        <Field id="surl" label="Page (optional)"><input id="surl" type="url" className="field" placeholder="https://" value={f.pageUrl} onChange={(e) => setF({ ...f, pageUrl: e.target.value })} /></Field></div>
        {err && <Alert>{err}</Alert>}<div><button className="btn btn-primary">Save reading</button></div></form></Card>}
      <Card>{d.entries.length === 0 ? <p>No readings yet.</p> : <ul className="divide-y divide-line" aria-label="Search positions">{d.entries.map((e: any) => (
        <li key={e.id} className="py-3 flex flex-wrap justify-between gap-2"><span className="break-words"><span className="font-semibold">{e.keyword}</span><br /><span className="text-sm">{fmtDate(e.recordedOn)}{e.pageUrl ? ` · ${e.pageUrl}` : ''}</span></span>
          <span className="flex items-center gap-2">Position {e.position}{e.previous != null && <Badge tone={e.position < e.previous ? 'green' : e.position > e.previous ? 'red' : 'grey'}>{e.position < e.previous ? 'up' : e.position > e.previous ? 'down' : 'same'} from {e.previous}</Badge>}{canManage && <button className="btn btn-ghost text-heading" onClick={() => del(e.id)}>Delete</button>}</span></li>))}</ul>}
        {!canManage && err && <Alert>{err}</Alert>}<Note>{d.note}</Note></Card>
    </div>
  );
}

export default function Marketing() {
  const { can } = useAuth(); const canManage = can('marketing.manage'); const [tab, setTab] = useState('campaigns');
  const tabs: [string, string][] = [['campaigns', 'Campaigns'], ['sources', 'Lead sources'], ['content', 'Content calendar'], ['seo', 'Search positions']];
  return (
    <div className="grid gap-4">
      <PageHeader title="Marketing" subtitle="Plan campaigns and content and see where enquiries come from. Everything here is entered by hand; nothing is connected to an ad platform, social network or search engine, so no results are invented." />
      <div role="tablist" aria-label="Marketing sections" className="flex flex-wrap gap-1">{tabs.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} className={`btn min-h-11 ${tab === k ? 'btn-primary' : 'btn-ghost text-heading'}`} onClick={() => setTab(k)}>{t}</button>)}</div>
      <div role="tabpanel">{tab === 'campaigns' ? <Campaigns canManage={canManage} /> : tab === 'sources' ? <Acquisition /> : tab === 'content' ? <Content canManage={canManage} /> : <Seo canManage={canManage} />}</div>
    </div>
  );
}
