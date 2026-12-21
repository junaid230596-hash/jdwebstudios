import { PreviewBar } from '../components/PreviewBar';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Alert, Card, Field, PageHeader } from '../ui';
import { Editor } from './Website';

const NAMES: Record<string, string> = { intro: 'Trust badges', problems: 'Common problems', services: 'What we do', work: 'Recent work', why: 'Why JD Web Studios', process: 'How it works', tech: 'Technology', promise: 'The promise', pricing: 'Pricing', faq: 'Quick answers', testimonials: 'Client testimonials', cta: 'Closing call to action' };
const move = <T,>(a: T[], i: number, d: number) => { const b = [...a]; const j = i + d; if (j < 0 || j >= b.length) return b; [b[i], b[j]] = [b[j], b[i]]; return b; };
const Btn = ({ children, ...p }: any) => <button type="button" className="btn btn-ghost min-h-11" {...p}>{children}</button>;

export default function Homepage() {
  const [c, setC] = useState<any>(null); const [w, setW] = useState<any>(null); const [err, setErr] = useState('');
  const load = useCallback(async () => { try { const r = await api('/admin/site/content'); setC(r); setW(r.content.homepage.data); } catch (e) { setErr((e as Error).message); } }, []);
  useEffect(() => { void load(); }, [load]);
  if (err) return <Alert>{err}</Alert>; if (!c || !w) return null;
  const T = (id: string, lab: string, v: string, on: (v: string) => void, max: number, area = false) => <Field id={id} label={lab}>{area ? <textarea id={id} className="field" rows={3} maxLength={max} value={v} onChange={(e) => on(e.target.value)} /> : <input id={id} className="field" maxLength={max} value={v} onChange={(e) => on(e.target.value)} />}</Field>;
  const setH = (k: string, v: string) => setW({ ...w, hero: { ...w.hero, [k]: v } });
  const setS = (i: number, patch: object) => setW({ ...w, sections: w.sections.map((s: any, j: number) => (j === i ? { ...s, ...patch } : s)) });
  const setC2 = (k: string, v: string) => setW({ ...w, cta: { ...w.cta, [k]: v } });
  return (<div className="grid gap-4"><PageHeader title="Home page" subtitle="Edit the top banner and closing call to action, rename section headings, and show, hide or reorder sections. Nothing changes on the website until you publish." />
    <PreviewBar />
    <Editor k="homepage" title="Home page" hint="The top banner always stays first. A hidden section is removed from the page. Check the live page after publishing; you can restore the previous version from History." data={c.content.homepage} info={{ draftData: w }} reload={load} deployConfigured={c.deployConfigured}>
      <div className="grid gap-4">
        <div className="grid gap-3 rounded-xl border border-line p-3"><h3 className="font-bold text-heading">Top banner</h3>
          {T('h-e', 'Small label', w.hero.eyebrow, (v) => setH('eyebrow', v), 60)}{T('h-h', 'Heading', w.hero.heading, (v) => setH('heading', v), 160)}{T('h-l', 'Introduction', w.hero.lede, (v) => setH('lede', v), 400, true)}
          {T('h-pl', 'Main button label', w.hero.primaryLabel, (v) => setH('primaryLabel', v), 30)}{T('h-ph', 'Main button link', w.hero.primaryHref, (v) => setH('primaryHref', v), 300)}
          {T('h-sl', 'Second button label (empty hides it)', w.hero.secondaryLabel, (v) => setH('secondaryLabel', v), 30)}{T('h-sh', 'Second button link', w.hero.secondaryHref, (v) => setH('secondaryHref', v), 300)}</div>
        <h3 className="font-bold text-heading">Sections, in page order</h3>
        {w.sections.map((s: any, i: number) => <div key={s.id} className="grid gap-2 rounded-xl border border-line p-3">
          <label className="flex min-h-11 items-center gap-2 font-semibold"><input type="checkbox" checked={s.enabled} onChange={(e) => setS(i, { enabled: e.target.checked })} />{NAMES[s.id]} {!s.enabled && <span className="text-sm font-normal">(hidden)</span>}</label>
          {!['intro', 'cta', 'testimonials'].includes(s.id) && T(`s-e${i}`, 'Small label (empty keeps the current one)', s.eyebrow, (v) => setS(i, { eyebrow: v }), 60)}
          {!['intro', 'cta'].includes(s.id) && T(`s-h${i}`, 'Heading (empty keeps the current one)', s.heading, (v) => setS(i, { heading: v }), 160)}
          {s.id === 'cta' && <div className="grid gap-2">{T('c-h', 'Heading', w.cta.heading, (v) => setC2('heading', v), 160)}{T('c-t', 'Text (empty removes it)', w.cta.text, (v) => setC2('text', v), 300, true)}{T('c-l', 'Button label', w.cta.label, (v) => setC2('label', v), 30)}{T('c-r', 'Button link', w.cta.href, (v) => setC2('href', v), 300)}</div>}
          <div className="flex gap-2"><Btn onClick={() => setW({ ...w, sections: move(w.sections, i, -1) })}>Up</Btn><Btn onClick={() => setW({ ...w, sections: move(w.sections, i, 1) })}>Down</Btn></div></div>)}
        <Card><h3 className="font-bold text-heading">Order preview</h3><ol className="list-decimal pl-5"><li>Top banner</li>{w.sections.filter((s: any) => s.enabled).map((s: any) => <li key={s.id}>{NAMES[s.id]}</li>)}</ol></Card>
      </div></Editor>
  </div>);
}
