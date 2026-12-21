import { PreviewBar } from '../components/PreviewBar';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import { Alert, Badge, Card, Field, PageHeader } from '../ui';
import { Editor } from './Website';

const Count = ({ v, max }: { v: string; max: number }) => <span className={`text-sm ${v.length > max ? 'text-red-700' : ''}`}>{v.length}/{max}</span>;

export default function Seo() {
  const [c, setC] = useState<any>(null); const [pages, setPages] = useState<any[]>([]); const [w, setW] = useState<any>({ pages: {} }); const [file, setFile] = useState(''); const [err, setErr] = useState(''); const [q, setQ] = useState('');
  const load = useCallback(async () => {
    try { const r = await api('/admin/site/content'); setC(r); setW(r.content.seo.data); setPages((await api('/admin/seo/pages')).pages); } catch (e) { setErr((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (err) return <Alert>{err}</Alert>; if (!c) return null;
  const p = pages.find((x) => x.file === file); const o = w.pages[file] ?? { title: '', description: '', canonical: '', ogImage: '' };
  const setO = (k: string, v: string) => { const next = { ...o, [k]: v }; const empty = !next.title && !next.description && !next.canonical && !next.ogImage; const rest = { ...w.pages }; if (empty) delete rest[file]; else rest[file] = next; setW({ pages: rest }); };
  const warn = pages.filter((x) => x.warnings.length);
  const shown = pages.filter((x) => !q || x.file.includes(q.toLowerCase()) || x.title.toLowerCase().includes(q.toLowerCase()));
  return (<div className="grid gap-4"><PageHeader title="Search settings" subtitle="Titles, descriptions, sharing images and canonical links for the website's existing pages. Blog posts, services and projects have their own search fields. Nothing changes on the website until you publish." />
    <PreviewBar />
    <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Pages</h2>
      <Field id="sq" label="Find a page"><input id="sq" className="field" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      <ul className="max-h-72 divide-y divide-line overflow-auto" aria-label="Pages">{shown.map((x) => <li key={x.file}><button type="button" className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 py-2 text-left" aria-pressed={file === x.file} onClick={() => setFile(x.file)}>
        <span className="break-all"><strong>{x.file}</strong><span className="block text-sm">{x.title}</span></span>
        <span className="flex gap-2">{(w.pages[x.file] || x.overridden) && <Badge tone="green">Edited</Badge>}<Badge tone="grey">{x.indexing}</Badge></span></button></li>)}</ul></Card>
    {p && <Editor k="seo" title={`Settings for ${p.file}`} hint="Leave a field empty to keep the page's current value." data={c.content.seo} info={{ draftData: w }} reload={load} deployConfigured={c.deployConfigured}>
      <div className="grid gap-3">
        <Field id="so-t" label="Title"><input id="so-t" className="field" placeholder={p.title} maxLength={70} value={o.title} onChange={(e) => setO('title', e.target.value)} /></Field><Count v={o.title} max={70} />
        <Field id="so-d" label="Description"><textarea id="so-d" className="field" rows={3} placeholder={p.description} maxLength={170} value={o.description} onChange={(e) => setO('description', e.target.value)} /></Field><Count v={o.description} max={170} />
        <Field id="so-c" label="Canonical link (the preferred address for this page)"><input id="so-c" className="field" placeholder={p.canonical || 'none set'} value={o.canonical} onChange={(e) => setO('canonical', e.target.value)} /></Field>
        <Field id="so-i" label="Sharing image (https link, assets/ file or library image)"><input id="so-i" className="field" placeholder={p.ogImage} value={o.ogImage} onChange={(e) => setO('ogImage', e.target.value)} /></Field>
        <div className="rounded-xl border border-line p-3"><p className="text-sm">Search preview</p><p className="font-semibold break-words">{o.title || p.title}</p><p className="text-sm break-all">https://jdwebstudios.com/{p.file}</p><p className="break-words">{o.description || p.description}</p></div>
        <p className="text-sm"><strong>Search visibility:</strong> {p.indexing}. {p.locked}</p>
        {p.warnings.length > 0 && <ul className="list-disc pl-5 text-sm">{p.warnings.map((x: string) => <li key={x}>{x}</li>)}</ul>}
      </div></Editor>}
    <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">Sitemap status</h2>
      <p>{pages.filter((x) => x.inSitemap).length} of {pages.length} pages are in the sitemap. New blog posts, services and case studies are added to it automatically when the website is rebuilt. The sitemap and robots.txt cannot be edited here.</p>
      {warn.length === 0 ? <p>No problems found.</p> : <ul className="list-disc pl-5 text-sm">{warn.map((x) => <li key={x.file} className="break-all"><strong>{x.file}</strong>: {x.warnings.join(' ')}</li>)}</ul>}
      <p className="text-sm">Based on the website's pages when this list was last generated. It is not a live check of the website.</p></Card>
  </div>);
}
