import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { bad, idSchema, optText, reqDate, TODAY_IST } from './common.js';

const STATUSES = ['present', 'remote', 'half_day', 'leave', 'absent', 'holiday'] as const;
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Use a month like 2026-11.');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 09:30.');
const IST = `'Asia/Kolkata'`;
const REC = `to_char(a.work_date,'YYYY-MM-DD') AS work_date, a.status, to_char(a.check_in AT TIME ZONE ${IST},'HH24:MI') AS check_in, to_char(a.check_out AT TIME ZONE ${IST},'HH24:MI') AS check_out, a.note, a.source`;
const rec = (a: any) => ({ date: a.work_date, status: a.status, checkIn: a.check_in, checkOut: a.check_out, note: a.note, source: a.source });
const nextMonth = (m: string) => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? `${y + 1}-01-01` : `${y}-${String(mo + 1).padStart(2, '0')}-01`; };

/** Attendance for the organisation's own people. Everyone sees and records only their OWN days; the founder sees and corrects everyone's.
 *  No payroll, leave balances or location tracking: it is a simple record of who worked or was away on which day. */
export function attendanceRouter(db: Db) {
  const r = Router(); const uid = (req: Request) => req.auth!.user.id;
  const self = requirePermission('attendance.self'); const manage = requirePermission('attendance.manage');
  const myProfile = async (req: Request) => (await db.query(`SELECT id FROM workforce_profiles WHERE user_id = $1 AND worker_type = 'human' AND status = 'active'`, [uid(req)])).rows[0]?.id as number | undefined;
  const today = async () => (await db.query(`SELECT to_char(${TODAY_IST},'YYYY-MM-DD') AS d, to_char(date_trunc('month', ${TODAY_IST}),'YYYY-MM') AS m`)).rows[0] as { d: string; m: string };

  r.get('/attendance/me', self, wrap(async (req, res) => {
    const m = month.safeParse(req.query.month ?? (await today()).m); if (!m.success) return void res.status(400).json({ error: m.error.issues[0].message });
    const pid = await myProfile(req); const t = await today();
    if (!pid) return void res.json({ linked: false, today: t.d, month: m.data, records: [], note: 'Your account is not linked to an active workforce profile yet, so attendance cannot be recorded for you.' });
    const rows = (await db.query(`SELECT ${REC} FROM attendance_records a WHERE a.workforce_profile_id = $1 AND a.work_date >= ($2 || '-01')::date AND a.work_date < $3::date ORDER BY a.work_date DESC`, [pid, m.data, nextMonth(m.data)])).rows;
    res.json({ linked: true, today: t.d, month: m.data, records: rows.map(rec) });
  }));
  r.post('/attendance/check-in', self, wrap(async (req, res) => {
    const b = z.object({ remote: z.boolean().optional() }).safeParse(req.body ?? {}); if (!b.success) return void res.status(400).json({ error: 'Invalid request.' });
    const pid = await myProfile(req); if (!pid) return void res.status(409).json({ error: 'Your account is not linked to an active workforce profile.' });
    const t = await today();
    const ins = await db.query(`INSERT INTO attendance_records (workforce_profile_id, work_date, status, check_in, source, recorded_by) VALUES ($1,$2,$3, now(),'self',$4) ON CONFLICT (workforce_profile_id, work_date) DO NOTHING RETURNING id`, [pid, t.d, b.data.remote ? 'remote' : 'present', uid(req)]);
    if (!ins.rows.length) return void res.status(409).json({ error: 'Today is already recorded. Ask the founder if it needs a correction.' });
    await audit(db, { userId: uid(req), action: 'attendance.checked_in', entity: 'attendance', entityId: String(ins.rows[0].id), ip: req.ip }); res.status(201).json({ ok: true });
  }));
  r.post('/attendance/check-out', self, wrap(async (req, res) => {
    const pid = await myProfile(req); if (!pid) return void res.status(409).json({ error: 'Your account is not linked to an active workforce profile.' });
    const u = await db.query(`UPDATE attendance_records SET check_out = now(), updated_at = now() WHERE workforce_profile_id = $1 AND work_date = ${TODAY_IST} AND check_in IS NOT NULL AND check_out IS NULL AND source = 'self' RETURNING id`, [pid]);
    if (!u.rows.length) return void res.status(409).json({ error: 'There is no open check-in for today.' });
    await audit(db, { userId: uid(req), action: 'attendance.checked_out', entity: 'attendance', entityId: String(u.rows[0].id), ip: req.ip }); res.json({ ok: true });
  }));

  // Founder: the whole team for a month, and a per-person summary.
  r.get('/attendance/summary', manage, wrap(async (req, res) => {
    const m = month.safeParse(req.query.month ?? (await today()).m); if (!m.success) return void res.status(400).json({ error: m.error.issues[0].message });
    const rows = (await db.query(`SELECT w.id, w.display_name, w.status AS profile_status, w.user_id IS NOT NULL AS has_login,
        count(a.id) FILTER (WHERE a.status IN ('present','remote'))::int AS present, count(a.id) FILTER (WHERE a.status = 'half_day')::int AS half_day, count(a.id) FILTER (WHERE a.status = 'leave')::int AS leave,
        count(a.id) FILTER (WHERE a.status = 'absent')::int AS absent, count(a.id) FILTER (WHERE a.status = 'holiday')::int AS holiday
      FROM workforce_profiles w LEFT JOIN attendance_records a ON a.workforce_profile_id = w.id AND a.work_date >= ($1 || '-01')::date AND a.work_date < $2::date
      WHERE w.worker_type = 'human' AND w.status <> 'inactive' GROUP BY w.id ORDER BY w.display_name`, [m.data, nextMonth(m.data)])).rows;
    res.json({ month: m.data, people: rows.map((x) => ({ profileId: Number(x.id), name: x.display_name, profileStatus: x.profile_status, hasLogin: x.has_login, present: x.present, halfDay: x.half_day, leave: x.leave, absent: x.absent, holiday: x.holiday })) });
  }));
  r.get('/attendance/person/:profileId', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.profileId); const m = month.safeParse(req.query.month ?? (await today()).m);
    if (!i.success) return void res.status(404).json({ error: 'Person not found.' }); if (!m.success) return void res.status(400).json({ error: m.error.issues[0].message });
    const w = (await db.query(`SELECT display_name FROM workforce_profiles WHERE id = $1 AND worker_type = 'human'`, [i.data])).rows[0]; if (!w) return void res.status(404).json({ error: 'Person not found.' });
    const rows = (await db.query(`SELECT ${REC} FROM attendance_records a WHERE a.workforce_profile_id = $1 AND a.work_date >= ($2 || '-01')::date AND a.work_date < $3::date ORDER BY a.work_date DESC`, [i.data, m.data, nextMonth(m.data)])).rows;
    res.json({ name: w.display_name, month: m.data, records: rows.map(rec) });
  }));
  // Founder records or corrects a day (also for people with no login). Times are Indian time. Not in the future.
  const put = z.object({ status: z.enum(STATUSES), checkIn: z.preprocess((v) => (v === '' ? null : v), hhmm.nullable()).optional(), checkOut: z.preprocess((v) => (v === '' ? null : v), hhmm.nullable()).optional(), note: optText(200) });
  r.put('/attendance/person/:profileId/:date', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.profileId); const dt = reqDate.safeParse(req.params.date); const p = put.safeParse(req.body);
    if (!i.success || !dt.success) return void res.status(404).json({ error: 'Not found.' }); if (!p.success) return void bad(res, p.error); const d = p.data;
    if (dt.data > (await today()).d) return void res.status(400).json({ error: 'The date cannot be in the future.' });
    if (d.checkIn && d.checkOut && d.checkOut < d.checkIn) return void res.status(400).json({ error: 'Check-out must not be before check-in.' });
    if (['leave', 'absent', 'holiday'].includes(d.status) && (d.checkIn || d.checkOut)) return void res.status(400).json({ error: 'Times only apply to days worked.' });
    if (!(await db.query(`SELECT 1 FROM workforce_profiles WHERE id = $1 AND worker_type = 'human' AND status <> 'inactive'`, [i.data])).rows.length) return void res.status(404).json({ error: 'Person not found.' });
    await db.query(`INSERT INTO attendance_records (workforce_profile_id, work_date, status, check_in, check_out, note, source, recorded_by)
      VALUES ($1,$2,$3, ($2::date + $5::time)::timestamp AT TIME ZONE ${IST}, ($2::date + $6::time)::timestamp AT TIME ZONE ${IST}, $4,'manager',$7)
      ON CONFLICT (workforce_profile_id, work_date) DO UPDATE SET status = EXCLUDED.status, check_in = EXCLUDED.check_in, check_out = EXCLUDED.check_out, note = EXCLUDED.note, source = 'manager', recorded_by = EXCLUDED.recorded_by, updated_at = now()`,
      [i.data, dt.data, d.status, d.note ?? null, d.checkIn ?? null, d.checkOut ?? null, uid(req)]);
    await audit(db, { userId: uid(req), action: 'attendance.recorded', entity: 'workforce_profile', entityId: String(i.data), ip: req.ip, meta: { date: dt.data, status: d.status } }); res.json({ ok: true });
  }));
  return r;
}
