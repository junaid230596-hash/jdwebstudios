import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { bad, emptyToUndef, idSchema, likeEscape, optText } from './common.js';

const STAGES = ['applied', 'screening', 'interview', 'offer', 'hired', 'rejected', 'withdrawn'] as const;
const OPEN_STATUS = ['draft', 'open', 'on_hold', 'filled', 'closed'] as const;
const nullable = <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === '' ? null : v), s.nullable());
export const ONBOARDING_DEFAULTS = ['Agreement or offer letter signed (kept outside this system)', 'Work email created', 'Introduced to the team', 'Role and responsibilities explained', 'System access requested (needs founder approval)'];

const opening = z.object({ title: z.string().trim().min(2).max(120), departmentId: z.preprocess(emptyToUndef, idSchema.nullish()), positionId: z.preprocess(emptyToUndef, idSchema.nullish()),
  status: z.enum(OPEN_STATUS).default('draft'), headcount: z.coerce.number().int().min(1).max(50).default(1), description: optText(2000) });
const openingPatch = z.object({ title: z.string().trim().min(2).max(120), departmentId: nullable(idSchema), positionId: nullable(idSchema), status: z.enum(OPEN_STATUS), headcount: z.coerce.number().int().min(1).max(50),
  description: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(2000).nullable()) }).partial().strict();
const candidate = z.object({ openingId: idSchema, fullName: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email().max(254),
  phone: z.preprocess(emptyToUndef, z.string().trim().max(30).regex(/^[0-9+()\-\s]+$/, 'Use digits, spaces, + ( ) and - only.').nullish()), source: optText(60), notes: optText(1000), consentRecorded: z.boolean() });
const candidatePatch = z.object({ fullName: z.string().trim().min(2).max(120), phone: nullable(z.string().trim().max(30).regex(/^[0-9+()\-\s]+$/, 'Use digits, spaces, + ( ) and - only.')),
  source: nullable(z.string().trim().max(60)), notes: nullable(z.string().trim().max(1000)) }).partial().strict();

export function recruitmentRouter(db: Db) {
  const r = Router(); const uid = (req: Request) => req.auth!.user.id;
  const read = requirePermission('recruitment.read'); const manage = requirePermission('recruitment.manage');
  const refsOk = async (d: { departmentId?: number | null; positionId?: number | null }) =>
    (!d.departmentId || (await db.query('SELECT 1 FROM org_departments WHERE id = $1 AND is_active', [d.departmentId])).rows.length > 0) &&
    (!d.positionId || (await db.query('SELECT 1 FROM job_positions WHERE id = $1 AND is_active', [d.positionId])).rows.length > 0);

  r.get('/recruitment/openings', read, wrap(async (_req, res) => {
    const rows = (await db.query(`SELECT o.*, d.name AS department_name, p.title AS position_title,
        (SELECT count(*)::int FROM recruit_candidates c WHERE c.opening_id = o.id AND c.stage NOT IN ('rejected','withdrawn')) AS active_candidates,
        (SELECT count(*)::int FROM recruit_candidates c WHERE c.opening_id = o.id AND c.stage = 'hired') AS hired
      FROM recruit_openings o LEFT JOIN org_departments d ON d.id = o.department_id LEFT JOIN job_positions p ON p.id = o.position_id ORDER BY o.status = 'open' DESC, o.id DESC LIMIT 200`)).rows;
    res.json({ openings: rows.map((o) => ({ id: Number(o.id), title: o.title, status: o.status, headcount: o.headcount, description: o.description, departmentId: o.department_id == null ? null : Number(o.department_id), departmentName: o.department_name,
      positionId: o.position_id == null ? null : Number(o.position_id), positionTitle: o.position_title, activeCandidates: o.active_candidates, hired: o.hired })) });
  }));
  r.get('/recruitment/options', manage, wrap(async (_req, res) => {
    res.json({ departments: (await db.query('SELECT id, name FROM org_departments WHERE is_active ORDER BY name')).rows.map((d) => ({ id: Number(d.id), name: d.name })),
      positions: (await db.query('SELECT id, title FROM job_positions WHERE is_active AND NOT is_founder_reserved ORDER BY title')).rows.map((p) => ({ id: Number(p.id), title: p.title })) });
  }));
  r.post('/recruitment/openings', manage, wrap(async (req, res) => {
    const p = opening.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    if (!(await refsOk(d))) return void res.status(400).json({ error: 'Choose an existing department and position.' });
    const c = await db.query(`INSERT INTO recruit_openings (title, department_id, position_id, status, headcount, description, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [d.title, d.departmentId ?? null, d.positionId ?? null, d.status, d.headcount, d.description ?? null, uid(req)]);
    await audit(db, { userId: uid(req), action: 'recruitment.opening_created', entity: 'opening', entityId: String(c.rows[0].id), ip: req.ip }); res.status(201).json({ id: Number(c.rows[0].id) });
  }));
  r.patch('/recruitment/openings/:id', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = openingPatch.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Opening not found.' }); if (!p.success) return void bad(res, p.error); const d = p.data as Record<string, any>; const keys = Object.keys(d);
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' }); if (!(await refsOk(d))) return void res.status(400).json({ error: 'Choose an existing department and position.' });
    const map: Record<string, string> = { title: 'title', departmentId: 'department_id', positionId: 'position_id', status: 'status', headcount: 'headcount', description: 'description' };
    const u = await db.query(`UPDATE recruit_openings SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, ...keys.map((k) => d[k] ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Opening not found.' });
    await audit(db, { userId: uid(req), action: 'recruitment.opening_updated', entity: 'opening', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));

  const CSEL = `SELECT c.id, c.opening_id, o.title AS opening_title, c.full_name, c.email, c.phone, c.source, c.stage, c.notes, c.consent_recorded, c.workforce_profile_id, c.updated_at FROM recruit_candidates c JOIN recruit_openings o ON o.id = c.opening_id`;
  const cOut = (c: any) => ({ id: Number(c.id), openingId: Number(c.opening_id), openingTitle: c.opening_title, fullName: c.full_name, email: c.email, phone: c.phone, source: c.source, stage: c.stage, notes: c.notes,
    consentRecorded: c.consent_recorded, workforceProfileId: c.workforce_profile_id == null ? null : Number(c.workforce_profile_id), updatedAt: c.updated_at });
  r.get('/recruitment/candidates', read, wrap(async (req, res) => {
    const f = z.object({ openingId: idSchema.optional(), stage: z.enum(STAGES).optional(), q: z.string().trim().max(100).optional() }).safeParse(Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== '')));
    if (!f.success) return void bad(res, f.error); const params: unknown[] = []; const where: string[] = [];
    if (f.data.openingId) { params.push(f.data.openingId); where.push(`c.opening_id = $${params.length}`); } if (f.data.stage) { params.push(f.data.stage); where.push(`c.stage = $${params.length}`); }
    if (f.data.q) { params.push(`%${likeEscape(f.data.q)}%`); where.push(`(c.full_name ILIKE $${params.length} ESCAPE '\\' OR c.email ILIKE $${params.length} ESCAPE '\\')`); }
    const rows = (await db.query(`${CSEL} ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY c.updated_at DESC LIMIT 200`, params)).rows;
    await audit(db, { userId: uid(req), action: 'recruitment.candidates_viewed', entity: 'candidate', ip: req.ip, meta: { count: rows.length } });
    res.json({ candidates: rows.map(cOut), stages: STAGES });
  }));
  r.get('/recruitment/candidates/:id', read, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Candidate not found.' });
    const c = (await db.query(`${CSEL} WHERE c.id = $1`, [i.data])).rows[0]; if (!c) return void res.status(404).json({ error: 'Candidate not found.' });
    const ev = (await db.query(`SELECT e.from_stage, e.to_stage, e.note, e.created_at, u.full_name FROM recruit_stage_events e LEFT JOIN users u ON u.id = e.changed_by WHERE e.candidate_id = $1 ORDER BY e.id DESC`, [i.data])).rows;
    res.json({ candidate: cOut(c), history: ev.map((e) => ({ from: e.from_stage, to: e.to_stage, note: e.note, at: e.created_at, by: e.full_name })) });
  }));
  r.post('/recruitment/candidates', manage, wrap(async (req, res) => {
    const p = candidate.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    if (!d.consentRecorded) return void res.status(400).json({ error: 'Confirm that the candidate agreed to us keeping their details.', fields: { consentRecorded: 'Required.' } });
    const o = (await db.query('SELECT status FROM recruit_openings WHERE id = $1', [d.openingId])).rows[0]; if (!o) return void res.status(400).json({ error: 'Choose an existing opening.' });
    if (['filled', 'closed'].includes(o.status)) return void res.status(400).json({ error: 'This opening is closed.' });
    if ((await db.query('SELECT 1 FROM recruit_candidates WHERE opening_id = $1 AND lower(email) = $2', [d.openingId, d.email])).rows.length) return void res.status(409).json({ error: 'This email is already a candidate for this opening.' });
    const id = await db.transaction(async (tx) => {
      const c = (await tx.query(`INSERT INTO recruit_candidates (opening_id, full_name, email, phone, source, notes, consent_recorded) VALUES ($1,$2,$3,$4,$5,$6,true) RETURNING id`, [d.openingId, d.fullName, d.email, d.phone ?? null, d.source ?? null, d.notes ?? null])).rows[0].id;
      await tx.query(`INSERT INTO recruit_stage_events (candidate_id, from_stage, to_stage, changed_by) VALUES ($1, NULL, 'applied', $2)`, [c, uid(req)]); return c;
    });
    await audit(db, { userId: uid(req), action: 'recruitment.candidate_added', entity: 'candidate', entityId: String(id), ip: req.ip }); res.status(201).json({ id: Number(id) });
  }));
  r.patch('/recruitment/candidates/:id', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = candidatePatch.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Candidate not found.' }); if (!p.success) return void bad(res, p.error); const d = p.data as Record<string, any>; const keys = Object.keys(d);
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    const map: Record<string, string> = { fullName: 'full_name', phone: 'phone', source: 'source', notes: 'notes' };
    const u = await db.query(`UPDATE recruit_candidates SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, ...keys.map((k) => d[k] ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Candidate not found.' });
    await audit(db, { userId: uid(req), action: 'recruitment.candidate_updated', entity: 'candidate', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));
  // Moving between stages. "hired" is only reachable through the hire step below, which needs the offer stage.
  r.post('/recruitment/candidates/:id/stage', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const b = z.object({ stage: z.enum(STAGES), note: optText(300) }).safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Candidate not found.' }); if (!b.success) return void bad(res, b.error);
    if (b.data.stage === 'hired') return void res.status(400).json({ error: 'Use the Hire step to hire a candidate.' });
    const out = await db.transaction(async (tx) => {
      const c = (await tx.query('SELECT stage FROM recruit_candidates WHERE id = $1 FOR UPDATE', [i.data])).rows[0]; if (!c) return 'missing' as const;
      if (c.stage === 'hired') return 'hired' as const; if (c.stage === b.data.stage) return 'same' as const;
      await tx.query('UPDATE recruit_candidates SET stage = $2, updated_at = now() WHERE id = $1', [i.data, b.data.stage]);
      await tx.query('INSERT INTO recruit_stage_events (candidate_id, from_stage, to_stage, note, changed_by) VALUES ($1,$2,$3,$4,$5)', [i.data, c.stage, b.data.stage, b.data.note ?? null, uid(req)]); return 'ok' as const;
    });
    if (out === 'missing') return void res.status(404).json({ error: 'Candidate not found.' }); if (out === 'hired') return void res.status(409).json({ error: 'This candidate is already hired.' }); if (out === 'same') return void res.status(409).json({ error: 'The candidate is already at this stage.' });
    await audit(db, { userId: uid(req), action: 'recruitment.stage_changed', entity: 'candidate', entityId: String(i.data), ip: req.ip, meta: { to: b.data.stage } }); res.json({ ok: true });
  }));
  // Hiring creates a PLANNED workforce profile and an onboarding checklist. It never creates a login, role or access.
  r.post('/recruitment/candidates/:id/hire', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Candidate not found.' });
    const out = await db.transaction(async (tx) => {
      const c = (await tx.query('SELECT c.*, o.position_id, o.headcount, o.status AS opening_status FROM recruit_candidates c JOIN recruit_openings o ON o.id = c.opening_id WHERE c.id = $1 FOR UPDATE OF c', [i.data])).rows[0];
      if (!c) return { err: 404, msg: 'Candidate not found.' }; if (c.stage === 'hired') return { err: 409, msg: 'This candidate is already hired.' }; if (c.stage !== 'offer') return { err: 400, msg: 'Move the candidate to the Offer stage before hiring.' };
      if (c.opening_status === 'closed') return { err: 400, msg: 'This opening is closed.' };
      const w = (await tx.query(`INSERT INTO workforce_profiles (position_id, worker_type, display_name, status) VALUES ($1,'human',$2,'planned') RETURNING id`, [c.position_id, c.full_name])).rows[0].id;
      await tx.query(`UPDATE recruit_candidates SET stage = 'hired', workforce_profile_id = $2, updated_at = now() WHERE id = $1`, [i.data, w]);
      await tx.query(`INSERT INTO recruit_stage_events (candidate_id, from_stage, to_stage, changed_by) VALUES ($1,'offer','hired',$2)`, [i.data, uid(req)]);
      for (const t of ONBOARDING_DEFAULTS) await tx.query('INSERT INTO onboarding_items (workforce_profile_id, title) VALUES ($1,$2)', [w, t]);
      const hired = Number((await tx.query(`SELECT count(*) AS n FROM recruit_candidates WHERE opening_id = $1 AND stage = 'hired'`, [c.opening_id])).rows[0].n);
      if (hired >= c.headcount) await tx.query(`UPDATE recruit_openings SET status = 'filled', updated_at = now() WHERE id = $1`, [c.opening_id]);
      return { ok: true, workforceProfileId: Number(w) };
    });
    if ('err' in out) return void res.status(out.err!).json({ error: out.msg });
    await audit(db, { userId: uid(req), action: 'recruitment.hired', entity: 'candidate', entityId: String(i.data), ip: req.ip, meta: { workforceProfileId: out.workforceProfileId } }); res.status(201).json({ workforceProfileId: out.workforceProfileId });
  }));
  // Erasing a person's details (for a candidate who is not hired). Logged by id only.
  r.delete('/recruitment/candidates/:id', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Candidate not found.' });
    const c = (await db.query('SELECT stage FROM recruit_candidates WHERE id = $1', [i.data])).rows[0]; if (!c) return void res.status(404).json({ error: 'Candidate not found.' });
    if (c.stage === 'hired') return void res.status(409).json({ error: 'A hired candidate is now part of the workforce and cannot be erased here.' });
    await db.query('DELETE FROM recruit_candidates WHERE id = $1', [i.data]);
    await audit(db, { userId: uid(req), action: 'recruitment.candidate_erased', entity: 'candidate', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));

  r.get('/recruitment/onboarding/:profileId', read, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.profileId); if (!i.success) return void res.status(404).json({ error: 'Not found.' });
    const rows = (await db.query('SELECT id, title, is_done, done_at FROM onboarding_items WHERE workforce_profile_id = $1 ORDER BY id', [i.data])).rows;
    res.json({ items: rows.map((x) => ({ id: Number(x.id), title: x.title, isDone: x.is_done, doneAt: x.done_at })) });
  }));
  r.patch('/recruitment/onboarding/items/:id', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const b = z.object({ isDone: z.boolean() }).safeParse(req.body); if (!i.success) return void res.status(404).json({ error: 'Not found.' }); if (!b.success) return void res.status(400).json({ error: 'Invalid request.' });
    const u = await db.query(`UPDATE onboarding_items SET is_done = $2, done_at = CASE WHEN $2 THEN now() ELSE NULL END, done_by = CASE WHEN $2 THEN $3::uuid ELSE NULL END WHERE id = $1 RETURNING id`, [i.data, b.data.isDone, uid(req)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Not found.' }); await audit(db, { userId: uid(req), action: 'recruitment.onboarding_updated', entity: 'onboarding_item', entityId: String(i.data), ip: req.ip, meta: { isDone: b.data.isDone } }); res.json({ ok: true });
  }));
  return r;
}
