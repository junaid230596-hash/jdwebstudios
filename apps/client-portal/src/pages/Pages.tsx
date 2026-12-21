import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, fmtDate, fmtDateTime, label, money } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, Spinner, Stat } from '../ui';

function useLoad<T = any>(path: string) {
  const [data, setData] = useState<T | null>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api<T>(path).then((d) => { setData(d); setErr(''); }).catch((e) => setErr(e.message)), [path]);
  useEffect(() => { load(); }, [load]);
  return { data, err, load };
}
const Back = ({ to, text }: { to: string; text: string }) => <Link to={to} className="no-print inline-flex min-h-11 items-center underline">{text}</Link>;
const ptone = (s: string) => (s === 'completed' ? 'green' : s === 'active' ? 'plum' : 'grey') as 'green' | 'plum' | 'grey';

export function Home() {
  const { me } = useAuth(); const { data: d, err } = useLoad('/portal/dashboard');
  if (err) return <Alert>{err}</Alert>; if (!d) return <Spinner />;
  return (
    <div className="grid gap-5">
      <div><h1 className="text-3xl font-bold text-heading">Hello, {me!.user.fullName.split(' ')[0]}</h1><p>{me!.client.company || me!.client.name}</p></div>
      <div className="grid grid-cols-2 gap-3">
        <Link to="/projects"><Stat label="Projects in progress" value={d.projects.active} note={`${d.projects.completed} completed`} /></Link>
        <Link to="/invoices"><Stat label="Balance due" value={money(d.invoices.balanceDue)} note={d.invoices.overdue ? `${d.invoices.overdue} overdue` : `${d.invoices.unpaid} unpaid`} /></Link>
        <Link to="/support"><Stat label="Open requests" value={d.openTickets} /></Link>
      </div>
      <Card><h2 className="text-xl font-bold text-heading">Need something?</h2><p className="mt-1">Send us a request and we will reply here.</p><Link to="/support/new" className="btn btn-primary mt-3">New support request</Link></Card>
    </div>
  );
}

export function Projects() {
  const { data, err } = useLoad('/portal/projects'); if (err) return <Alert>{err}</Alert>; if (!data) return <Spinner />;
  return (
    <div className="grid gap-4"><h1 className="text-3xl font-bold text-heading">Projects</h1>
      <Card>{data.projects.length === 0 ? <p>No projects to show yet.</p> : <ul className="divide-y divide-line">{data.projects.map((p: any) => (
        <li key={p.id}><Link to={`/projects/${p.id}`} className="block py-3 min-h-14"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{p.name}</span><Badge tone={ptone(p.status)}>{label(p.status)}</Badge></div>
          <p className="text-sm">{p.milestonesTotal ? `${p.milestonesDone} of ${p.milestonesTotal} milestones done` : 'No milestones yet'}{p.dueDate ? ` · Due ${fmtDate(p.dueDate)}` : ''}</p></Link></li>))}</ul>}</Card></div>
  );
}
export function ProjectDetail() {
  const { id } = useParams(); const { data, err } = useLoad(`/portal/projects/${id}`);
  if (err) return <div className="grid gap-3"><Alert>{err}</Alert><Back to="/projects" text="All projects" /></div>; if (!data) return <Spinner />;
  const p = data.project;
  return (
    <div className="grid gap-4"><Back to="/projects" text="All projects" />
      <Card><div className="flex flex-wrap justify-between gap-2"><h1 className="text-3xl font-bold text-heading">{p.name}</h1><Badge tone={ptone(p.status)}>{label(p.status)}</Badge></div>
        <p className="text-sm mt-1">{[p.startDate && `Started ${fmtDate(p.startDate)}`, p.dueDate && `Due ${fmtDate(p.dueDate)}`].filter(Boolean).join(' · ')}</p>{p.description && <p className="mt-3 whitespace-pre-wrap break-words">{p.description}</p>}</Card>
      <Card><h2 className="text-xl font-bold text-heading mb-2">Milestones</h2>{data.milestones.length === 0 ? <p>No milestones yet.</p> : <ul className="divide-y divide-line">{data.milestones.map((m: any) => (
        <li key={m.id} className="py-2 flex justify-between gap-2"><span><span className={m.status === 'done' ? 'line-through' : 'font-semibold'}>{m.title}</span>{m.dueDate && <span className="block text-sm">Due {fmtDate(m.dueDate)}</span>}</span><Badge tone={m.status === 'done' ? 'green' : 'grey'}>{m.status === 'done' ? 'Done' : 'To do'}</Badge></li>))}</ul>}</Card>
      {data.documents.length > 0 && <Card><h2 className="text-xl font-bold text-heading mb-2">Files for this project</h2><DocList docs={data.documents} /></Card>}
    </div>
  );
}
function DocList({ docs }: { docs: any[] }) {
  return <ul className="divide-y divide-line">{docs.map((d) => <li key={d.id} className="py-2"><a className="font-semibold underline inline-flex min-h-11 items-center break-all" href={d.url} target="_blank" rel="noopener noreferrer">{d.title}</a>{d.description && <p className="text-sm">{d.description}</p>}{d.projectName && <p className="text-sm">Project: {d.projectName}</p>}</li>)}</ul>;
}

const istate = (i: any) => i.state === 'paid' ? <Badge tone="green">Paid</Badge> : i.overdue ? <Badge tone="red">Overdue</Badge> : <Badge tone="plum">{i.state === 'partial' ? 'Partly paid' : 'Unpaid'}</Badge>;
export function Invoices() {
  const { data, err } = useLoad('/portal/invoices'); if (err) return <Alert>{err}</Alert>; if (!data) return <Spinner />;
  return (
    <div className="grid gap-4"><h1 className="text-3xl font-bold text-heading">Invoices</h1>
      <Card>{data.invoices.length === 0 ? <p>No invoices yet.</p> : <ul className="divide-y divide-line">{data.invoices.map((i: any) => (
        <li key={i.id}><Link to={`/invoices/${i.id}`} className="block py-3 min-h-14"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{i.number}</span>{istate(i)}</div>
          <p className="text-sm">{money(i.total)}{i.outstanding > 0 ? ` · ${money(i.outstanding)} due` : ''}{i.dueDate ? ` · Due ${fmtDate(i.dueDate)}` : ''}</p></Link></li>))}</ul>}</Card></div>
  );
}
export function InvoiceDetail() {
  const { id } = useParams(); const { data, err } = useLoad(`/portal/invoices/${id}`);
  if (err) return <div className="grid gap-3"><Alert>{err}</Alert><Back to="/invoices" text="All invoices" /></div>; if (!data) return <Spinner />;
  const i = data.invoice;
  return (
    <div className="grid gap-4"><Back to="/invoices" text="All invoices" />
      <Card className="print-card">
        <div className="flex flex-wrap justify-between gap-3"><div><h1 className="font-display text-2xl font-bold text-heading">Invoice</h1><p className="font-semibold">{i.number}</p><address className="mt-2 text-sm not-italic">From: <strong>{data.issuer.name}</strong>{[data.issuer.address, data.issuer.email, data.issuer.phone, data.issuer.website].filter(Boolean).map((v: string) => <span key={v} className="block break-words">{v}</span>)}</address></div><div className="text-right">{istate(i)}</div></div>
        <p className="mt-3 text-sm">{[i.issueDate && `Issued ${fmtDate(i.issueDate)}`, i.dueDate && `Due ${fmtDate(i.dueDate)}`].filter(Boolean).join(' · ')}</p>
        <div className="mt-4 overflow-x-auto"><table className="w-full text-left"><thead><tr className="border-b border-line"><th className="py-2 pr-3">Item</th><th className="py-2 pr-3 text-right">Qty</th><th className="py-2 pr-3 text-right">Price</th><th className="py-2 text-right">Amount</th></tr></thead>
          <tbody>{data.items.map((x: any, n: number) => <tr key={n} className="border-b border-line"><td className="py-2 pr-3">{x.description}</td><td className="py-2 pr-3 text-right">{x.quantity}</td><td className="py-2 pr-3 text-right whitespace-nowrap">{money(x.unitPrice)}</td><td className="py-2 text-right whitespace-nowrap">{money(x.lineTotal)}</td></tr>)}</tbody></table></div>
        <dl className="mt-4 grid grid-cols-2 gap-1 max-w-sm ml-auto text-right"><dt>Subtotal</dt><dd>{money(i.subtotal)}</dd>{i.discount > 0 && <><dt>Discount</dt><dd>-{money(i.discount)}</dd></>}{i.taxLabel && <><dt>{i.taxLabel} ({i.taxRatePercent}%)</dt><dd>{money(i.tax)}</dd></>}
          <dt className="font-bold">Total</dt><dd className="font-bold">{money(i.total)}</dd><dt>Paid</dt><dd>{money(i.paid)}</dd><dt className="font-bold">Balance due</dt><dd className="font-bold">{money(i.outstanding)}</dd></dl>
        {i.currency && i.currency !== 'INR' && i.originalTotal != null && <p className="mt-3">Invoice total in {i.currency}: <strong>{new Intl.NumberFormat('en-US', { style: 'currency', currency: i.currency }).format(i.originalTotal)}</strong> (₹{i.fxRate} per {i.currency}). Amounts above are in rupees.</p>}
        {i.notes && <p className="mt-4 whitespace-pre-wrap break-words">{i.notes}</p>}
        {data.issuer.note && <p className="mt-3 text-sm whitespace-pre-wrap break-words">{data.issuer.note}</p>}
      </Card>
      <button className="no-print btn btn-ghost text-heading" onClick={() => window.print()}>Print or save as PDF</button>
      {data.payments.length > 0 && <Card><h2 className="text-xl font-bold text-heading mb-2">Payments received</h2><ul className="divide-y divide-line">{data.payments.map((p: any) => <li key={p.receiptNumber} className="py-2"><span className="font-semibold">{p.receiptNumber} · {money(p.amount)}</span><p className="text-sm">{fmtDate(p.paidOn)} · {label(p.method)}</p></li>)}</ul></Card>}
      {i.outstanding > 0 && <Card><h2 className="text-lg font-bold text-heading">How to pay</h2><p>Online payment is not available in the portal yet. Please contact JD Web Studios to pay, quoting {i.number}.</p></Card>}
    </div>
  );
}

export function Proposals() {
  const { data, err } = useLoad('/portal/proposals'); const [open, setOpen] = useState<number | null>(null); if (err) return <Alert>{err}</Alert>; if (!data) return <Spinner />;
  return (
    <div className="grid gap-4"><h1 className="text-3xl font-bold text-heading">Proposals</h1>
      <Card>{data.proposals.length === 0 ? <p>No proposals yet.</p> : <ul className="divide-y divide-line">{data.proposals.map((p: any) => (
        <li key={p.id} className="py-3"><button className="w-full text-left min-h-11" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
          <span className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{p.number} · {p.title}</span><Badge tone={p.status === 'accepted' ? 'green' : p.status === 'rejected' ? 'red' : 'plum'}>{label(p.status)}</Badge></span>
          <span className="block text-sm">{p.amount != null ? money(p.amount) : ''}{p.validUntil ? ` · Valid until ${fmtDate(p.validUntil)}` : ''}</span></button>
          {open === p.id && <p className="mt-2 whitespace-pre-wrap break-words rounded-lg bg-subtle p-3">{p.scope || 'No further details.'}{p.issuer && `\n\nFrom: ${[p.issuer.name, p.issuer.address, p.issuer.email, p.issuer.phone, p.issuer.website].filter(Boolean).join(', ')}`}</p>}</li>))}</ul>}</Card>
      <p className="text-sm text-muted">To accept or discuss a proposal, send us a support request or contact JD Web Studios directly.</p></div>
  );
}

export function Plans() {
  const { data, err } = useLoad('/portal/plans'); if (err) return <Alert>{err}</Alert>; if (!data) return <Spinner />;
  return (
    <div className="grid gap-4"><h1 className="text-3xl font-bold text-heading">Maintenance and plans</h1>
      <Card>{data.plans.length === 0 ? <p>You have no active maintenance plans.</p> : <ul className="divide-y divide-line">{data.plans.map((p: any) => (
        <li key={p.id} className="py-3"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{p.name}</span><Badge tone={p.status === 'active' ? 'green' : 'grey'}>{label(p.status)}</Badge></div>
          <p className="text-sm">{money(p.amount)} {p.interval} · from {fmtDate(p.startDate)}</p></li>))}</ul>}</Card></div>
  );
}
export function Documents() {
  const { data, err } = useLoad('/portal/documents'); if (err) return <Alert>{err}</Alert>; if (!data) return <Spinner />;
  return <div className="grid gap-4"><h1 className="text-3xl font-bold text-heading">Documents</h1><Card>{data.documents.length === 0 ? <p>No shared documents yet.</p> : <DocList docs={data.documents} />}</Card><p className="text-sm text-muted">Links open in a new tab and are hosted outside this portal.</p></div>;
}

export function Support() {
  const { data, err } = useLoad('/portal/tickets'); if (err) return <Alert>{err}</Alert>; if (!data) return <Spinner />;
  return (
    <div className="grid gap-4"><div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-3xl font-bold text-heading">Support</h1><Link to="/support/new" className="btn btn-primary">New request</Link></div>
      <Card>{data.tickets.length === 0 ? <p>You have no requests yet.</p> : <ul className="divide-y divide-line">{data.tickets.map((t: any) => (
        <li key={t.id}><Link to={`/support/${t.id}`} className="block py-3 min-h-14"><div className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{t.subject}</span><Badge tone={t.status === 'resolved' || t.status === 'closed' ? 'green' : 'plum'}>{label(t.status)}</Badge></div>
          <p className="text-sm">Updated {fmtDateTime(t.updatedAt)}{t.projectName ? ` · ${t.projectName}` : ''}</p></Link></li>))}</ul>}</Card></div>
  );
}
export function NewTicket() {
  const nav = useNavigate(); const { data: proj } = useLoad('/portal/projects'); const [err, setErr] = useState(''); const [fields, setFields] = useState<Record<string, string>>({}); const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); setFields({}); setBusy(true); const d = new FormData(e.currentTarget);
    try { const r = await api('/portal/tickets', { method: 'POST', body: { subject: d.get('subject'), message: d.get('message'), priority: d.get('priority'), projectId: d.get('projectId') } }); nav(`/support/${r.id}`); }
    catch (x) { if (x instanceof ApiError) { setErr(x.message); setFields(x.fields); } else setErr('Could not send.'); }
    setBusy(false);
  }
  return (
    <div className="grid gap-4"><Back to="/support" text="All requests" /><h1 className="text-3xl font-bold text-heading">New support request</h1>
      <Card><form onSubmit={submit} className="grid gap-3" aria-label="New support request">
        {err && <Alert>{err}</Alert>}
        <Field id="subject" label="Subject" error={fields.subject}><input id="subject" name="subject" className="field" required minLength={3} maxLength={150} /></Field>
        <Field id="message" label="How can we help?" error={fields.message}><textarea id="message" name="message" rows={5} className="field" required maxLength={4000} /></Field>
        <div className="grid gap-3 sm:grid-cols-2"><Field id="priority" label="Urgency"><select id="priority" name="priority" className="field" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="high">Urgent</option></select></Field>
          <Field id="projectId" label="Related project (optional)" error={fields.projectId}><select id="projectId" name="projectId" className="field" defaultValue=""><option value="">None</option>{proj?.projects.map((p: any) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field></div>
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button></form></Card></div>
  );
}
export function TicketDetail() {
  const { id } = useParams(); const { data, err, load } = useLoad(`/portal/tickets/${id}`); const [e2, setE2] = useState(''); const [busy, setBusy] = useState(false);
  async function reply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setE2(''); setBusy(true);
    try { await api(`/portal/tickets/${id}/messages`, { method: 'POST', body: { body: d.get('body') } }); form.reset(); await load(); } catch (x) { setE2(x instanceof ApiError ? x.message : 'Could not send.'); }
    setBusy(false);
  }
  if (err) return <div className="grid gap-3"><Alert>{err}</Alert><Back to="/support" text="All requests" /></div>; if (!data) return <Spinner />;
  const t = data.ticket;
  return (
    <div className="grid gap-4"><Back to="/support" text="All requests" />
      <Card><div className="flex flex-wrap justify-between gap-2"><h1 className="text-2xl font-bold text-heading break-words min-w-0">{t.subject}</h1><Badge tone={t.status === 'resolved' || t.status === 'closed' ? 'green' : 'plum'}>{label(t.status)}</Badge></div></Card>
      <ul className="grid gap-3" aria-label="Conversation">{data.messages.map((m: any) => (
        <li key={m.id} className={`rounded-xl p-4 ${m.from === 'staff' ? 'bg-tint' : 'bg-surface border border-line'}`}><p className="text-sm text-muted">{m.author} · {fmtDateTime(m.createdAt)}</p><p className="whitespace-pre-wrap break-words mt-1">{m.body}</p></li>))}</ul>
      {t.status === 'closed' ? <p>This request is closed. <Link className="underline" to="/support/new">Start a new one</Link>.</p> : (
        <Card><form onSubmit={reply} className="grid gap-3" aria-label="Reply">{e2 && <Alert>{e2}</Alert>}
          <Field id="body" label="Your reply"><textarea id="body" name="body" rows={4} className="field" required maxLength={4000} /></Field><button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send reply'}</button></form></Card>)}
    </div>
  );
}

export function More() {
  const items = [['/support', 'Support'], ['/help', 'Help articles'], ['/testimonial', 'Share a testimonial'], ['/proposals', 'Proposals'], ['/plans', 'Maintenance and plans'], ['/documents', 'Documents'], ['/profile', 'My profile']];
  return <div className="grid gap-3"><h1 className="text-3xl font-bold text-heading">More</h1>{items.map(([to, t]) => <Link key={to} to={to} className="btn btn-ghost text-heading justify-start">{t}</Link>)}</div>;
}
export function Profile() {
  const { me, refresh } = useAuth(); const [msg, setMsg] = useState(''); const [err, setErr] = useState(''); const [pw, setPw] = useState({ e: '', m: '' });
  async function save(e: FormEvent<HTMLFormElement>) { e.preventDefault(); setErr(''); setMsg(''); const d = new FormData(e.currentTarget); try { await api('/portal/profile', { method: 'PATCH', body: { fullName: d.get('fullName') } }); await refresh(); setMsg('Name saved.'); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not save.'); } }
  async function change(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const form = e.currentTarget; const d = new FormData(form); setPw({ e: '', m: '' });
    if (d.get('newPassword') !== d.get('again')) return setPw({ e: 'The two new passwords do not match.', m: '' });
    try { await api('/auth/change-password', { method: 'POST', body: { currentPassword: d.get('currentPassword'), newPassword: d.get('newPassword') } }); form.reset(); setPw({ e: '', m: 'Password changed.' }); } catch (x) { setPw({ e: x instanceof ApiError ? x.message : 'Could not change password.', m: '' }); }
  }
  return (
    <div className="grid gap-4"><h1 className="text-3xl font-bold text-heading">My profile</h1>
      <Card><form onSubmit={save} className="grid gap-3" aria-label="Profile">{err && <Alert>{err}</Alert>}{msg && <p role="status" className="rounded-lg bg-ok-bg p-3 font-semibold">{msg}</p>}
        <p><span className="text-sm text-muted block">Email (contact us to change it)</span>{me!.user.email}</p>
        <Field id="fullName" label="Your name"><input id="fullName" name="fullName" className="field" required minLength={2} maxLength={100} defaultValue={me!.user.fullName} /></Field><button className="btn btn-primary">Save name</button></form></Card>
      <Card><h2 className="text-xl font-bold text-heading mb-3">Change password</h2><form onSubmit={change} className="grid gap-3" aria-label="Change password">{pw.e && <Alert>{pw.e}</Alert>}{pw.m && <p role="status" className="rounded-lg bg-ok-bg p-3 font-semibold">{pw.m}</p>}
        <Field id="currentPassword" label="Current password"><input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" className="field" required /></Field>
        <Field id="newPassword" label="New password (12+ characters, letters and numbers)"><input id="newPassword" name="newPassword" type="password" autoComplete="new-password" className="field" required minLength={12} /></Field>
        <Field id="again" label="Repeat new password"><input id="again" name="again" type="password" autoComplete="new-password" className="field" required /></Field><button className="btn btn-primary">Change password</button></form></Card></div>
  );
}

export function Help() {
  const [list, setList] = useState<any[] | null>(null); const [err, setErr] = useState(''); const [open, setOpen] = useState<number | null>(null);
  useEffect(() => { api('/portal/knowledge').then((r) => setList(r.articles)).catch((e) => setErr(e.message)); }, []);
  return (<div className="grid gap-3"><h1 className="text-3xl font-bold text-heading">Help articles</h1>
    {err && <Alert>{err}</Alert>}{!list && !err && <Spinner />}
    {list?.length === 0 && <Card><p>No articles are available yet.</p></Card>}
    {list?.map((a) => <Card key={a.id}><button className="min-h-11 w-full text-left font-semibold text-heading" aria-expanded={open === a.id} onClick={() => setOpen(open === a.id ? null : a.id)}>{a.title}</button>
      {open === a.id && <p className="mt-2 whitespace-pre-wrap break-words">{a.body}</p>}</Card>)}</div>);
}

export function Testimonial() {
  const [t, setT] = useState<any>(undefined); const [err, setErr] = useState(''); const [done, setDone] = useState(false);
  useEffect(() => { api('/portal/testimonial').then((r) => setT(r.testimonial)).catch((e) => setErr(e.message)); }, []);
  async function send(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(''); const f = new FormData(e.currentTarget);
    try { await api('/portal/testimonial', { method: 'POST', body: { authorName: String(f.get('authorName')), authorRole: String(f.get('authorRole')), body: String(f.get('body')) } }); setDone(true); setT({ ...t, status: 'pending' }); } catch (x) { setErr((x as Error).message); }
  }
  if (t === undefined && !err) return <Spinner />;
  const locked = t?.status === 'approved';
  return (<div className="grid gap-3"><h1 className="text-3xl font-bold text-heading">Share a testimonial</h1>
    {err && <Alert>{err}</Alert>}
    {t && <p role="status">{locked ? 'Your testimonial is on our website. Thank you!' : done || t.status === 'pending' ? 'Thank you. We will review it before it goes on our website.' : 'We could not use this one. You are welcome to send a new version.'}</p>}
    {!locked && <Card><form className="grid gap-3" onSubmit={send}>
      <Field id="an" label="Your name"><input id="an" name="authorName" className="field" required minLength={2} maxLength={80} defaultValue={t?.authorName ?? ''} /></Field>
      <Field id="ar" label="Your role or business (optional)"><input id="ar" name="authorRole" className="field" maxLength={100} defaultValue={t?.authorRole ?? ''} /></Field>
      <Field id="ab" label="Your words (20 to 600 characters)"><textarea id="ab" name="body" className="field" rows={5} required minLength={20} maxLength={600} defaultValue={t?.body ?? ''} /></Field>
      <p className="text-sm">Only what you write here is shown, and only after we approve it. You can send one testimonial.</p>
      <button className="btn btn-primary">{t ? 'Send again' : 'Send'}</button></form></Card>}
  </div>);
}
