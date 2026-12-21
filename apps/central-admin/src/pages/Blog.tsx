import { PreviewBar } from '../components/PreviewBar';
import { MediaPicker } from '../components/MediaPicker';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fmtDate, label } from '../api';
import { Alert, Badge, Card, Field, PageHeader } from '../ui';

const EMPTY = { aiAssisted: false, title: '', slug: '', excerpt: '', body: '', category: 'General', tags: '', author: 'JD Web Studios', featuredImage: '', featuredAlt: '', seoTitle: '', seoDescription: '' };
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
const Btn = ({ children, ...p }: any) => <button type="button" className={`btn min-h-11 ${p.primary ? 'btn-primary' : 'btn-ghost'}`} {...p}>{children}</button>;
const Count = ({ v, max }: { v: string; max: number }) => <span className={`text-sm ${v.length > max ? 'text-red-700' : ''}`}>{v.length}/{max}</span>;

function Editor({ id, onDone }: { id: number | null; onDone: () => void }) {
  const [f, setF] = useState<any>(EMPTY); const [meta, setMeta] = useState<any>(null); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [preview, setPreview] = useState<string | null>(null); const [when, setWhen] = useState(''); const ta = useRef<HTMLTextAreaElement>(null); const [touchedSlug, setTouchedSlug] = useState(false);
  const [ai, setAi] = useState({ task: 'ideas', text: '' }); const [aiOut, setAiOut] = useState(''); const [aiBusy, setAiBusy] = useState(false); const [confirmAi, setConfirmAi] = useState(false);
  const load = useCallback(async () => { if (id) { const p = await api(`/admin/blog/${id}`); setMeta(p); setF({ ...p, tags: p.tags.join(', ') }); setTouchedSlug(true); } }, [id]);
  useEffect(() => { void load().catch((e) => setErr(e.message)); }, [load]);
  const set = (k: string, v: string) => setF((x: any) => ({ ...x, [k]: v, ...(k === 'title' && !touchedSlug && !meta?.isLive ? { slug: slugify(v) } : {}) }));
  const payload = () => ({ ...f, tags: String(f.tags).split(',').map((t) => t.trim()).filter(Boolean) });
  async function save(): Promise<number | null> {
    setErr(''); setMsg('');
    try { if (id) { await api(`/admin/blog/${id}`, { method: 'PUT', body: payload() }); return id; } const r = await api('/admin/blog', { method: 'POST', body: payload() }); return r.id; } catch (x) { setErr((x as Error).message); return null; }
  }
  const act = async (path: string, body: object, ok: (r: any) => string) => { const pid = await save(); if (!pid) return; try { const r = await api(`/admin/blog/${pid}${path}`, { method: 'POST', body: { ...body, confirmAi } }); setMsg(ok(r)); if (!id) onDone(); else await load(); } catch (x) { setErr((x as Error).message); } };
  const wrap = (a: string, b = a, sample = 'text') => { const t = ta.current; if (!t) return; const s = t.selectionStart, e = t.selectionEnd; const sel = f.body.slice(s, e) || sample; set('body', f.body.slice(0, s) + a + sel + b + f.body.slice(e)); };
  const line = (prefix: string) => set('body', `${f.body}${f.body && !f.body.endsWith('\n') ? '\n' : ''}${prefix}`);
  async function askAi() {
    setErr(''); setAiBusy(true); setAiOut('');
    try { setAiOut((await api('/admin/blog/ai', { method: 'POST', body: ai })).text); } catch (x) { setErr((x as Error).message); } finally { setAiBusy(false); }
  }
  const useAi = (mode: 'append' | 'replace' | 'seo') => {
    if (mode === 'seo') { const g = (k: string) => aiOut.match(new RegExp(`${k}:\\s*(.+)`, 'i'))?.[1]?.trim() ?? ''; setF((x: any) => ({ ...x, aiAssisted: true, seoTitle: g('Title') || x.seoTitle, seoDescription: g('Description') || x.seoDescription, excerpt: g('Excerpt') || x.excerpt })); }
    else setF((x: any) => ({ ...x, aiAssisted: true, body: mode === 'append' ? `${x.body}${x.body ? '\n\n' : ''}${aiOut}` : aiOut }));
    setMsg('Added to the post as a draft. Read it through and edit it before publishing.');
  };
  const deployMsg = (d: string) => d === 'sent' ? 'The website will update in about 1 to 2 minutes.' : d === 'not_configured' ? 'It is live in JD Central; the website rebuild is not connected yet, so it will appear at the next website deploy.' : 'The website rebuild could not be started. Deploy the website to apply it.';
  return (<div className="grid gap-4"><PageHeader title={id ? 'Edit post' : 'New post'} subtitle="Edits stay private until you publish. A post that is live keeps its address." />
    {err && <Alert>{err}</Alert>}{msg && <p role="status">{msg}</p>}
    {meta && <p>Status: <Badge tone={meta.status === 'published' ? 'green' : 'grey'}>{label(meta.status)}</Badge>{meta.status === 'scheduled' && meta.publishAt ? ` for ${fmtDate(meta.publishAt)}` : ''}{meta.isLive && meta.status === 'published' ? ' · changes below are not live until you publish again' : ''}</p>}
    <Card className="grid gap-3">
      <Field id="bt" label="Title"><input id="bt" className="field" value={f.title} maxLength={150} onChange={(e) => set('title', e.target.value)} /></Field>
      <Field id="bs" label={meta?.isLive ? 'Address (locked while live)' : 'Address'}><input id="bs" className="field" value={f.slug} disabled={!!meta?.isLive} onChange={(e) => { setTouchedSlug(true); set('slug', slugify(e.target.value)); }} /></Field>
      <p className="text-sm break-all">Web address: blog-{f.slug || '…'}.html</p>
      <Field id="be" label="Excerpt (shown on the blog list)"><textarea id="be" className="field" rows={2} maxLength={300} value={f.excerpt} onChange={(e) => set('excerpt', e.target.value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="bc" label="Category"><input id="bc" className="field" maxLength={40} value={f.category} onChange={(e) => set('category', e.target.value)} /></Field>
        <Field id="ba" label="Author"><input id="ba" className="field" maxLength={80} value={f.author} onChange={(e) => set('author', e.target.value)} /></Field></div>
      <Field id="bg" label="Tags (separated by commas)"><input id="bg" className="field" value={f.tags} onChange={(e) => set('tags', e.target.value)} /></Field>
    </Card>
    <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Text</h2>
      <div className="flex flex-wrap gap-2" role="toolbar" aria-label="Formatting">
        <Btn onClick={() => line('## Heading')}>Heading</Btn><Btn onClick={() => wrap('**')}>Bold</Btn><Btn onClick={() => wrap('*')}>Italic</Btn><Btn onClick={() => wrap('[', '](https://)', 'link text')}>Link</Btn>
        <Btn onClick={() => line('- item\n- item')}>List</Btn><Btn onClick={() => line('| Column | Column |\n|---|---|\n| Cell | Cell |')}>Table</Btn><Btn onClick={() => line('![Describe the image](https://)')}>Image</Btn></div>
      <textarea ref={ta} aria-label="Post text" className="field font-mono" rows={16} value={f.body} onChange={(e) => set('body', e.target.value)} />
      <Btn onClick={async () => setPreview(preview === null ? (await api('/admin/blog/preview', { method: 'POST', body: { body: f.body } })).html : null)}>{preview === null ? 'Preview' : 'Hide preview'}</Btn>
      {preview !== null && <div className="article-body rounded-xl border border-line p-3" dangerouslySetInnerHTML={{ __html: preview }} />}
    </Card>
    <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Writing assistant (optional)</h2>
      <p className="text-sm">Suggests text only. Nothing it writes is saved or published until you add it, read it and approve the post.</p>
      <Field id="at" label="What do you need?"><select id="at" className="field" value={ai.task} onChange={(e) => setAi({ ...ai, task: e.target.value })}>
        {[['ideas', 'Post ideas (type a topic)'], ['outline', 'An outline (type a topic)'], ['draft', 'A first draft (type a topic or outline)'], ['edit', 'Improve my writing (paste text)'], ['seo', 'Search title and description (paste the post)']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></Field>
      <Field id="ax" label="Topic or text"><textarea id="ax" className="field" rows={4} maxLength={12000} value={ai.text} onChange={(e) => setAi({ ...ai, text: e.target.value })} /></Field>
      <div className="flex flex-wrap gap-2"><Btn disabled={aiBusy || ai.text.trim().length < 3} onClick={askAi}>{aiBusy ? 'Thinking…' : 'Ask'}</Btn>
        <Btn disabled={!f.body.trim()} onClick={() => setAi({ task: ai.task, text: f.body })}>Use my post text</Btn></div>
      {aiOut && <div className="grid gap-2"><pre className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-line p-3">{aiOut}</pre>
        <div className="flex flex-wrap gap-2">{ai.task === 'seo' ? <Btn onClick={() => useAi('seo')}>Use for search fields and excerpt</Btn> : <><Btn onClick={() => useAi('append')}>Add to end of post</Btn><Btn onClick={() => useAi('replace')}>Replace post text</Btn></>}
          <Btn onClick={() => navigator.clipboard?.writeText(aiOut)}>Copy</Btn></div></div>}
    </Card>
    <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">Image and search</h2>
      <Field id="bi" label="Featured image (https link, assets/ file or library image)"><input id="bi" className="field" value={f.featuredImage} onChange={(e) => set('featuredImage', e.target.value)} /></Field>
      <MediaPicker onPick={(p, alt) => { set('featuredImage', p); if (!f.featuredAlt && alt) set('featuredAlt', alt); }} />
      <Field id="bia" label="Image description (alt text)"><input id="bia" className="field" maxLength={150} value={f.featuredAlt} onChange={(e) => set('featuredAlt', e.target.value)} /></Field>
      <Field id="bst" label="Search title (optional)"><input id="bst" className="field" value={f.seoTitle} onChange={(e) => set('seoTitle', e.target.value)} /></Field><Count v={f.seoTitle} max={70} />
      <Field id="bsd" label="Search description (optional)"><textarea id="bsd" className="field" rows={2} value={f.seoDescription} onChange={(e) => set('seoDescription', e.target.value)} /></Field><Count v={f.seoDescription} max={170} />
      <p className="text-sm">Search preview: <strong>{f.seoTitle || `${f.title || 'Title'} | JD Web Studios`}</strong><br />{f.seoDescription || f.excerpt}</p></Card>
    <Card className="grid gap-3">
      {(f.aiAssisted || meta?.aiAssisted) && <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={confirmAi} onChange={(e) => setConfirmAi(e.target.checked)} />This post used AI suggestions. I have read it and checked its facts.</label>}
      <div className="flex flex-wrap gap-2">
      <Btn onClick={async () => { const pid = await save(); if (pid) { setMsg('Saved. Nothing has changed on the website.'); if (!id) onDone(); else await load(); } }}>Save draft</Btn>
      <Btn primary onClick={() => act('/publish', {}, (r) => `Published. ${deployMsg(r.deploy)}`)}>Publish now</Btn>
      {meta?.isLive && <Btn onClick={() => act('/unpublish', {}, (r) => `Taken down. ${deployMsg(r.deploy)}`)}>Unpublish</Btn>}
      {id && <Btn onClick={() => act('/unpublish', { archive: true }, (r) => `Archived. ${deployMsg(r.deploy)}`)}>Archive</Btn>}
      <Btn onClick={onDone}>Back to list</Btn></div>
      <div className="grid gap-2 sm:flex sm:items-end"><Field id="bw" label="Or schedule for"><input id="bw" type="datetime-local" className="field" value={when} onChange={(e) => setWhen(e.target.value)} /></Field>
        <Btn disabled={!when} onClick={() => act('/publish', { publishAt: new Date(when).toISOString() }, () => 'Scheduled. The website updates at that time if the API is running.')}>Schedule</Btn></div></Card>
  </div>);
}

export default function Blog() {
  const [editing, setEditing] = useState<number | 'new' | null>(null); const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [q, setQ] = useState(''); const [status, setStatus] = useState(''); const [cat, setCat] = useState('');
  const load = useCallback(() => api(`/admin/blog?q=${encodeURIComponent(q)}&status=${status}&category=${encodeURIComponent(cat)}`).then(setD).catch((e) => setErr(e.message)), [q, status, cat]);
  useEffect(() => { if (editing === null) void load(); }, [load, editing]);
  if (editing !== null) return <Editor id={editing === 'new' ? null : editing} onDone={() => setEditing(null)} />;
  return (<div className="grid gap-4"><PageHeader title="Blog" subtitle="Posts you write here are added to the website's blog. The four older articles are page files and are not listed here." />
    <PreviewBar />
    {err && <Alert>{err}</Alert>}
    <Card className="grid gap-3 sm:grid-cols-4"><Field id="fq" label="Search"><input id="fq" className="field" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      <Field id="fs" label="Status"><select id="fs" className="field" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{['draft', 'scheduled', 'published', 'archived'].map((s) => <option key={s} value={s}>{label(s)}</option>)}</select></Field>
      <Field id="fc" label="Category"><select id="fc" className="field" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All</option>{d?.categories.map((c: string) => <option key={c}>{c}</option>)}</select></Field>
      <div className="flex items-end"><Btn primary className="w-full" onClick={() => setEditing('new')}>New post</Btn></div></Card>
    {d && <Card>{d.posts.length === 0 ? <p>No posts yet.</p> : <ul className="divide-y divide-line">{d.posts.map((p: any) => <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
      <span className="break-words"><strong>{p.title}</strong><span className="block text-sm">{p.category} · {fmtDate(p.updatedAt)}</span></span>
      <span className="flex items-center gap-2"><Badge tone={p.status === 'published' ? 'green' : 'grey'}>{label(p.status)}</Badge><Btn onClick={() => setEditing(p.id)}>Edit</Btn></span></li>)}</ul>}</Card>}
  </div>);
}
