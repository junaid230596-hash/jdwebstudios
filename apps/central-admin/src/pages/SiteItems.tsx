import { PreviewBar } from '../components/PreviewBar';
import { MediaPicker } from '../components/MediaPicker';
import { useCallback, useEffect, useState } from 'react';
import { api, label } from '../api';
import { Alert, Badge, Card, Field, PageHeader } from '../ui';

const SERVICE = { title: '', eyebrow: '', heading: '', lede: '', summary: '', cards: [{ title: '', text: '' }], faqs: [], ctaTitle: '', ctaText: '', ctaLabel: '', secondaryLabel: '', secondaryHref: '', seoTitle: '', seoDescription: '' };
const PROJECT = { name: '', tag: '', description: '', tech: '', problem: '', url: '', image: '', featured: false, caseStudy: '', seoTitle: '', seoDescription: '' };
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const Btn = ({ children, primary, ...p }: any) => <button type="button" className={`btn min-h-11 ${primary ? 'btn-primary' : 'btn-ghost'}`} {...p}>{children}</button>;

function ItemEditor({ kind, id, onDone }: { kind: 'service' | 'project'; id: number | null; onDone: () => void }) {
  const [d, setD] = useState<any>(kind === 'service' ? SERVICE : PROJECT); const [slug, setSlug] = useState(''); const [order, setOrder] = useState('100'); const [meta, setMeta] = useState<any>(null);
  const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  useEffect(() => { if (id) api('/admin/site/items').then((r) => { const x = r.items.find((i: any) => i.id === id); if (x) { setMeta(x); setD(x.data); setSlug(x.slug); setOrder(String(x.order)); } }).catch((e) => setErr(e.message)); }, [id]);
  const set = (k: string, v: any) => setD((x: any) => ({ ...x, [k]: v, ...(!id && !meta && (k === 'title' || k === 'name') ? {} : {}) }));
  const nameKey = kind === 'service' ? 'title' : 'name';
  const T = (k: string, lab: string, max: number, area = false) => <Field id={`i-${k}`} label={lab}>{area ? <textarea id={`i-${k}`} className="field" rows={3} maxLength={max} value={d[k]} onChange={(e) => set(k, e.target.value)} /> : <input id={`i-${k}`} className="field" maxLength={max} value={d[k]} onChange={(e) => { set(k, e.target.value); if (k === nameKey && !meta?.isLive && !id) setSlug(slugify(e.target.value)); }} />}</Field>;
  async function save(): Promise<number | null> {
    setErr(''); setMsg('');
    try { if (id) { await api(`/admin/site/items/${id}`, { method: 'PUT', body: { slug, data: d, order } }); return id; } const r = await api('/admin/site/items', { method: 'POST', body: { kind, slug, data: d } }); return r.id; } catch (x) { setErr((x as Error).message); return null; }
  }
  const deployMsg = (s: string) => s === 'sent' ? 'The website will update in about 1 to 2 minutes.' : s === 'not_configured' ? 'It is live in JD Central; the website rebuild is not connected yet, so it will appear at the next website deploy.' : 'The website rebuild could not be started. Deploy the website to apply it.';
  const act = async (path: string, body: object, ok: (r: any) => string) => { const pid = await save(); if (!pid) return; try { const r = await api(`/admin/site/items/${pid}${path}`, { method: 'POST', body }); setMsg(ok(r)); if (!id) onDone(); } catch (x) { setErr((x as Error).message); } };
  const list = (k: string, empty: any, render: (row: any, set: (v: any) => void) => any, max: number, addLabel: string) => <div className="grid gap-3">{d[k].map((row: any, i: number) => <div key={i} className="grid gap-2 rounded-xl border border-line p-3">
    {render(row, (v) => set(k, d[k].map((x: any, j: number) => (j === i ? { ...x, ...v } : x))))}<Btn onClick={() => set(k, d[k].filter((_: any, j: number) => j !== i))}>Remove</Btn></div>)}
    {d[k].length < max && <Btn onClick={() => set(k, [...d[k], empty])}>{addLabel}</Btn>}</div>;
  return (<div className="grid gap-4"><PageHeader title={`${id ? 'Edit' : 'New'} ${kind === 'service' ? 'service' : 'project'}`} subtitle="Edits stay private until you publish. Once published, the address stays the same." />
    {err && <Alert>{err}</Alert>}{msg && <p role="status">{msg}</p>}
    {meta && <p>Status: <Badge tone={meta.status === 'published' ? 'green' : 'grey'}>{label(meta.status)}</Badge>{meta.isLive ? ' · changes below are not live until you publish again' : ''}</p>}
    <Card className="grid gap-3">
      {kind === 'service' ? <>{T('title', 'Service name', 60)}{T('eyebrow', 'Small label above the heading (optional)', 40)}{T('heading', 'Page heading', 120)}{T('lede', 'Introduction', 300, true)}{T('summary', 'Short summary for the Services list', 240, true)}</>
        : <>{T('name', 'Project name', 80)}{T('tag', 'Label, for example "Client Work · Retail"', 80)}{T('description', 'Short description', 240, true)}{T('tech', 'Technologies used (optional)', 160)}{T('problem', 'Problem solved (optional)', 200)}{T('url', 'Project link (https, optional)', 300)}{T('image', 'Image (https link, assets/ file or library image, optional)', 300)}<MediaPicker onPick={(p) => set('image', p)} />
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={d.featured} onChange={(e) => set('featured', e.target.checked)} />Feature at the top of the portfolio</label></>}
      <Field id="i-slug" label={meta?.isLive ? 'Address (locked while live)' : 'Address'}><input id="i-slug" className="field" disabled={!!meta?.isLive} value={slug} onChange={(e) => setSlug(slugify(e.target.value))} /></Field>
      <p className="text-sm break-all">Page: {kind === 'service' ? `service-${slug || '…'}.html` : d.caseStudy ? `portfolio-${slug || '…'}.html` : 'No page (card only) unless you add a case study'}</p>
      <Field id="i-order" label="Order (lower comes first)"><input id="i-order" className="field" inputMode="numeric" value={order} onChange={(e) => setOrder(e.target.value)} /></Field>
    </Card>
    {kind === 'service' ? <>
      <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">What is included (cards)</h2>{list('cards', { title: '', text: '' }, (r, s) => <><input aria-label="Card title" className="field" placeholder="Title" maxLength={50} value={r.title} onChange={(e) => s({ title: e.target.value })} /><textarea aria-label="Card text" className="field" rows={2} maxLength={200} value={r.text} onChange={(e) => s({ text: e.target.value })} /></>, 9, 'Add card')}</Card>
      <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Questions and answers (optional)</h2>{list('faqs', { q: '', a: '' }, (r, s) => <><input aria-label="Question" className="field" placeholder="Question" maxLength={150} value={r.q} onChange={(e) => s({ q: e.target.value })} /><textarea aria-label="Answer" className="field" rows={2} maxLength={500} value={r.a} onChange={(e) => s({ a: e.target.value })} /></>, 8, 'Add question')}</Card>
      <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Buttons and call to action</h2>{T('secondaryLabel', 'Second button label (optional)', 30)}{T('secondaryHref', 'Second button link (page.html or https)', 300)}{T('ctaTitle', 'Closing heading (optional)', 100)}{T('ctaText', 'Closing text', 240, true)}{T('ctaLabel', 'Closing button label', 30)}</Card></>
      : <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Case study (optional)</h2><p className="text-sm">Markdown. If you add text, the project gets its own page.</p><textarea aria-label="Case study" className="field font-mono" rows={12} maxLength={8000} value={d.caseStudy} onChange={(e) => set('caseStudy', e.target.value)} /></Card>}
    <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Search</h2>{T('seoTitle', 'Search title (optional)', 70)}{T('seoDescription', 'Search description (optional)', 170, true)}</Card>
    <Card className="flex flex-wrap gap-2"><Btn onClick={async () => { const pid = await save(); if (pid) { setMsg('Saved. Nothing has changed on the website.'); if (!id) onDone(); } }}>Save draft</Btn>
      <Btn primary onClick={() => act('/publish', {}, (r) => `Published. ${deployMsg(r.deploy)}`)}>Publish</Btn>
      {meta?.isLive && <Btn onClick={() => act('/unpublish', {}, (r) => `Taken down. ${deployMsg(r.deploy)}`)}>Unpublish</Btn>}
      {id && <Btn onClick={() => act('/unpublish', { archive: true }, (r) => `Archived. ${deployMsg(r.deploy)}`)}>Archive</Btn>}<Btn onClick={onDone}>Back to list</Btn></Card>
  </div>);
}

export default function SiteItems() {
  const [kind, setKind] = useState<'service' | 'project'>('service'); const [editing, setEditing] = useState<number | 'new' | null>(null); const [items, setItems] = useState<any[] | null>(null); const [err, setErr] = useState('');
  const load = useCallback(() => api('/admin/site/items').then((r) => setItems(r.items)).catch((e) => setErr(e.message)), []);
  useEffect(() => { if (editing === null) void load(); }, [load, editing]);
  if (editing !== null) return <ItemEditor key={`${kind}-${editing}`} kind={kind} id={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />;
  const shown = (items ?? []).filter((i) => i.kind === kind);
  return (<div className="grid gap-4"><PageHeader title="Services and portfolio" subtitle="Add services and portfolio projects that get their own pages and cards on the website. The existing pages are page files and are not listed here. To link a new service from the menu, add it under Website, Main menu." />
    <PreviewBar />
    {err && <Alert>{err}</Alert>}
    <div className="flex gap-2" role="group" aria-label="Type">{(['service', 'project'] as const).map((k) => <button key={k} aria-pressed={kind === k} className={`btn min-h-11 flex-1 ${kind === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setKind(k)}>{k === 'service' ? 'Services' : 'Portfolio'}</button>)}</div>
    <Btn primary onClick={() => setEditing('new')}>{kind === 'service' ? 'New service' : 'New project'}</Btn>
    {items && <Card>{shown.length === 0 ? <p>Nothing here yet.</p> : <ul className="divide-y divide-line">{shown.map((i) => <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span className="break-words"><strong>{i.data.title ?? i.data.name}</strong><span className="block text-sm">{i.slug}</span></span>
      <span className="flex items-center gap-2"><Badge tone={i.status === 'published' ? 'green' : 'grey'}>{label(i.status)}</Badge><Btn onClick={() => setEditing(i.id)}>Edit</Btn></span></li>)}</ul>}</Card>}
  </div>);
}
