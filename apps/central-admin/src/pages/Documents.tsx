import { useEffect, useState, type FormEvent } from 'react';
import { api, apiUrl, ApiError, downloadFile, fmtDateTime, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, Spinner, clientLabel, useClients } from '../ui';

const CATS = ['company', 'policy', 'contract', 'proposal', 'client', 'project', 'financial', 'technical', 'hr', 'other'];
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

async function send(path: string, file: File) {
  const res = await fetch(apiUrl(path), { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/octet-stream' }, body: file });
  const d = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(d.error ?? 'Could not upload the file.', res.status, d.fields ?? {}, d);
  return d;
}

function Upload({ onDone, allowed, max }: { onDone: () => void; allowed: string[]; max: number }) {
  const clients = useClients();
  const [f, setF] = useState({ title: '', category: 'company', access: 'staff', clientId: '', description: '' }); const [file, setFile] = useState<File | null>(null);
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr('');
    if (!file) return setErr('Choose a file.'); if (file.size > max) return setErr(`That file is larger than ${size(max)}.`);
    setBusy(true);
    try { const q = new URLSearchParams({ title: f.title, category: f.category, access: f.access, filename: file.name, ...(f.clientId ? { clientId: f.clientId } : {}), ...(f.description ? { description: f.description } : {}) });
      await send(`/admin/documents?${q}`, file); setF({ ...f, title: '', description: '' }); setFile(null); onDone(); }
    catch (x) { setErr(x instanceof ApiError ? x.message : 'Could not upload the file.'); }
    setBusy(false);
  };
  return (
    <Card><h2 className="text-xl font-bold text-plum mb-3">Add a document</h2>
      <form onSubmit={submit} className="grid gap-3" aria-label="Add a document">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="dtitle" label="Title"><input id="dtitle" className="field" required minLength={2} maxLength={150} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
          <Field id="dcat" label="Category"><select id="dcat" className="field" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CATS.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field>
          <Field id="dacc" label="Who can see it"><select id="dacc" className="field" value={f.access} onChange={(e) => setF({ ...f, access: e.target.value })}><option value="staff">All staff</option><option value="restricted">Founder and document managers only</option></select></Field>
          <Field id="dcli" label="Client (optional)"><select id="dcli" className="field" value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })}><option value="">None</option>{clients.map((c) => <option key={c.id} value={c.id}>{clientLabel(c)}</option>)}</select></Field>
        </div>
        <Field id="ddesc" label="Notes (optional)"><textarea id="ddesc" className="field" rows={2} maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field id="dfile" label={`File (up to ${size(max)})`}><input id="dfile" type="file" className="field" accept={allowed.map((a) => `.${a}`).join(',')} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
        <p className="text-sm">Allowed: {allowed.join(', ')}. Files are checked on the server before they are saved.</p>
        {err && <Alert>{err}</Alert>}<div><button className="btn btn-primary" disabled={busy}>{busy ? 'Uploading…' : 'Upload'}</button></div>
      </form></Card>
  );
}

function Detail({ id, canManage, onChange, onClose }: { id: number; canManage: boolean; onChange: () => void; onClose: () => void }) {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const load = () => api(`/admin/documents/${id}`).then(setD).catch((e) => setErr(e instanceof ApiError ? e.message : 'Could not load the document.'));
  useEffect(() => { setD(null); load(); }, [id]);
  const run = async (fn: () => Promise<unknown>) => { setBusy(true); setErr(''); try { await fn(); await load(); onChange(); } catch (x) { setErr(x instanceof ApiError ? x.message : 'Something went wrong.'); } setBusy(false); };
  const dl = (v?: number) => downloadFile(`/admin/documents/${id}/download${v ? `?version=${v}` : ''}`, 'document').catch((x) => setErr(x instanceof ApiError ? x.message : 'Could not download.'));
  if (!d) return err ? <Alert>{err}</Alert> : <Spinner />;
  const doc = d.document;
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="text-xl font-bold text-plum break-words">{doc.title}</h2><button className="btn btn-ghost text-plum" onClick={onClose}>Close</button></div>
      <p className="flex flex-wrap gap-2 my-2"><Badge>{label(doc.category)}</Badge><Badge tone={doc.access === 'restricted' ? 'red' : 'grey'}>{doc.access === 'restricted' ? 'Restricted' : 'All staff'}</Badge>{doc.isArchived && <Badge tone="grey">Archived</Badge>}{doc.clientName && <Badge tone="grey">{doc.clientName}</Badge>}</p>
      {doc.description && <p className="break-words">{doc.description}</p>}
      <div className="flex flex-wrap gap-2 my-3"><button className="btn btn-primary" onClick={() => dl()}>Download latest (v{doc.currentVersion})</button>
        {canManage && <button className="btn btn-ghost text-plum" disabled={busy} onClick={() => run(() => api(`/admin/documents/${id}`, { method: 'PATCH', body: { isArchived: !doc.isArchived } }))}>{doc.isArchived ? 'Restore' : 'Archive'}</button>}
        {canManage && <button className="btn btn-ghost text-plum" disabled={busy} onClick={() => run(() => api(`/admin/documents/${id}`, { method: 'PATCH', body: { access: doc.access === 'restricted' ? 'staff' : 'restricted' } }))}>{doc.access === 'restricted' ? 'Open to all staff' : 'Restrict access'}</button>}</div>
      {canManage && <Field id="dnewv" label="Upload a new version"><input id="dnewv" type="file" className="field" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) run(() => send(`/admin/documents/${id}/versions?filename=${encodeURIComponent(f.name)}`, f)); }} /></Field>}
      {err && <div className="mt-2"><Alert>{err}</Alert></div>}
      <h3 className="font-bold mt-4 mb-1">Versions</h3>
      <ul className="divide-y divide-plum-100" aria-label="Versions">{d.versions.map((v: any) => (
        <li key={v.version} className="py-2 flex flex-wrap items-center justify-between gap-2"><span className="break-words">v{v.version} · {v.filename} · {size(v.sizeBytes)}<br /><span className="text-sm">{fmtDateTime(v.uploadedAt)}{v.uploadedBy ? ` · ${v.uploadedBy}` : ''}</span></span>
          <button className="btn btn-ghost text-plum" onClick={() => dl(v.version)}>Download</button></li>))}</ul>
    </Card>
  );
}

export default function Documents() {
  const { can } = useAuth(); const canManage = can('documents.manage');
  const [data, setData] = useState<any>(null); const [err, setErr] = useState(''); const [cat, setCat] = useState(''); const [q, setQ] = useState(''); const [archived, setArchived] = useState(false); const [open, setOpen] = useState<number | null>(null);
  const load = () => { const qs = new URLSearchParams({ archived: String(archived), ...(cat ? { category: cat } : {}), ...(q ? { q } : {}) }); api(`/admin/documents?${qs}`).then(setData).catch((e) => setErr(e instanceof ApiError ? e.message : 'Could not load documents.')); };
  useEffect(() => { load(); }, [cat, archived]);
  if (err) return <Alert>{err}</Alert>; if (!data) return <Spinner />;
  return (
    <div className="grid gap-4">
      <div><h1 className="text-3xl font-bold text-plum">Documents</h1><p>Company, client and project files, with version history. Documents are archived, never deleted.</p></div>
      {canManage && <Upload allowed={data.allowedTypes} max={data.maxBytes} onDone={load} />}
      {canManage && data.storageUsedBytes != null && <p className="text-sm">Storage used: {size(data.storageUsedBytes)} of {size(data.storageCapBytes)}.</p>}
      <Card>
        <form className="grid gap-3 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); load(); }} aria-label="Find documents">
          <Field id="fq" label="Search"><input id="fq" className="field" value={q} onChange={(e) => setQ(e.target.value)} placeholder="title or notes" /></Field>
          <Field id="fcat" label="Category"><select id="fcat" className="field" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">All</option>{CATS.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></Field>
          <div className="flex flex-wrap items-end gap-2"><button className="btn btn-primary">Search</button><label className="flex items-center gap-2 min-h-11"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} /> Archived</label></div>
        </form>
      </Card>
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <Card>{data.documents.length === 0 ? <p>No documents{cat || q ? ' match these filters' : ' yet'}.</p> : (
          <ul className="divide-y divide-plum-100" aria-label="Documents">{data.documents.map((d: any) => (
            <li key={d.id}><button className="w-full text-left py-3 min-h-11" onClick={() => setOpen(d.id)} aria-pressed={open === d.id}>
              <span className="font-semibold break-words block">{d.title}</span>
              <span className="text-sm break-words block">{label(d.category)}{d.access === 'restricted' ? ' · Restricted' : ''}{d.clientName ? ` · ${d.clientName}` : ''} · v{d.currentVersion} · {size(d.sizeBytes)} · {fmtDateTime(d.updatedAt)}</span></button></li>))}</ul>)}</Card>
        {open != null && <Detail id={open} canManage={canManage} onChange={load} onClose={() => setOpen(null)} />}
      </div>
    </div>
  );
}
