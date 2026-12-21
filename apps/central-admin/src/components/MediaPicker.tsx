import { useState } from 'react';
import { api } from '../api';

/** Optional: shown only when the image library is turned on. Fills a field with the library path of the chosen image. */
export function MediaPicker({ onPick }: { onPick: (path: string, alt: string) => void }) {
  const [files, setFiles] = useState<any[] | null>(null); const [open, setOpen] = useState(false); const [enabled, setEnabled] = useState<boolean | null>(null); const [err, setErr] = useState('');
  async function toggle() {
    if (open) return void setOpen(false);
    setOpen(true); setErr('');
    try { const s = await api('/admin/media/status'); setEnabled(s.enabled); if (s.enabled) setFiles((await api('/admin/media')).files); } catch (e) { setErr((e as Error).message); }
  }
  return (<div className="grid gap-2"><button type="button" className="btn btn-ghost min-h-11" aria-expanded={open} onClick={toggle}>Choose from the image library</button>
    {open && <div className="grid gap-1 rounded-xl border border-line p-2">
      {err && <p>{err}</p>}{enabled === false && <p>The image library is turned off.</p>}{files?.length === 0 && <p>No images yet. Add some on the Images page.</p>}
      {files?.map((f) => <button type="button" key={f.id} className="min-h-11 rounded-lg px-2 text-left hover:bg-tint" onClick={() => { onPick(f.path, f.alt); setOpen(false); }}>{f.title} <span className="text-sm">({f.filename})</span></button>)}</div>}</div>);
}
