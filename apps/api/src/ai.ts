import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Db } from './db.js';
import { audit } from './audit.js';
import { requirePermission, wrap } from './auth/middleware.js';
import { idSchema } from './admin/common.js';

const SCOPES = ['events.read', 'summary.read', 'proposals.write'] as const;
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
type AiCtx = { keyId: number; profileId: number; scopes: string[] };
const ctx = (req: Request) => (req as Request & { ai: AiCtx }).ai;

/** What the AI system can reach. It can read events and a summary and propose actions; it can never change data itself. */
export function aiRouter(db: Db, limit = 120) {
  const r = Router();
  r.use(rateLimit({ windowMs: 60_000, limit, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests.' } }));
  const auth: RequestHandler = wrap(async (req, res, next) => {
    const m = /^Bearer (jdai_([0-9a-f]{10})_[A-Za-z0-9_-]{30,})$/.exec(String(req.headers.authorization ?? ''));
    const k = m ? (await db.query(`SELECT k.id, k.key_hash, k.scopes, k.workforce_profile_id FROM ai_service_keys k JOIN workforce_profiles w ON w.id = k.workforce_profile_id
      WHERE k.key_prefix = $1 AND k.revoked_at IS NULL AND w.worker_type = 'ai' AND w.status = 'active'`, [m[2]])).rows[0] : null;
    if (!k || !timingSafeEqual(Buffer.from(sha(m![1])), Buffer.from(k.key_hash))) return void res.status(401).json({ error: 'Invalid or revoked key.' });
    (req as Request & { ai: AiCtx }).ai = { keyId: Number(k.id), profileId: Number(k.workforce_profile_id), scopes: k.scopes };
    // Every call is logged, whether or not it succeeds.
    res.on('finish', () => void db.query('INSERT INTO ai_request_log (key_id, profile_id, method, path, status) VALUES ($1,$2,$3,$4,$5)', [k.id, k.workforce_profile_id, req.method, req.path.slice(0, 120), res.statusCode]).catch(() => undefined));
    void db.query('UPDATE ai_service_keys SET last_used_at = now() WHERE id = $1', [k.id]).catch(() => undefined);
    next();
  });
  const need = (s: string): RequestHandler => (req, res, next) => ctx(req).scopes.includes(s) ? next() : void res.status(403).json({ error: `This key does not have the ${s} permission.` });
  r.use(auth);

  r.get('/events', need('events.read'), wrap(async (req, res) => {
    const after = z.coerce.number().int().min(0).catch(0).parse(req.query.after);
    res.json({ events: (await db.query('SELECT id, type, entity_id, created_at FROM domain_events WHERE id > $1 ORDER BY id LIMIT 200', [after])).rows.map((e) => ({ id: Number(e.id), type: e.type, entityId: e.entity_id == null ? null : Number(e.entity_id), at: e.created_at })) });
  }));

  r.get('/summary', need('summary.read'), wrap(async (_req, res) => {
    const n = async (sql: string) => Number((await db.query(sql)).rows[0].n);
    res.json({ openLeads: await n(`SELECT count(*) AS n FROM leads WHERE archived_at IS NULL`), activeClients: await n(`SELECT count(*) AS n FROM clients`),
      openTickets: await n(`SELECT count(*) AS n FROM support_tickets WHERE status IN ('open','in_progress')`), activeProjects: await n(`SELECT count(*) AS n FROM projects WHERE status = 'active'`),
      overdueTasks: await n(`SELECT count(*) AS n FROM tasks WHERE status <> 'done' AND due_date < (now() AT TIME ZONE 'Asia/Kolkata')::date`) });
  }));

  r.post('/proposals', need('proposals.write'), wrap(async (req, res) => {
    const p = z.object({ requestType: z.enum(['spend', 'external_communication', 'publication', 'data_access', 'contract', 'strategy', 'other']), actionKey: z.string().trim().min(2).max(60),
      title: z.string().trim().min(3).max(180), details: z.string().trim().min(1).max(4000) }).safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: p.error.issues[0]?.message ?? 'Invalid proposal.' });
    const a = await db.query(`INSERT INTO approval_requests (ai_profile_id, request_type, action_key, title, details) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [ctx(req).profileId, p.data.requestType, p.data.actionKey, p.data.title, p.data.details]);
    await audit(db, { action: 'ai.proposal_created', entity: 'approval_request', entityId: String(a.rows[0].id), meta: { profileId: ctx(req).profileId } });
    res.status(201).json({ id: Number(a.rows[0].id), status: 'pending' });
  }));
  r.get('/proposals/:id', need('proposals.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id);
    const a = i.success ? (await db.query('SELECT id, status, decision_note FROM approval_requests WHERE id = $1 AND ai_profile_id = $2', [i.data, ctx(req).profileId])).rows[0] : null;
    if (!a) return void res.status(404).json({ error: 'Proposal not found.' });
    res.json({ id: Number(a.id), status: a.status, note: a.decision_note });
  }));
  return r;
}

/** Staff side: issue, list and revoke keys, and review what the AI has done. Founder-level. */
export function aiAdminRouter(db: Db) {
  const r = Router(); const manage = requirePermission('workforce.manage');
  r.get('/ai/profiles', manage, wrap(async (_req, res) => {
    res.json({ profiles: (await db.query(`SELECT id, display_name FROM workforce_profiles WHERE worker_type = 'ai' AND status = 'active' ORDER BY display_name`)).rows.map((p) => ({ id: Number(p.id), name: p.display_name })) });
  }));
  r.get('/ai/keys', manage, wrap(async (_req, res) => {
    res.json({ keys: (await db.query(`SELECT k.id, k.key_prefix, k.scopes, k.last_used_at, k.revoked_at, w.display_name FROM ai_service_keys k JOIN workforce_profiles w ON w.id = k.workforce_profile_id ORDER BY k.id DESC LIMIT 50`)).rows
      .map((k) => ({ id: Number(k.id), prefix: k.key_prefix, scopes: k.scopes, lastUsedAt: k.last_used_at, revoked: !!k.revoked_at, name: k.display_name })) });
  }));
  r.post('/ai/keys', manage, wrap(async (req, res) => {
    const p = z.object({ profileId: z.coerce.number().int().positive(), scopes: z.array(z.enum(SCOPES)).min(1) }).safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: 'Choose an AI worker and at least one permission.' });
    if (!(await db.query(`SELECT 1 FROM workforce_profiles WHERE id = $1 AND worker_type = 'ai' AND status = 'active'`, [p.data.profileId])).rows.length) return void res.status(404).json({ error: 'AI worker not found, or not active.' });
    const prefix = randomBytes(5).toString('hex'); const key = `jdai_${prefix}_${randomBytes(24).toString('base64url')}`;
    await db.query('INSERT INTO ai_service_keys (workforce_profile_id, key_prefix, key_hash, scopes, created_by) VALUES ($1,$2,$3,$4,$5)', [p.data.profileId, prefix, sha(key), p.data.scopes, req.auth!.user.id]);
    await audit(db, { userId: req.auth!.user.id, action: 'ai.key_created', entity: 'ai_worker', entityId: String(p.data.profileId), ip: req.ip, meta: { scopes: p.data.scopes } });
    res.setHeader('Cache-Control', 'no-store'); res.status(201).json({ key });
  }));
  r.post('/ai/keys/:id/revoke', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id);
    const u = i.success ? await db.query('UPDATE ai_service_keys SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL RETURNING id', [i.data]) : null;
    if (!u?.rows.length) return void res.status(404).json({ error: 'Key not found or already revoked.' });
    await audit(db, { userId: req.auth!.user.id, action: 'ai.key_revoked', entityId: String(i.success && i.data), ip: req.ip }); res.json({ ok: true });
  }));
  r.get('/ai/activity', manage, wrap(async (_req, res) => {
    res.json({ activity: (await db.query(`SELECT l.method, l.path, l.status, l.created_at, w.display_name FROM ai_request_log l LEFT JOIN workforce_profiles w ON w.id = l.profile_id ORDER BY l.id DESC LIMIT 50`)).rows
      .map((a) => ({ name: a.display_name, method: a.method, path: a.path, status: a.status, at: a.created_at })) });
  }));
  return r;
}
