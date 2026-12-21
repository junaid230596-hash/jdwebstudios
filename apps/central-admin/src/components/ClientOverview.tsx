import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fmtDate, label, money } from '../api';
import { Alert, Badge, Card } from '../ui';

const Stat = ({ n, t, red }: { n: string; t: string; red?: boolean }) => <div className="rounded-xl border border-line p-3 text-center"><p className={`text-2xl font-bold ${red ? 'text-red-700' : 'text-heading'}`}>{n}</p><p className="text-sm">{t}</p></div>;
const Section = ({ title, to, empty, children }: { title: string; to?: string; empty: string; children: any[] }) => (
  <Card><div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold text-heading">{title}</h2>{to && <Link className="inline-flex min-h-11 items-center underline" to={to}>See all</Link>}</div>
    {children.length === 0 ? <p>{empty}</p> : <ul className="divide-y divide-line">{children}</ul>}</Card>
);
const Row = ({ to, main, badge, sub }: { to: string; main: string; badge: string; sub?: string }) => (
  <li className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="break-words"><Link className="underline" to={to}>{main}</Link>{sub && <span className="text-sm"> · {sub}</span>}</span><Badge tone="grey">{label(badge)}</Badge></li>
);

export function ClientOverview({ id }: { id: string }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState('');
  useEffect(() => { api(`/admin/clients/${id}/overview`).then(setD).catch((e) => setErr(e.message)); }, [id]);
  if (err) return <Alert>{err}</Alert>; if (!d) return null;
  return (<>
    {d.money && <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Money with this client">
      <Stat n={money(d.money.invoiced)} t="Invoiced" /><Stat n={money(d.money.collected)} t="Collected" />
      <Stat n={money(d.money.outstanding)} t="Outstanding" red={d.money.overdue > 0} /><Stat n={String(d.money.overdue)} t="Overdue invoices" red={d.money.overdue > 0} /></div>}
    {d.projects && <Section title="Projects" to="/projects" empty="No active projects.">{d.projects.map((p: any) => <Row key={p.id} to={`/projects/${p.id}`} main={p.name} badge={p.status} sub={p.due ? `Due ${fmtDate(p.due)}` : undefined} />)}</Section>}
    {d.proposals && <Section title="Proposals" empty="No proposals yet.">{d.proposals.map((p: any) => <Row key={p.id} to="/money" main={p.title} badge={p.status} sub={p.validUntil ? `Valid until ${fmtDate(p.validUntil)}` : undefined} />)}</Section>}
    {d.invoices && <Section title="Invoices" to="/invoices" empty="No invoices yet.">{d.invoices.map((v: any) => <Row key={v.id} to={`/invoices/${v.id}`} main={v.number} badge={v.status} sub={`${money(v.total)}${v.due ? ` · due ${fmtDate(v.due)}` : ''}`} />)}</Section>}
    {d.tickets && <Section title="Support" to="/support" empty="No support tickets.">{d.tickets.map((t: any) => <Row key={t.id} to="/support" main={t.subject} badge={t.status} />)}</Section>}
  </>);
}
