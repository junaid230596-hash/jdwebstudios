import { Leave } from '../components/Leave';
import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError, fmtDate, label } from '../api';
import { useAuth } from '../auth';
import { Alert, Badge, Card, Field, PageHeader, Spinner } from '../ui';

const msg = (x: unknown, d: string) => (x instanceof ApiError ? x.message : d);
const STATUSES = ['present', 'remote', 'half_day', 'leave', 'absent', 'holiday'];
const times = (r: any) => (r.checkIn ? `${r.checkIn}${r.checkOut ? ` to ${r.checkOut}` : ' (still in)'}` : '');
const Records = ({ rows }: { rows: any[] }) => rows.length === 0 ? <p>No days recorded this month.</p> :
  <ul className="divide-y divide-line" aria-label="Attendance records">{rows.map((r) => <li key={r.date} className="py-2 flex flex-wrap justify-between gap-2"><span>{fmtDate(r.date)}</span><span className="flex flex-wrap items-center gap-2 break-words"><Badge tone={r.status === 'absent' ? 'red' : r.status === 'present' || r.status === 'remote' ? 'green' : 'grey'}>{label(r.status)}</Badge>{times(r)}{r.note ? ` · ${r.note}` : ''}</span></li>)}</ul>;

function Mine() {
  const [d, setD] = useState<any>(null); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const load = () => api('/admin/attendance/me').then(setD).catch((e) => setErr(msg(e, 'Could not load.'))); useEffect(() => { load(); }, []);
  const act = async (path: string, body: object = {}) => { setBusy(true); setErr(''); try { await api(`/admin/attendance/${path}`, { method: 'POST', body }); await load(); } catch (x) { setErr(msg(x, 'Something went wrong.')); } setBusy(false); };
  if (!d) return err ? <Alert>{err}</Alert> : <Spinner />;
  const t = d.records.find((r: any) => r.date === d.today);
  return (
    <Card><h2 className="text-xl font-bold text-heading mb-2">My attendance</h2>
      {!d.linked ? <p>{d.note}</p> : (<>
        <p className="mb-3" role="status">{!t ? 'You have not checked in today.' : t.checkOut ? `Today: ${times(t)}. Done for the day.` : `Checked in at ${t.checkIn}.`}</p>
        <div className="flex flex-wrap gap-2 mb-4">{!t && <><button className="btn btn-primary" disabled={busy} onClick={() => act('check-in')}>Check in</button><button className="btn btn-ghost text-heading" disabled={busy} onClick={() => act('check-in', { remote: true })}>Check in (working remotely)</button></>}
          {t && !t.checkOut && t.checkIn && t.source === 'self' && <button className="btn btn-primary" disabled={busy} onClick={() => act('check-out')}>Check out</button>}</div>
        {err && <Alert>{err}</Alert>}<Records rows={d.records} />
        <p className="text-sm mt-2">Times are Indian time. If a day is wrong, ask the founder to correct it.</p></>)}
      {!d.linked && err && <Alert>{err}</Alert>}</Card>
  );
}

function Team() {
  const [month, setMonth] = useState(new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 7)); const [s, setS] = useState<any>(null); const [err, setErr] = useState(''); const [pid, setPid] = useState<number | null>(null);
  const [det, setDet] = useState<any>(null); const blank = { date: '', status: 'present', checkIn: '', checkOut: '', note: '' }; const [f, setF] = useState(blank); const [ferr, setFerr] = useState(''); const [saved, setSaved] = useState('');
  const loadS = () => api(`/admin/attendance/summary?month=${month}`).then(setS).catch((e) => setErr(msg(e, 'Could not load.')));
  const loadD = () => pid != null && api(`/admin/attendance/person/${pid}?month=${month}`).then(setDet).catch((e) => setFerr(msg(e, 'Could not load.')));
  useEffect(() => { setS(null); setErr(''); loadS(); }, [month]); useEffect(() => { setDet(null); setF(blank); setSaved(''); if (pid != null) loadD(); }, [pid, month]);
  const save = async (e: FormEvent) => { e.preventDefault(); setFerr(''); setSaved(''); try { await api(`/admin/attendance/person/${pid}/${f.date}`, { method: 'PUT', body: { status: f.status, checkIn: f.checkIn, checkOut: f.checkOut, note: f.note } }); setSaved(`Saved ${fmtDate(f.date)}${f.date.slice(0, 7) !== month ? ` (it appears under ${f.date.slice(0, 7)}, not the month shown)` : ''}.`); setF(blank); await loadD(); await loadS(); } catch (x) { setFerr(msg(x, 'Could not save.')); } };
  return (
    <Card><h2 className="text-xl font-bold text-heading mb-2">Team attendance</h2>
      <Field id="amonth" label="Month"><input id="amonth" type="month" className="field" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} /></Field>
      {err && <div className="my-2"><Alert>{err}</Alert></div>}{!s && !err ? <Spinner /> : s && (s.people.length === 0 ? <p className="mt-3">No people in the workforce registry yet.</p> :
        <ul className="divide-y divide-line mt-3" aria-label="Team summary">{s.people.map((p: any) => (
          <li key={p.profileId}><button className="w-full text-left py-3 min-h-11" onClick={() => setPid(pid === p.profileId ? null : p.profileId)} aria-expanded={pid === p.profileId}><span className="font-semibold break-words">{p.name}</span>{p.profileStatus === 'planned' && <> <Badge tone="grey">Planned</Badge></>}
            <span className="text-sm block">Present {p.present} · Half days {p.halfDay} · Leave {p.leave} · Absent {p.absent} · Holidays {p.holiday}</span></button>
            {pid === p.profileId && <div className="pb-3 grid gap-3">
              <form onSubmit={save} className="grid gap-3" aria-label={`Record a day for ${p.name}`}><div className="grid gap-3 sm:grid-cols-2">
                <Field id="rdate" label="Date"><input id="rdate" type="date" required className="field" max={new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10)} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
                <Field id="rstat" label="Status"><select id="rstat" className="field" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{STATUSES.map((x) => <option key={x} value={x}>{label(x)}</option>)}</select></Field>
                <Field id="rin" label="In (optional)"><input id="rin" type="time" className="field" value={f.checkIn} onChange={(e) => setF({ ...f, checkIn: e.target.value })} /></Field>
                <Field id="rout" label="Out (optional)"><input id="rout" type="time" className="field" value={f.checkOut} onChange={(e) => setF({ ...f, checkOut: e.target.value })} /></Field></div>
                <Field id="rnote" label="Note (optional)"><input id="rnote" className="field" maxLength={200} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
                {ferr && <Alert>{ferr}</Alert>}{saved && <p role="status" className="font-semibold text-ok-fg">{saved}</p>}<div><button className="btn btn-primary">Save day</button></div></form>
              {det ? <Records rows={det.records} /> : <Spinner />}</div>}</li>))}</ul>)}</Card>
  );
}

export default function Attendance() {
  const { can } = useAuth();
  return (
    <div className="grid gap-4"><PageHeader title="Attendance" subtitle="A simple record of who worked or was away, with leave requests. No payroll, no leave balances and no location tracking." />
      {can('attendance.self') && <Mine />}{can('attendance.manage') && <Team />}<Leave /></div>
  );
}
