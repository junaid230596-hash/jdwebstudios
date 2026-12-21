import { PreviewBar } from '../components/PreviewBar';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Alert, Card, Field, PageHeader } from '../ui';
import { Editor } from './Website';

const T = (id: string, lab: string, v: string, on: (v: string) => void, max: number, area = false) => <Field id={id} label={lab}>{area ? <textarea id={id} className="field" rows={3} maxLength={max} value={v} onChange={(e) => on(e.target.value)} /> : <input id={id} className="field" maxLength={max} value={v} onChange={(e) => on(e.target.value)} />}</Field>;
const Btn = ({ children, ...p }: any) => <button type="button" className="btn btn-ghost min-h-11" {...p}>{children}</button>;

export default function ExistingPages() {
  const [c, setC] = useState<any>(null); const [reg, setReg] = useState<any>(null); const [sp, setSp] = useState<any>({ pages: {} }); const [pc, setPc] = useState<any>({ cards: {} }); const [tab, setTab] = useState<'service' | 'portfolio'>('service'); const [file, setFile] = useState(''); const [err, setErr] = useState('');
  const load = useCallback(async () => { try { const [r, e] = await Promise.all([api('/admin/site/content'), api('/admin/site/existing')]); setC(r); setReg(e); setSp(r.content.service_pages.data); setPc(r.content.portfolio_cards.data); } catch (x) { setErr((x as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  if (err) return <Alert>{err}</Alert>; if (!c || !reg) return null;
  const files = Object.keys(reg.servicePages); const cur = file && (sp.pages[file] ?? reg.servicePages[file]);
  const setPage = (patch: object) => setSp({ pages: { ...sp.pages, [file]: { ...cur, ...patch } } });
  const dep = c.deployConfigured;
  return (<div className="grid gap-4"><PageHeader title="Existing pages" subtitle="Edit the wording of the 4 existing service pages and the portfolio cards. You can add, remove and reorder the cards on a service page (up to 9). Nothing changes on the website until you publish." />
    <PreviewBar />
    <div className="flex gap-2" role="group" aria-label="Type">{([['service', 'Service pages'], ['portfolio', 'Portfolio cards']] as const).map(([k, t]) => <button key={k} aria-pressed={tab === k} className={`btn min-h-11 flex-1 ${tab === k ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(k)}>{t}</button>)}</div>
    {tab === 'service' && <>
      <Card><Field id="ep-f" label="Page"><select id="ep-f" className="field" value={file} onChange={(e) => setFile(e.target.value)}><option value="">Choose a page…</option>{files.map((f) => <option key={f} value={f}>{f}{sp.pages[f] ? ' (edited)' : ''}</option>)}</select></Field></Card>
      {cur && <Editor k="service_pages" title={`Wording for ${file}`} hint="Fields left as they are keep the page's current wording." data={c.content.service_pages} info={{ draftData: sp }} reload={load} deployConfigured={dep}>
        <div className="grid gap-3">
          {T('ep-e', 'Small label', cur.eyebrow, (v) => setPage({ eyebrow: v }), 40)}{T('ep-h', 'Heading', cur.heading, (v) => setPage({ heading: v }), 120)}{T('ep-l', 'Introduction', cur.lede, (v) => setPage({ lede: v }), 400, true)}
          {cur.cards.map((x: any, i: number) => <div key={i} className="grid gap-2 rounded-xl border border-line p-3"><p className="font-semibold">Card {i + 1}</p>
            {T(`ep-ct${i}`, 'Title', x.title, (v) => setPage({ cards: cur.cards.map((y: any, j: number) => (j === i ? { ...y, title: v } : y)) }), 60)}{T(`ep-cx${i}`, 'Text', x.text, (v) => setPage({ cards: cur.cards.map((y: any, j: number) => (j === i ? { ...y, text: v } : y)) }), 300, true)}
            <div className="flex flex-wrap gap-2"><Btn onClick={() => { const a = [...cur.cards]; if (i > 0) { [a[i - 1], a[i]] = [a[i], a[i - 1]]; setPage({ cards: a }); } }}>Up</Btn><Btn onClick={() => { const a = [...cur.cards]; if (i < a.length - 1) { [a[i + 1], a[i]] = [a[i], a[i + 1]]; setPage({ cards: a }); } }}>Down</Btn>{cur.cards.length > 1 && <Btn onClick={() => setPage({ cards: cur.cards.filter((_: any, j: number) => j !== i) })}>Remove</Btn>}</div></div>)}
          {cur.cards.length < 9 && <Btn onClick={() => setPage({ cards: [...cur.cards, { title: '', text: '' }] })}>Add card</Btn>}
          {T('ep-ch', 'Closing heading', cur.ctaHeading, (v) => setPage({ ctaHeading: v }), 160)}{T('ep-ct', 'Closing text (empty removes it)', cur.ctaText, (v) => setPage({ ctaText: v }), 300, true)}{T('ep-cl', 'Closing button label', cur.ctaLabel, (v) => setPage({ ctaLabel: v }), 30)}
          {sp.pages[file] && <Btn onClick={() => { const rest = { ...sp.pages }; delete rest[file]; setSp({ pages: rest }); }}>Reset this page to its current wording</Btn>}
        </div></Editor>}</>}
    {tab === 'portfolio' && <Editor k="portfolio_cards" title="Portfolio cards" hint="Edit the wording of a card or hide it. Hidden cards are removed from the Portfolio page. Fields are saved only for cards you change." data={c.content.portfolio_cards} info={{ draftData: pc }} reload={load} deployConfigured={dep}>
      <div className="grid gap-4">{reg.portfolioCards.map((b: any) => { const o = pc.cards[b.key] ?? { name: b.name, tag: b.tag, description: b.description, tech: b.tech ?? '', problem: b.problem ?? '', hidden: false }; const set = (patch: object) => setPc({ cards: { ...pc.cards, [b.key]: { ...o, ...patch } } });
        return (<div key={b.key} className="grid gap-2 rounded-xl border border-line p-3"><p className="font-semibold break-words">{b.name}{pc.cards[b.key] ? ' (edited)' : ''}</p>
          {T(`pc-n-${b.key}`, 'Name', o.name, (v) => set({ name: v }), 80)}{T(`pc-t-${b.key}`, 'Label', o.tag, (v) => set({ tag: v }), 80)}{T(`pc-d-${b.key}`, 'Description', o.description, (v) => set({ description: v }), 300, true)}
          {T(`pc-e-${b.key}`, 'Technologies', o.tech, (v) => set({ tech: v }), 200)}{T(`pc-p-${b.key}`, 'Problem solved', o.problem, (v) => set({ problem: v }), 200)}
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={o.hidden} onChange={(e) => set({ hidden: e.target.checked })} />Hide this card</label>
          {pc.cards[b.key] && <Btn onClick={() => { const rest = { ...pc.cards }; delete rest[b.key]; setPc({ cards: rest }); }}>Reset to current wording</Btn>}</div>); })}</div></Editor>}
  </div>);
}
