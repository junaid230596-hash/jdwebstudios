import { useEffect, useState } from 'react';
import { api } from '../api';
import { Alert, Card, Field, PageHeader } from '../ui';

const Bars = ({ rows, empty }: { rows: { name: string; count: number }[]; empty: string }) => { const max = Math.max(1, ...rows.map((r) => r.count)); return rows.length === 0 ? <p>{empty}</p> : (
  <ul className="grid gap-2">{rows.map((r) => <li key={r.name}><div className="flex justify-between gap-2 text-sm"><span className="break-words">{r.name}</span><strong>{r.count}</strong></div><div aria-hidden="true" className="mt-1 h-2 rounded-full bg-plum" style={{ width: `${(r.count / max) * 100}%` }} /></li>)}</ul>); };
const Stat = ({ n, t }: { n: string | number; t: string }) => <div className="rounded-xl border border-line p-3 text-center"><p className="text-2xl font-bold text-heading">{n}</p><p className="text-sm">{t}</p></div>;

export default function WebAnalytics() {
  const [days, setDays] = useState(30); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [g, setG] = useState<any>(null);
  useEffect(() => { setD(null); api(`/admin/site/analytics?days=${days}`).then(setD).catch((e) => setErr(e.message)); setG(null); api(`/admin/site/analytics/google?days=${days}`).then(setG).catch(() => setG(null)); }, [days]);
  if (err) return <Alert>{err}</Alert>;
  return (<div className="grid gap-4"><PageHeader title="Website analytics" subtitle="Figures counted from JD Central's own data: actual numbers, not estimates." />
    <Card><Field id="wd" label="Period"><select id="wd" className="field" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={30}>Last 30 days</option><option value={90}>Last 90 days</option><option value={365}>Last 12 months</option></select></Field></Card>
    {d && <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Enquiries"><Stat n={d.enquiries.total} t="Enquiries" /><Stat n={d.enquiries.converted} t="Became clients" /><Stat n={d.enquiries.won} t="Marked won" /><Stat n={d.enquiries.conversionRate == null ? '–' : `${d.enquiries.conversionRate}%`} t="Became clients" /></div>
      <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">Enquiries by week</h2><Bars rows={d.enquiries.perWeek.map((x: any) => ({ name: `Week of ${x.week}`, count: x.count }))} empty="No enquiries in this period." /></Card>
      <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">By service asked about</h2><Bars rows={d.enquiries.byService} empty="No enquiries in this period." /></Card>
      <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">By source</h2><Bars rows={d.enquiries.bySource} empty="No enquiries in this period." /></Card>
      <Card className="grid gap-1"><h2 className="text-xl font-bold text-heading">Content</h2>
        <p>Blog: {d.content.postsLive} live ({d.content.postsPublishedInPeriod} published in this period), {d.content.postsScheduled} scheduled, {d.content.postsDraft} drafts.</p>
        <p>Services added here: {d.content.servicesLive} · Portfolio projects added here: {d.content.projectsLive}</p><p>Testimonials: {d.content.testimonialsLive} on the website, {d.content.testimonialsWaiting} waiting for approval.</p></Card>
      {g?.traffic && <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">Visitors (Google Analytics)</h2><p>Visitors: <strong>{g.traffic.users}</strong> · Visits: <strong>{g.traffic.sessions}</strong> · Page views: <strong>{g.traffic.views}</strong></p>
        <h3 className="font-semibold">Popular pages</h3><Bars rows={g.traffic.topPages.map((x: any) => ({ name: x.path, count: x.views }))} empty="No data yet." />
        <h3 className="font-semibold">Blog posts</h3><Bars rows={g.traffic.blog.map((x: any) => ({ name: x.path, count: x.views }))} empty="No blog views yet." /></Card>}
      {g?.search && <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">Search (Google Search Console)</h2><h3 className="font-semibold">Top searches</h3>
        <ul className="grid gap-1 text-sm">{g.search.queries.map((x: any) => <li key={x.name} className="flex flex-wrap justify-between gap-2"><span className="break-words">{x.name}</span><span>{x.clicks} clicks · {x.impressions} shown · position {x.position}</span></li>)}</ul>
        <h3 className="font-semibold">Top pages in search</h3><Bars rows={g.search.pages.map((x: any) => ({ name: x.name.replace(/^https?:\/\/[^/]+/, '') || '/', count: x.clicks }))} empty="No data yet." /></Card>}
      {g?.errors?.length > 0 && <Alert>{g.errors.join(' ')}</Alert>}
      <Card className="grid gap-1"><h2 className="text-xl font-bold text-heading">Not available</h2><p>{g?.configured?.traffic && g?.configured?.search ? 'Google Analytics and Search Console are connected.' : 'These need Google Analytics or Search Console to be connected, which is not set up, so no numbers are shown rather than guesses:'}</p>
        <ul className="list-disc pl-5">{[...(g?.traffic ? [] : ['Visitors, page views and popular pages', 'Blog post views']), ...(g?.search ? [] : ['Search performance'])].map((x: string) => <li key={x}>{x}</li>)}</ul></Card></>}
  </div>);
}
