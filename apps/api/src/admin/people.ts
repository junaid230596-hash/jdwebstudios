import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
/** A manager's file on each person: documents, a monthly review and work figures counted from the system. Managers only. */
export function peopleRouter(db: Db) {
  const r = Router(); const manage = requirePermission('workforce.manage');
  const person = async (id: unknown) => { const i = idSchema.safeParse(id); return i.success ? (await db.query(`SELECT id, user_id, display_name FROM workforce_profiles WHERE id = $1 AND worker_type = 'human'`, [i.data])).rows[0] : null; };

  r.get('/people', manage, wrap(async (_req, res) => {
    res.json({ people: (await db.query(`SELECT id, display_name FROM workforce_profiles WHERE worker_type = 'human' AND status <> 'inactive' ORDER BY display_name LIMIT 200`)).rows.map((p) => ({ id: Number(p.id), name: p.display_name })) });
  }));

  r.get('/people/:id/file', manage, wrap(async (req, res) => {
    const p = await person(req.params.id); if (!p) return void res.status(404).json({ error: 'Person not found.' });
    const m = month.safeParse(req.query.month); const first = `${m.success ? m.data : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7)}-01`;
    const stats = p.user_id ? (await db.query(`SELECT
        count(*) FILTER (WHERE status = 'done' AND completed_at >= $2::date AND completed_at < $2::date + interval '1 month') AS done,
        count(*) FILTER (WHERE status = 'done' AND completed_at >= $2::date AND completed_at < $2::date + interval '1 month' AND due_date IS NOT NULL AND (completed_at AT TIME ZONE 'Asia/Kolkata')::date <= due_date) AS on_time,
        count(*) FILTER (WHERE status <> 'done' AND due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date) AS overdue
        FROM tasks WHERE assignee_id = $1`, [p.user_id, first])).rows[0] : null;
    const days = Number((await db.query(`SELECT count(*) AS n FROM attendance_records WHERE workforce_profile_id = $1 AND status IN ('present','remote','half_day') AND work_date >= $2::date AND work_date < $2::date + interval '1 month'`, [p.id, first])).rows[0].n);
    const review = (await db.query(`SELECT rating, notes FROM performance_reviews WHERE workforce_profile_id = $1 AND period = $2::date`, [p.id, first])).rows[0] ?? null;
    const docs = (await db.query(`SELECT id, title FROM documents WHERE workforce_profile_id = $1 AND is_archived = false ORDER BY id DESC LIMIT 50`, [p.id])).rows.map((d) => ({ id: Number(d.id), title: d.title }));
    res.json({ name: p.display_name, month: first.slice(0, 7), stats: stats && { done: Number(stats.done), onTime: Number(stats.on_time), overdue: Number(stats.overdue), daysWorked: days }, linked: !!p.user_id, daysWorked: days, review, docs });
  }));

  r.put('/people/:id/review', manage, wrap(async (req, res) => {
    const p = await person(req.params.id); const m = month.safeParse(req.body?.month); const rating = z.coerce.number().int().min(1).max(5).safeParse(req.body?.rating);
    const notes = z.string().trim().max(1500).safeParse(req.body?.notes ?? '');
    if (!p) return void res.status(404).json({ error: 'Person not found.' });
    if (!m.success || !rating.success || !notes.success) return void res.status(400).json({ error: 'Choose a month and a rating from 1 to 5. Notes can be up to 1500 characters.' });
    await db.query(`INSERT INTO performance_reviews (workforce_profile_id, period, rating, notes, reviewed_by) VALUES ($1,$2,$3,$4,$5)
      ON CONFLICT (workforce_profile_id, period) DO UPDATE SET rating = EXCLUDED.rating, notes = EXCLUDED.notes, reviewed_by = EXCLUDED.reviewed_by, updated_at = now()`, [p.id, `${m.data}-01`, rating.data, notes.data || null, req.auth!.user.id]);
    await audit(db, { userId: req.auth!.user.id, action: 'review.saved', entity: 'person', entityId: String(p.id), ip: req.ip }); res.json({ ok: true });
  }));

  // Linking needs both permissions: the file is HR material that only document managers may otherwise open.
  r.get('/people/hr-documents', manage, requirePermission('documents.manage'), wrap(async (_req, res) => {
    res.json({ documents: (await db.query(`SELECT id, title, workforce_profile_id FROM documents WHERE category = 'hr' AND is_archived = false ORDER BY id DESC LIMIT 100`)).rows.map((d) => ({ id: Number(d.id), title: d.title, linked: d.workforce_profile_id != null })) });
  }));
  r.post('/people/:id/documents', manage, requirePermission('documents.manage'), wrap(async (req, res) => {
    const p = await person(req.params.id); const d = idSchema.safeParse(req.body?.documentId); const unlink = req.body?.unlink === true;
    if (!p) return void res.status(404).json({ error: 'Person not found.' }); if (!d.success) return void res.status(400).json({ error: 'Choose a document.' });
    const u = await db.query(`UPDATE documents SET workforce_profile_id = $2, access = 'restricted', updated_at = now() WHERE id = $1 AND category = 'hr' ${unlink ? 'AND workforce_profile_id = $2' : ''} RETURNING id`, unlink ? [d.data, p.id] : [d.data, p.id]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Only documents in the HR category can be linked.' });
    if (unlink) await db.query('UPDATE documents SET workforce_profile_id = NULL WHERE id = $1', [d.data]);
    await audit(db, { userId: req.auth!.user.id, action: unlink ? 'person.document_unlinked' : 'person.document_linked', entity: 'person', entityId: String(p.id), ip: req.ip }); res.json({ ok: true });
  }));
  return r;
}
