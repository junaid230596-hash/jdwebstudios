import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';

const row = (l: any) => ({ id: Number(l.id), name: l.display_name, from: l.from_date, to: l.to_date, reason: l.reason, status: l.status });
const COLS = `l.id, w.display_name, to_char(l.from_date,'YYYY-MM-DD') AS from_date, to_char(l.to_date,'YYYY-MM-DD') AS to_date, l.reason, l.status`;
/** Leave requests: people ask for days away, the founder approves, and approval marks those days as leave in attendance. */
export function leaveRouter(db: Db) {
  const r = Router(); const uid = (req: Request) => req.auth!.user.id;
  const self = requirePermission('attendance.self'); const manage = requirePermission('attendance.manage');
  const profile = async (req: Request) => (await db.query(`SELECT id FROM workforce_profiles WHERE user_id = $1 AND worker_type = 'human' AND status = 'active'`, [uid(req)])).rows[0]?.id as number | undefined;

  r.get('/leave/me', self, wrap(async (req, res) => {
    const p = await profile(req); if (!p) return void res.json({ linked: false, requests: [] });
    res.json({ linked: true, requests: (await db.query(`SELECT ${COLS} FROM leave_requests l JOIN workforce_profiles w ON w.id = l.workforce_profile_id WHERE l.workforce_profile_id = $1 ORDER BY l.id DESC LIMIT 30`, [p])).rows.map(row) });
  }));

  r.post('/leave', self, wrap(async (req, res) => {
    const p = await profile(req); if (!p) return void res.status(409).json({ error: 'Your login is not linked to a team profile yet.' });
    const v = z.object({ from: z.string().date(), to: z.string().date(), reason: z.string().trim().max(300).optional() }).safeParse(req.body);
    if (!v.success || v.data.to < v.data.from) return void res.status(400).json({ error: 'Choose a start date and an end date that is the same or later.' });
    if ((Date.parse(v.data.to) - Date.parse(v.data.from)) / 864e5 > 60) return void res.status(400).json({ error: 'Leave can cover at most 61 days in one request.' });
    await db.query('INSERT INTO leave_requests (workforce_profile_id, from_date, to_date, reason) VALUES ($1,$2,$3,$4)', [p, v.data.from, v.data.to, v.data.reason || null]);
    await audit(db, { userId: uid(req), action: 'leave.requested', ip: req.ip }); res.status(201).json({ ok: true });
  }));

  r.post('/leave/:id/cancel', self, wrap(async (req, res) => {
    const p = await profile(req); const i = idSchema.safeParse(req.params.id);
    const u = p && i.success ? await db.query(`UPDATE leave_requests SET status = 'cancelled' WHERE id = $1 AND workforce_profile_id = $2 AND status = 'pending' RETURNING id`, [i.data, p]) : null;
    if (!u?.rows.length) return void res.status(404).json({ error: 'No pending request found.' }); res.json({ ok: true });
  }));

  r.get('/leave/pending', manage, wrap(async (_req, res) => {
    res.json({ requests: (await db.query(`SELECT ${COLS} FROM leave_requests l JOIN workforce_profiles w ON w.id = l.workforce_profile_id WHERE l.status = 'pending' ORDER BY l.from_date LIMIT 100`)).rows.map(row) });
  }));

  r.post('/leave/:id/decide', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const d = z.enum(['approved', 'rejected']).safeParse(req.body?.decision);
    if (!i.success || !d.success) return void res.status(400).json({ error: 'Choose approve or reject.' });
    const out = await db.transaction(async (tx) => {
      // The status check makes a double click or a second manager harmless.
      const l = (await tx.query(`UPDATE leave_requests SET status = $2, decided_by = $3, decided_at = now() WHERE id = $1 AND status = 'pending' RETURNING workforce_profile_id, from_date, to_date`, [i.data, d.data, uid(req)])).rows[0];
      if (!l) return false;
      if (d.data === 'approved') await tx.query(`INSERT INTO attendance_records (workforce_profile_id, work_date, status, note, source, recorded_by)
        SELECT $1, day::date, 'leave', 'Approved leave', 'manager', $4 FROM generate_series($2::date, $3::date, interval '1 day') AS day ON CONFLICT (workforce_profile_id, work_date) DO NOTHING`, [l.workforce_profile_id, l.from_date, l.to_date, uid(req)]);
      return true;
    });
    if (!out) return void res.status(404).json({ error: 'This request was already decided or does not exist.' });
    await audit(db, { userId: uid(req), action: `leave.${d.data}`, entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  return r;
}
