import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, downloadFile } from '../api';
import { Alert, Card, Field, PageHeader } from '../ui';

export default function People() {
  const [people, setPeople] = useState<any[]>([]); const [id, setId] = useState(''); const [month, setMonth] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7));
  const [d, setD] = useState<any>(null); const [hr, setHr] = useState<any[]>([]); const [err, setErr] = useState('');
  useEffect(() => { api('/admin/people').then((r) => setPeople(r.people)).catch((e) => setErr(e.message)); api('/admin/people/hr-documents').then((r) => setHr(r.documents)).catch(() => setHr([])); }, []);
  const load = useCallback(() => { if (!id) { setD(null); return Promise.resolve(); } return api(`/admin/people/${id}/file?month=${month}`).then(setD).catch((e) => setErr(e.message)); }, [id, month]);
  useEffect(() => { void load(); }, [load]);
  const run = async (fn: () => Promise<unknown>) => { setErr(''); try { await fn(); await load(); } catch (x) { setErr((x as Error).message); } };
  const saveReview = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = new FormData(e.currentTarget); return run(() => api(`/admin/people/${id}/review`, { method: 'PUT', body: { month, rating: String(f.get('rating')), notes: String(f.get('notes')) } })); };
  const s = d?.stats;
  return (<div className="grid gap-4"><PageHeader title="People" subtitle="A manager's file on each person: monthly review, work figures and HR documents. Visible to managers only." />
    {err && <Alert>{err}</Alert>}
    <Card className="grid gap-3 sm:grid-cols-2">
      <Field id="pperson" label="Person"><select id="pperson" className="field" value={id} onChange={(e) => setId(e.target.value)}><option value="">Choose…</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
      <Field id="pmonth" label="Month"><input id="pmonth" type="month" className="field" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field></Card>
    {d && <>
      <Card className="grid gap-2"><h2 className="text-xl font-bold text-heading">{d.name}: work this month</h2>
        <p>Days present: <strong>{d.daysWorked}</strong>{s ? <> · Tasks finished: <strong>{s.done}</strong> ({s.onTime} on time) · Overdue open tasks: <strong>{s.overdue}</strong></> : ' · Task figures need a linked login.'}</p>
        <p className="text-sm">Counted from attendance and tasks. They are context for a review, not a score.</p></Card>
      <Card><h2 className="mb-3 text-xl font-bold text-heading">Review for {d.month}</h2>
        <form key={`${id}-${d.month}-${d.review?.rating}`} className="grid gap-3" onSubmit={saveReview}>
          <Field id="rating" label="Rating (1 to 5)"><select id="rating" name="rating" className="field" defaultValue={d.review?.rating ?? 3}>{[1, 2, 3, 4, 5].map((n) => <option key={n}>{n}</option>)}</select></Field>
          <Field id="notes" label="Notes"><textarea id="notes" name="notes" className="field" rows={4} maxLength={1500} defaultValue={d.review?.notes ?? ''} /></Field>
          <button className="btn btn-primary">{d.review ? 'Update review' : 'Save review'}</button></form></Card>
      <Card className="grid gap-3"><h2 className="text-xl font-bold text-heading">HR documents</h2>
        {d.docs.length === 0 ? <p>No documents linked.</p> : <ul className="divide-y divide-line">{d.docs.map((x: any) => <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="break-words">{x.title}</span>
          <span className="flex gap-2"><button className="btn btn-ghost min-h-11" onClick={() => run(() => downloadFile(`/admin/documents/${x.id}/download`, x.title))}>Download</button>
            <button className="btn btn-ghost min-h-11" onClick={() => run(() => api(`/admin/people/${id}/documents`, { method: 'POST', body: { documentId: x.id, unlink: true } }))}>Unlink</button></span></li>)}</ul>}
        {hr.length > 0 && <form className="grid gap-3 sm:flex sm:items-end" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get('doc'); return run(() => api(`/admin/people/${id}/documents`, { method: 'POST', body: { documentId: String(v) } })); }}>
          <Field id="hrdoc" label="Link an HR document"><select id="hrdoc" name="doc" className="field">{hr.filter((x) => !x.linked).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</select></Field><button className="btn btn-primary">Link</button></form>}
        <p className="text-sm">Upload the file on the Documents page in the HR category first. Linking makes it restricted.</p></Card>
    </>}
  </div>);
}
