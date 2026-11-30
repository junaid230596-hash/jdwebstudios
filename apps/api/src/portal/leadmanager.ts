import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { wrap } from '../auth/middleware.js';
import { bad, idSchema, likeEscape, paging } from '../admin/common.js';
import { config } from '../config.js';
import { buildReport, parseRange } from '../lm/reports.js';
import { downloadExport, listExports, requestExport } from '../lm/exportroutes.js';
import { leadPayload, queueEvent } from '../lm/webhooks.js';

/**
 * Client-side Lead Manager. The workspace is found ONLY from the signed-in client's own company (req.clientId, set from the
 * server-side account link), never from the URL or body. Mounted after the portal's requireClient guard.
 */
export function portalLeadManagerRouter(db: Db) {
  const r = Router();
  const mine = async (req: Request) => (await db.query(`SELECT id, name, slug, status, access_mode, subdomain, allowed_origins, settings, monthly_lead_limit
    FROM lm_workspaces WHERE client_id = $1 AND kind = 'client' AND status <> 'archived'`, [req.clientId])).rows[0] ?? null;
  const need = async (req: Request, res: Response) => { const w = await mine(req); if (!w) res.status(404).json({ error: 'You do not have a Lead Manager workspace yet. Ask JD Web Studios to set one up.' }); return w; };
  const writable = (w: { status: string }, res: Response) => w.status === 'active' ? true : (res.status(403).json({ error: 'This workspace is paused. Contact JD Web Studios.' }), false);

  r.get('/lm/workspace', wrap(async (req, res) => {
    const w = await mine(req); if (!w) return void res.json({ workspace: null });
    const stages = (await db.query(`SELECT s.id, s.key, s.name, s.position, s.is_won, s.is_lost,
      (SELECT count(*)::int FROM lm_leads l WHERE l.stage_id = s.id AND l.workspace_id = s.workspace_id AND l.archived_at IS NULL) AS lead_count
      FROM lm_stages s WHERE s.workspace_id = $1 AND s.is_active ORDER BY s.position`, [w.id])).rows;
    const t = (await db.query(`SELECT count(*)::int AS total, count(*) FILTER (WHERE NOT is_read)::int AS unread,
      count(*) FILTER (WHERE next_follow_up IS NOT NULL AND next_follow_up <= now())::int AS follow_ups_due,
      count(*) FILTER (WHERE created_at >= date_trunc('month', now()))::int AS this_month FROM lm_leads WHERE workspace_id = $1 AND archived_at IS NULL`, [w.id])).rows[0];
    res.json({ workspace: { name: w.name, status: w.status }, stages, totals: { total: t.total, unread: t.unread, followUpsDue: t.follow_ups_due, thisMonth: t.this_month } });
  }));

  r.get('/lm/leads', wrap(async (req, res) => {
    const w = await need(req, res); if (!w) return;
    const { page, size, offset } = paging(req.query);
    const params: unknown[] = [w.id]; let where = 'l.workspace_id = $1 AND l.archived_at IS NULL';
    const stage = idSchema.safeParse(req.query.stageId); if (stage.success) { params.push(stage.data); where += ` AND l.stage_id = $${params.length}`; }
    if (req.query.unread === '1') where += ' AND NOT l.is_read';
    if (typeof req.query.q === 'string' && req.query.q.trim()) { params.push(`%${likeEscape(req.query.q.trim().slice(0, 100))}%`); where += ` AND (l.name ILIKE $${params.length} OR l.email ILIKE $${params.length} OR l.company ILIKE $${params.length} OR l.phone ILIKE $${params.length})`; }
    const total = Number((await db.query(`SELECT count(*) AS n FROM lm_leads l WHERE ${where}`, params)).rows[0].n);
    const rows = (await db.query(`SELECT l.id, l.name, l.email, l.phone, l.company, l.source, l.priority, l.is_read, l.next_follow_up, l.created_at, s.name AS stage_name, s.key AS stage_key
      FROM lm_leads l JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id WHERE ${where} ORDER BY l.created_at DESC LIMIT ${size} OFFSET ${offset}`, params)).rows;
    res.json({ leads: rows, total, page, pageSize: size });
  }));

  r.get('/lm/leads/:id', wrap(async (req, res) => {
    const w = await need(req, res); if (!w) return; const id = idSchema.safeParse(req.params.id);
    const lead = id.success ? (await db.query(`SELECT l.id, l.name, l.email, l.phone, l.company, l.website, l.message, l.source, l.source_detail, l.priority, l.is_read, l.tags, l.custom, l.next_follow_up, l.consent, l.stage_id, l.created_at, s.name AS stage_name
      FROM lm_leads l JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id WHERE l.id = $1 AND l.workspace_id = $2 AND l.archived_at IS NULL`, [id.data, w.id])).rows[0] : null;
    if (!lead) return void res.status(404).json({ error: 'Lead not found.' });
    const activities = (await db.query(`SELECT id, type, body, created_at, (user_id IS NOT NULL AND user_id = $3) AS mine FROM lm_lead_activities WHERE lead_id = $1 AND workspace_id = $2 ORDER BY id DESC LIMIT 100`, [lead.id, w.id, req.auth!.user.id])).rows;
    res.json({ lead, activities });
  }));

  const patchLead = z.object({ stageId: idSchema.optional(), priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    nextFollowUp: z.string().datetime({ offset: true }).nullable().optional(), isRead: z.boolean().optional() }).strict();
  r.patch('/lm/leads/:id', wrap(async (req, res) => {
    const w = await need(req, res); if (!w || !writable(w, res)) return; const id = idSchema.safeParse(req.params.id);
    const p = patchLead.safeParse(req.body); if (!id.success) return void res.status(404).json({ error: 'Lead not found.' });
    if (!p.success || !Object.keys(p.data).length) return void res.status(400).json({ error: p.success ? 'Nothing to change.' : p.error.issues[0].message });
    const d = p.data;
    if (!(await db.query('SELECT 1 FROM lm_leads WHERE id = $1 AND workspace_id = $2 AND archived_at IS NULL', [id.data, w.id])).rowCount) return void res.status(404).json({ error: 'Lead not found.' });
    let stageName: string | null = null;
    if (d.stageId !== undefined) {
      const s = (await db.query('SELECT name FROM lm_stages WHERE id = $1 AND workspace_id = $2 AND is_active', [d.stageId, w.id])).rows[0];
      if (!s) return void res.status(400).json({ error: 'Choose one of your pipeline stages.' }); stageName = s.name;
    }
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE lm_leads SET stage_id = COALESCE($1,stage_id), priority = COALESCE($2,priority), next_follow_up = CASE WHEN $3 THEN $4::timestamptz ELSE next_follow_up END,
        is_read = COALESCE($5,is_read), updated_at = now() WHERE id = $6 AND workspace_id = $7`, [d.stageId ?? null, d.priority ?? null, 'nextFollowUp' in d, d.nextFollowUp ?? null, d.isRead ?? null, id.data, w.id]);
      if (stageName) await tx.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'stage_change',$4)`, [w.id, id.data, req.auth!.user.id, `Moved to ${stageName}`]);
      if ('nextFollowUp' in d) await tx.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'follow_up',$4)`, [w.id, id.data, req.auth!.user.id, d.nextFollowUp ? 'Follow-up scheduled' : 'Follow-up cleared']);
    });
    if (stageName) { const pl = await leadPayload(db, Number(w.id), id.data); if (pl) await queueEvent(db, Number(w.id), 'lead.stage_changed', pl); }
    await audit(db, { userId: req.auth!.user.id, action: 'leadmanager.client_lead_updated', entity: 'lm_lead', entityId: String(id.data), ip: req.ip, meta: { workspaceId: w.id, fields: Object.keys(d) } });
    res.json({ ok: true });
  }));

  r.post('/lm/leads/:id/notes', wrap(async (req, res) => {
    const w = await need(req, res); if (!w || !writable(w, res)) return; const id = idSchema.safeParse(req.params.id);
    const p = z.object({ body: z.string().trim().min(1).max(2000), type: z.enum(['note', 'call', 'email', 'meeting']).default('note') }).strict().safeParse(req.body);
    if (!id.success || !(await db.query('SELECT 1 FROM lm_leads WHERE id = $1 AND workspace_id = $2 AND archived_at IS NULL', [id.data, w.id])).rowCount) return void res.status(404).json({ error: 'Lead not found.' });
    if (!p.success) return void bad(res, p.error);
    await db.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,$4,$5)`, [w.id, id.data, req.auth!.user.id, p.data.type, p.data.body]);
    res.status(201).json({ ok: true });
  }));

  // Read-only view of how the website is connected. Keys are issued by JD Web Studios, never shown here.
  r.get('/lm/integration', wrap(async (req, res) => {
    const w = await need(req, res); if (!w) return;
    const creds = (await db.query(`SELECT label, key_prefix, scopes, status, last_used_at, created_at FROM lm_api_credentials WHERE workspace_id = $1 ORDER BY id DESC`, [w.id])).rows;
    const logs = (await db.query(`SELECT channel, outcome, reason, created_at FROM lm_integration_logs WHERE workspace_id = $1 ORDER BY id DESC LIMIT 20`, [w.id])).rows;
    res.json({ endpoint: `${config.API_PUBLIC_URL.replace(/\/$/, '')}/api/lm/intake`, allowedWebsites: w.allowed_origins, notifyEmails: w.settings?.notifyEmails ?? [], webhookCount: (await db.query('SELECT count(*)::int AS n FROM lm_webhooks WHERE workspace_id = $1 AND is_active', [w.id])).rows[0].n, accessMode: w.access_mode, subdomain: w.subdomain, credentials: creds, recentActivity: logs });
  }));
  r.get('/lm/report', wrap(async (req, res) => {
    const w = await need(req, res); if (!w) return; const range = parseRange(req.query); if ('error' in range) return void res.status(400).json({ error: range.error });
    res.json({ ...(await buildReport(db, [Number(w.id)], range.from, range.to)), workspace: { name: w.name } });
  }));
  // Exports of personal data always wait for approval by the JD Web Studios founder; the file can be downloaded once, within 48 hours.
  r.post('/lm/exports', wrap(async (req, res) => { const w = await need(req, res); if (!w || !writable(w, res)) return; await requestExport(db, req, res, w, 'client', false); }));
  r.get('/lm/exports', wrap(async (req, res) => { const w = await need(req, res); if (!w) return; res.json({ exports: (await listExports(db, w)) }); }));
  r.get('/lm/exports/:eid/download', wrap(async (req, res) => { const w = await need(req, res); if (!w) return; await downloadExport(db, req, res, w); }));
  return r;
}
