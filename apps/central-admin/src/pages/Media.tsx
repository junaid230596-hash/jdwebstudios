import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, apiUrl, ApiError } from '../api';
import { Alert, Card, Field, PageHeader } from '../ui';

const mb = (n: number) => `${(n / 1_000_000).toFixed(1)} MB`;
const Btn = ({ children, primary, ...p }: any) => <button type="button" className={`btn min-h-11 ${primary ? 'btn-primary' : 'btn-ghost'}`} {...p}>{children}</button>;
async function send(path: string, file: File) {
  const res = await fetch(apiUrl(path), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
  const d = await res.json().catch(() => ({})); if (!res.ok) throw new ApiError(d.error ?? 'Could not upload the image.', res.status, {}, d); return d;
}

export default function Media() {
  const [st, setSt] = useState<any>(null); const [files, setFiles] = useState<any[]>([]); const [folders, setFolders] = useState<string[]>([]); const [err, setErr] = useState(''); const [msg, setMsg] = useState('');
  const [q, setQ] = useState(''); const [folder, setFolder] = useState(''); const [prev, setPrev] = useState<Record<number, string>>({}); const [edit, setEdit] = useState<any>(null);
  const load = useCallback(async () => { try { const s = await api('/admin/media/status'); setSt(s); if (s.enabled) { const r = await api(`/admin/media?q=${encodeURIComponent(q)}&folder=${encodeURIComponent(folder)}`); setFiles(r.files); setFolders(r.folders); } } catch (e) { setErr((e as Error).message); } }, [q, folder]);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>, ok = '') => { setErr(''); setMsg(''); try { await fn(); setMsg(ok); await load(); } catch (x) { setErr((x as Error).message); } };
  async function upload(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget); const file = f.get('file') as File; if (!file?.size) return setErr('Choose an image first.');
    const qs = `name=${encodeURIComponent(String(f.get('name') || file.name))}&alt=${encodeURIComponent(String(f.get('alt')))}&folder=${encodeURIComponent(String(f.get('folder')))}`;
    await run(() => send(`/admin/media/upload?${qs}`, file), 'Uploaded.'); (e.target as HTMLFormElement).reset();
  }
  if (err && !st) return <Alert>{err}</Alert>; if (!st) return null;
  if (!st.enabled) return (<div className="grid gap-4"><PageHeader title="Images" subtitle="An optional image library." /><Card><p>The image library is turned off. You can still use image links (https) or files already on the site in blog posts, services and projects.</p><p className="mt-2">To turn it on, set <code>MEDIA_LIBRARY_ENABLED=1</code> on the API host and redeploy it.</p></Card></div>);
  return (<div className="grid gap-4"><PageHeader title="Images" subtitle={`PNG, JPEG, GIF or WebP, up to 1 MB each. Using ${mb(st.usedBytes)} of ${mb(st.maxBytes)}. Images are copied into the website when it is rebuilt.`} />
    {err && <Alert>{err}</Alert>}{msg && <p role="status">{msg}</p>}
    <Card><form className="grid gap-3" onSubmit={upload}>
      <Field id="mf" label="Image"><input id="mf" name="file" type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="field" required /></Field>
      <Field id="mn" label="Name"><input id="mn" name="name" className="field" maxLength={80} /></Field>
      <Field id="ma" label="Description (alt text)"><input id="ma" name="alt" className="field" maxLength={150} /></Field>
      <Field id="mo" label="Folder (optional)"><input id="mo" name="folder" className="field" maxLength={30} /></Field>
      <button className="btn btn-primary">Upload</button></form></Card>
    <Card className="grid gap-3 sm:grid-cols-2"><Field id="mq" label="Search"><input id="mq" className="field" value={q} onChange={(e) => setQ(e.target.value)} /></Field>
      <Field id="mfo" label="Folder"><select id="mfo" className="field" value={folder} onChange={(e) => setFolder(e.target.value)}><option value="">All</option>{folders.map((x) => <option key={x}>{x}</option>)}</select></Field></Card>
    <Card>{files.length === 0 ? <p>No images yet.</p> : <ul className="divide-y divide-line">{files.map((m) => <li key={m.id} className="grid gap-2 py-3">
      <span className="break-words"><strong>{m.title}</strong> <span className="text-sm">· {m.filename} · {mb(m.size)}{m.folder ? ` · ${m.folder}` : ''}</span></span>
      <span className="text-sm">{m.usedIn.length ? `Used in: ${m.usedIn.join(', ')}` : 'Not used anywhere'}</span>
      {prev[m.id] && <img src={prev[m.id]} alt={m.alt || m.title} className="max-h-48 max-w-full rounded-lg" />}
      {edit?.id === m.id && <div className="grid gap-2"><input aria-label="Name" className="field" value={edit.title} maxLength={80} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /><input aria-label="Alt text" className="field" value={edit.alt} maxLength={150} onChange={(e) => setEdit({ ...edit, alt: e.target.value })} /><input aria-label="Folder" className="field" value={edit.folder} maxLength={30} onChange={(e) => setEdit({ ...edit, folder: e.target.value })} />
        <Btn primary onClick={() => run(async () => { await api(`/admin/media/${m.id}`, { method: 'PATCH', body: { title: edit.title, alt: edit.alt, folder: edit.folder } }); setEdit(null); }, 'Saved.')}>Save details</Btn></div>}
      <span className="flex flex-wrap gap-2"><Btn onClick={() => run(async () => setPrev({ ...prev, [m.id]: (await api(`/admin/media/${m.id}/preview`)).dataUrl }))}>Preview</Btn><Btn onClick={() => setEdit({ id: m.id, title: m.title, alt: m.alt, folder: m.folder })}>Edit details</Btn>
        <label className="btn btn-ghost inline-flex min-h-11 cursor-pointer items-center">Replace file<input type="file" className="sr-only" accept="image/png,image/jpeg,image/gif,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) void run(() => send(`/admin/media/${m.id}/replace`, f), 'Replaced. Pages update at the next website build.'); e.target.value = ''; }} /></label>
        <Btn onClick={() => navigator.clipboard?.writeText(m.path)}>Copy path</Btn><Btn onClick={() => run(() => api(`/admin/media/${m.id}`, { method: 'DELETE' }), 'Deleted.')}>Delete</Btn></span></li>)}</ul>}</Card>
  </div>);
}
