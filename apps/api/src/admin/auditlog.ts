import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { likeEscape, paging } from './common.js';
import { validDate } from '../lm/reports.js';

/** Activity log viewer. Read only; the log itself is written by the server (see audit.ts) and is never editable from the app. */
export function auditLogRouter(db: Db) {
  const r = Router();
  const q = z.object({
    from: z.string().refine(validDate, 'Dates must look like 2026-11-27.').optional(), to: z.string().refine(validDate, 'Dates must look like 2026-11-27.').optional(),
    action: z.string().trim().max(80).optional(), userId: z.string().uuid().optional(), entity: z.string().trim().max(60).optional(), q: z.string().trim().max(100).optional(),
  });
  r.get('/audit-logs', requirePermission('audit.read'), wrap(async (req, res) => {
    const f = q.safeParse(Object.fromEntries(Object.entries(req.query).filter(([, v]) => typeof v === 'string' && v !== '')));
    if (!f.success) return void res.status(400).json({ error: f.error.issues[0].message });
    const d = f.data; if (d.from && d.to && d.to < d.from) return void res.status(400).json({ error: 'The end date must not be before the start date.' });
    const { page, size, offset } = paging(req.query); const params: unknown[] = []; const where: string[] = [];
    const add = (sql: (n: number) => string, v: unknown) => { params.push(v); where.push(sql(params.length)); };
    // Dates are Indian days, from the start of the first day to the end of the last day.
    if (d.from) add((n) => `a.created_at >= ($${n}::date)::timestamp AT TIME ZONE 'Asia/Kolkata'`, d.from);
    if (d.to) add((n) => `a.created_at < (($${n}::date + 1))::timestamp AT TIME ZONE 'Asia/Kolkata'`, d.to);
    if (d.action) add((n) => `a.action ILIKE $${n} ESCAPE '\\'`, `${likeEscape(d.action!)}%`);
    if (d.entity) add((n) => `a.entity = $${n}`, d.entity);
    if (d.userId) add((n) => `a.user_id = $${n}`, d.userId);
    if (d.q) add((n) => `(a.action ILIKE $${n} ESCAPE '\\' OR a.entity ILIKE $${n} ESCAPE '\\' OR a.entity_id ILIKE $${n} ESCAPE '\\' OR u.email ILIKE $${n} ESCAPE '\\')`, `%${likeEscape(d.q!)}%`);
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number((await db.query(`SELECT count(*) AS n FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ${w}`, params)).rows[0].n);
    const logs = (await db.query(`SELECT a.id, a.user_id, u.email AS user_email, a.action, a.entity, a.entity_id, a.ip, a.meta, a.created_at FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ${w} ORDER BY a.id DESC LIMIT ${size} OFFSET ${offset}`, params)).rows;
    res.json({ logs, total, page, pageSize: size });
  }));
  // Choices for the screen's filters: what has been recorded so far, and who did it.
  r.get('/audit-logs/choices', requirePermission('audit.read'), wrap(async (_req, res) => {
    const actions = (await db.query('SELECT action, count(*)::int AS n FROM audit_logs GROUP BY action ORDER BY action')).rows;
    const people = (await db.query('SELECT u.id, u.email, count(*)::int AS n FROM audit_logs a JOIN users u ON u.id = a.user_id GROUP BY u.id, u.email ORDER BY u.email LIMIT 200')).rows;
    res.json({ actions, people });
  }));
  return r;
}
