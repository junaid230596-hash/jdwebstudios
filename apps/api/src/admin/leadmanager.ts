import { Router } from 'express';
import { z } from 'zod';
import { randomBytes } from 'node:crypto';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { hashToken, newToken } from '../auth/password.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { activeInternalUser, bad, idSchema, likeEscape, paging } from './common.js';
import { config } from '../config.js';
import { EVENTS, assertPublicUrl, attemptDelivery, leadPayload, queueEvent, type DeliverDeps } from '../lm/webhooks.js';
import { encrypt, encryptionKey } from '../lm/crypto.js';

/** An origin is scheme + host (+ port) only. https required, except localhost for development. */
export function normalizeOrigin(v: string): string | null {
  try {
    const u = new URL(v);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (!(u.protocol === 'https:' || (u.protocol === 'http:' && local))) return null;
    return u.origin;
  } catch { return null; }
}
const originList = z.array(z.string().max(200)).max(20).transform((a, ctx) => {
  const out = a.map((o) => normalizeOrigin(o));
  if (out.some((o) => o === null)) { ctx.addIssue({ code: 'custom', message: 'Each allowed website must be an https address such as https://example.com' }); return z.NEVER; }
  return [...new Set(out as string[])];
});
const slug = z.string().trim().toLowerCase().regex(/^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$/, 'Use lowercase letters, numbers and hyphens');
const isDup = (e: unknown) => /duplicate key|unique/i.test(e instanceof Error ? e.message : String(e)) || (e as { code?: string })?.code === '23505';
export const SCOPES = ['leads:create', 'leads:embed'] as const;

export function leadManagerRouter(db: Db, deliver: DeliverDeps = {}) {
  const r = Router();
  const uid = (req: { auth?: { user: { id: string } } }) => req.auth!.user.id;
  const workspace = async (idRaw: unknown) => {
    const id = idSchema.safeParse(idRaw);
    return id.success ? (await db.query('SELECT * FROM lm_workspaces WHERE id = $1', [id.data])).rows[0] ?? null : null;
  };

  r.get('/lm/workspaces', requirePermission('leadmanager.read'), wrap(async (_req, res) => {
    const q = await db.query(`SELECT w.id, w.name, w.slug, w.kind, w.status, w.access_mode, w.subdomain, w.client_id, c.name AS client_name,
      (SELECT count(*)::int FROM lm_leads l WHERE l.workspace_id = w.id AND l.archived_at IS NULL) AS lead_count,
      (SELECT count(*)::int FROM lm_leads l WHERE l.workspace_id = w.id AND NOT l.is_read AND l.archived_at IS NULL) AS unread_count
      FROM lm_workspaces w LEFT JOIN clients c ON c.id = w.client_id ORDER BY w.created_at DESC`);
    res.json({ workspaces: q.rows });
  }));

  const createWs = z.object({ clientId: idSchema, name: z.string().trim().min(2).max(150), slug, accessMode: z.enum(['same_domain', 'subdomain']).default('same_domain'),
    subdomain: slug.optional(), allowedOrigins: originList.default([]), monthlyLeadLimit: z.number().int().positive().max(1_000_000).nullable().optional() }).strict();
  r.post('/lm/workspaces', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const p = createWs.safeParse(req.body); if (!p.success) return void bad(res, p.error);
    const d = p.data;
    if (d.accessMode === 'subdomain' && !d.subdomain) return void res.status(400).json({ error: 'Choose a subdomain for subdomain access.' });
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1 AND archived_at IS NULL', [d.clientId])).rowCount) return void res.status(400).json({ error: 'Choose an active client.' });
    try {
      const id = await db.transaction(async (tx) => {
        const ins = await tx.query(`INSERT INTO lm_workspaces (client_id, kind, name, slug, access_mode, subdomain, allowed_origins, monthly_lead_limit, created_by)
          VALUES ($1,'client',$2,$3,$4,$5,$6::jsonb,$7,$8) RETURNING id`,
          [d.clientId, d.name, d.slug, d.accessMode, d.subdomain ?? null, JSON.stringify(d.allowedOrigins), d.monthlyLeadLimit ?? null, uid(req)]);
        await tx.query('SELECT lm_seed_default_stages($1)', [ins.rows[0].id]);
        return Number(ins.rows[0].id);
      });
      await audit(db, { userId: uid(req), action: 'leadmanager.workspace_created', entity: 'lm_workspace', entityId: String(id), ip: req.ip });
      res.status(201).json({ id });
    } catch (e) {
      if (isDup(e)) return void res.status(409).json({ error: 'That client already has a workspace, or the name/subdomain is taken.' });
      throw e;
    }
  }));

  const patchWs = z.object({ name: z.string().trim().min(2).max(150).optional(), status: z.enum(['active', 'suspended', 'archived']).optional(),
    allowedOrigins: originList.optional(), monthlyLeadLimit: z.number().int().positive().max(1_000_000).nullable().optional(),
    requireConsent: z.boolean().optional(), notifyEmails: z.array(z.string().trim().toLowerCase().email().max(254)).max(5).optional() }).strict();
  r.patch('/lm/workspaces/:id', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    const p = patchWs.safeParse(req.body); if (!p.success || !Object.keys(p.data).length) return void res.status(400).json({ error: p.success ? 'Nothing to change.' : p.error.issues[0].message });
    const d = p.data;
    const settings = { ...(ws.settings ?? {}), ...(d.requireConsent === undefined ? {} : { requireConsent: d.requireConsent }), ...(d.notifyEmails === undefined ? {} : { notifyEmails: [...new Set(d.notifyEmails)] }) };
    await db.query(`UPDATE lm_workspaces SET name = COALESCE($1,name), status = COALESCE($2,status), allowed_origins = COALESCE($3::jsonb,allowed_origins),
      monthly_lead_limit = CASE WHEN $4 THEN $5 ELSE monthly_lead_limit END, settings = $6::jsonb, updated_at = now() WHERE id = $7`,
      [d.name ?? null, d.status ?? null, d.allowedOrigins ? JSON.stringify(d.allowedOrigins) : null, 'monthlyLeadLimit' in d, d.monthlyLeadLimit ?? null, JSON.stringify(settings), ws.id]);
    await audit(db, { userId: uid(req), action: 'leadmanager.workspace_updated', entity: 'lm_workspace', entityId: String(ws.id), ip: req.ip, meta: { fields: Object.keys(d) } });
    res.json({ ok: true });
  }));

  // ---------- credentials (shown once, stored as a hash) ----------
  const issue = async (tx: Db, workspaceId: number, label: string, scopes: string[], by: string) => {
    const prefix = `jdlm_${randomBytes(5).toString('hex')}`;
    const key = `${prefix}_${newToken()}`;
    const ins = await tx.query(`INSERT INTO lm_api_credentials (workspace_id,label,key_prefix,secret_hash,scopes,created_by) VALUES ($1,$2,$3,$4,$5::jsonb,$6) RETURNING id`,
      [workspaceId, label, prefix, hashToken(key), JSON.stringify(scopes), by]);
    return { id: Number(ins.rows[0].id), key };
  };
  r.get('/lm/workspaces/:id/credentials', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    const q = await db.query(`SELECT id, label, key_prefix, scopes, status, last_used_at, created_at, revoked_at FROM lm_api_credentials WHERE workspace_id = $1 ORDER BY id DESC`, [ws.id]);
    res.json({ credentials: q.rows });
  }));
  const credSchema = z.object({ label: z.string().trim().min(2).max(80), scopes: z.array(z.enum(SCOPES)).min(1).max(2).default(['leads:create']) }).strict();
  r.post('/lm/workspaces/:id/credentials', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    const p = credSchema.safeParse(req.body); if (!p.success) return void bad(res, p.error);
    if (p.data.scopes.includes('leads:embed') && !(ws.allowed_origins as string[]).length)
      return void res.status(400).json({ error: 'Add the client website address to Allowed websites before creating a browser (embed) key.' });
    const c = await issue(db, ws.id, p.data.label, p.data.scopes, uid(req));
    await audit(db, { userId: uid(req), action: 'leadmanager.credential_created', entity: 'lm_api_credential', entityId: String(c.id), ip: req.ip, meta: { workspaceId: ws.id } });
    res.status(201).json({ id: c.id, key: c.key, note: 'Copy this key now. It cannot be shown again.' });
  }));
  r.post('/lm/workspaces/:id/credentials/:cid/regenerate', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); const cid = idSchema.safeParse(req.params.cid);
    if (!ws || !cid.success) return void res.status(404).json({ error: 'Credential not found.' });
    const old = (await db.query(`SELECT label, scopes FROM lm_api_credentials WHERE id = $1 AND workspace_id = $2 AND status = 'active'`, [cid.data, ws.id])).rows[0];
    if (!old) return void res.status(404).json({ error: 'Credential not found.' });
    const c = await db.transaction(async (tx) => {
      await tx.query(`UPDATE lm_api_credentials SET status = 'revoked', revoked_at = now() WHERE id = $1`, [cid.data]);
      return issue(tx, ws.id, old.label, old.scopes, uid(req));
    });
    await audit(db, { userId: uid(req), action: 'leadmanager.credential_regenerated', entity: 'lm_api_credential', entityId: String(cid.data), ip: req.ip, meta: { workspaceId: ws.id, newId: c.id } });
    res.status(201).json({ id: c.id, key: c.key, note: 'The old key no longer works. Copy this key now; it cannot be shown again.' });
  }));
  r.post('/lm/workspaces/:id/credentials/:cid/revoke', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); const cid = idSchema.safeParse(req.params.cid);
    if (!ws || !cid.success) return void res.status(404).json({ error: 'Credential not found.' });
    const q = await db.query(`UPDATE lm_api_credentials SET status = 'revoked', revoked_at = now() WHERE id = $1 AND workspace_id = $2 AND status = 'active' RETURNING id`, [cid.data, ws.id]);
    if (!q.rowCount) return void res.status(404).json({ error: 'Credential not found.' });
    await audit(db, { userId: uid(req), action: 'leadmanager.credential_revoked', entity: 'lm_api_credential', entityId: String(cid.data), ip: req.ip, meta: { workspaceId: ws.id } });
    res.json({ ok: true });
  }));

  r.get('/lm/workspaces/:id/integration-logs', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    const q = await db.query(`SELECT id, credential_id, channel, outcome, http_status, reason, lead_id, created_at FROM lm_integration_logs WHERE workspace_id = $1 ORDER BY id DESC LIMIT 100`, [ws.id]);
    res.json({ logs: q.rows });
  }));

  // Copy-paste instructions for the client's developer. Contains a placeholder, never a real key.
  r.get('/lm/workspaces/:id/snippet', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    const endpoint = `${config.API_PUBLIC_URL.replace(/\/$/, '')}/api/lm/intake`;
    const curl = `curl -X POST ${endpoint} \\\n  -H "Authorization: Bearer YOUR_API_KEY" -H "Content-Type: application/json" \\\n  -d '{"name":"Asha Rao","email":"asha@example.com","message":"I would like a quote","externalId":"order-1001"}'`;
    const html = `<form id="jd-lead-form">\n  <input name="name" required placeholder="Your name">\n  <input name="email" type="email" placeholder="Email">\n  <input name="phone" placeholder="Phone">\n  <textarea name="message" placeholder="How can we help?"></textarea>\n  <input name="_hp" style="display:none" tabindex="-1" autocomplete="off">\n  <button>Send</button>\n</form>\n<script>\ndocument.getElementById('jd-lead-form').addEventListener('submit', async (e) => {\n  e.preventDefault();\n  const body = Object.fromEntries(new FormData(e.target));\n  const r = await fetch('${endpoint}', { method: 'POST',\n    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer YOUR_EMBED_KEY' }, body: JSON.stringify(body) });\n  alert(r.ok ? 'Thank you! We will be in touch.' : 'Sorry, something went wrong.');\n});\n</script>`;
    res.json({ endpoint, curl, html, note: 'Replace YOUR_API_KEY (server use) or YOUR_EMBED_KEY (browser form, needs Allowed websites) with a key created for this workspace.' });
  }));

  // ---------- staff view of a workspace's leads ----------
  r.get('/lm/workspaces/:id/leads', requirePermission('leadmanager.read'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    const { page, size, offset } = paging(req.query);
    const params: unknown[] = [ws.id]; let where = 'l.workspace_id = $1 AND l.archived_at IS NULL';
    const stage = idSchema.safeParse(req.query.stageId); if (stage.success) { params.push(stage.data); where += ` AND l.stage_id = $${params.length}`; }
    if (typeof req.query.q === 'string' && req.query.q.trim()) { params.push(`%${likeEscape(req.query.q.trim().slice(0, 100))}%`); where += ` AND (l.name ILIKE $${params.length} OR l.email ILIKE $${params.length} OR l.company ILIKE $${params.length})`; }
    const total = Number((await db.query(`SELECT count(*) AS n FROM lm_leads l WHERE ${where}`, params)).rows[0].n);
    const rows = (await db.query(`SELECT l.id, l.name, l.email, l.phone, l.company, l.message, l.source, l.priority, l.is_read, l.tags, l.next_follow_up, l.assigned_to, l.created_at, s.name AS stage_name, s.key AS stage_key
      FROM lm_leads l JOIN lm_stages s ON s.id = l.stage_id AND s.workspace_id = l.workspace_id WHERE ${where} ORDER BY l.created_at DESC LIMIT ${size} OFFSET ${offset}`, params)).rows;
    res.json({ leads: rows, total, page, pageSize: size });
  }));
  const patchLead = z.object({ stageId: idSchema.optional(), assignedTo: z.string().uuid().nullable().optional(), priority: z.enum(['low', 'normal', 'high', 'urgent']).optional(),
    nextFollowUp: z.string().datetime({ offset: true }).nullable().optional(), isRead: z.boolean().optional() }).strict();
  r.patch('/lm/workspaces/:id/leads/:leadId', requirePermission('leadmanager.read'), wrap(async (req, res) => {
    // Working a lead (stage, assignee, follow-up) is allowed for staff with Lead Manager access.
    const ws = await workspace(req.params.id); const lid = idSchema.safeParse(req.params.leadId);
    if (!ws || !lid.success) return void res.status(404).json({ error: 'Lead not found.' });
    const p = patchLead.safeParse(req.body); if (!p.success || !Object.keys(p.data).length) return void res.status(400).json({ error: p.success ? 'Nothing to change.' : p.error.issues[0].message });
    const d = p.data;
    const lead = (await db.query('SELECT id, stage_id FROM lm_leads WHERE id = $1 AND workspace_id = $2', [lid.data, ws.id])).rows[0];
    if (!lead) return void res.status(404).json({ error: 'Lead not found.' });
    let stageName: string | null = null;
    if (d.stageId !== undefined) {
      const s = (await db.query('SELECT name FROM lm_stages WHERE id = $1 AND workspace_id = $2 AND is_active', [d.stageId, ws.id])).rows[0];
      if (!s) return void res.status(400).json({ error: 'Choose a stage from this workspace.' });
      stageName = s.name;
    }
    if (d.assignedTo && !(await activeInternalUser(db, d.assignedTo))) return void res.status(400).json({ error: 'Choose an active team member.' });
    await db.transaction(async (tx) => {
      await tx.query(`UPDATE lm_leads SET stage_id = COALESCE($1,stage_id), assigned_to = CASE WHEN $2 THEN $3::uuid ELSE assigned_to END, priority = COALESCE($4,priority),
        next_follow_up = CASE WHEN $5 THEN $6::timestamptz ELSE next_follow_up END, is_read = COALESCE($7,is_read), updated_at = now() WHERE id = $8 AND workspace_id = $9`,
        [d.stageId ?? null, 'assignedTo' in d, d.assignedTo ?? null, d.priority ?? null, 'nextFollowUp' in d, d.nextFollowUp ?? null, d.isRead ?? null, lid.data, ws.id]);
      if (stageName) await tx.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'stage_change',$4)`, [ws.id, lid.data, uid(req), `Moved to ${stageName}`]);
      if ('assignedTo' in d) await tx.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,'assignment',$4)`, [ws.id, lid.data, uid(req), d.assignedTo ? 'Lead assigned' : 'Lead unassigned']);
    });
    if (stageName) { const pl = await leadPayload(db, Number(ws.id), lid.data); if (pl) await queueEvent(db, Number(ws.id), 'lead.stage_changed', pl); }
    await audit(db, { userId: uid(req), action: 'leadmanager.lead_updated', entity: 'lm_lead', entityId: String(lid.data), ip: req.ip, meta: { workspaceId: ws.id, fields: Object.keys(d) } });
    res.json({ ok: true });
  }));
  r.post('/lm/workspaces/:id/leads/:leadId/notes', requirePermission('leadmanager.read'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); const lid = idSchema.safeParse(req.params.leadId);
    const p = z.object({ body: z.string().trim().min(1).max(2000), type: z.enum(['note', 'call', 'email', 'meeting']).default('note') }).strict().safeParse(req.body);
    if (!ws || !lid.success) return void res.status(404).json({ error: 'Lead not found.' });
    if (!p.success) return void bad(res, p.error);
    if (!(await db.query('SELECT 1 FROM lm_leads WHERE id = $1 AND workspace_id = $2', [lid.data, ws.id])).rowCount) return void res.status(404).json({ error: 'Lead not found.' });
    await db.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, user_id, type, body) VALUES ($1,$2,$3,$4,$5)`, [ws.id, lid.data, uid(req), p.data.type, p.data.body]);
    res.status(201).json({ ok: true });
  }));
  // Settings the staff screen needs (allowed websites, notification emails).
  r.get('/lm/workspaces/:id/settings', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    res.json({ allowedOrigins: ws.allowed_origins, notifyEmails: ws.settings?.notifyEmails ?? [], requireConsent: !!ws.settings?.requireConsent, monthlyLeadLimit: ws.monthly_lead_limit, status: ws.status });
  }));

  // ---------- outgoing webhooks ----------
  const hookCols = `id, url, events, is_active, consecutive_failures, disabled_reason, created_at`;
  r.get('/lm/workspaces/:id/webhooks', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    res.json({ webhooks: (await db.query(`SELECT ${hookCols} FROM lm_webhooks WHERE workspace_id = $1 ORDER BY id DESC`, [ws.id])).rows, events: EVENTS });
  }));
  const hookSchema = z.object({ url: z.string().trim().max(500), events: z.array(z.enum(EVENTS)).min(1).default(['lead.created']) }).strict();
  r.post('/lm/workspaces/:id/webhooks', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const ws = await workspace(req.params.id); if (!ws) return void res.status(404).json({ error: 'Workspace not found.' });
    const p = hookSchema.safeParse(req.body); if (!p.success) return void bad(res, p.error);
    const key = encryptionKey(); if (!key) return void res.status(503).json({ error: 'Webhook signing is not set up on the server (LM_ENCRYPTION_KEY).' });
    if ((await db.query('SELECT count(*)::int AS n FROM lm_webhooks WHERE workspace_id = $1', [ws.id])).rows[0].n >= 5) return void res.status(400).json({ error: 'A workspace can have at most 5 webhooks.' });
    try { await assertPublicUrl(p.data.url, deliver.resolve); } catch (e) { return void res.status(400).json({ error: (e as Error).message }); }
    const secret = `whsec_${randomBytes(24).toString('base64url')}`;
    const ins = await db.query(`INSERT INTO lm_webhooks (workspace_id, url, events, signing_secret_enc, created_by) VALUES ($1,$2,$3::jsonb,$4,$5) RETURNING id`, [ws.id, p.data.url, JSON.stringify(p.data.events), encrypt(secret, key), uid(req)]);
    await audit(db, { userId: uid(req), action: 'leadmanager.webhook_created', entity: 'lm_webhook', entityId: String(ins.rows[0].id), ip: req.ip, meta: { workspaceId: ws.id } });
    res.status(201).json({ id: Number(ins.rows[0].id), signingSecret: secret, note: 'Copy the signing secret now. It cannot be shown again.' });
  }));
  const hookOf = async (req: { params: Record<string, string> }) => { const ws = await workspace(req.params.id); const h = idSchema.safeParse(req.params.wid);
    return ws && h.success ? { ws, hid: h.data, row: (await db.query('SELECT id FROM lm_webhooks WHERE id = $1 AND workspace_id = $2', [h.data, ws.id])).rows[0] } : null; };
  r.patch('/lm/workspaces/:id/webhooks/:wid', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const h = await hookOf(req); if (!h?.row) return void res.status(404).json({ error: 'Webhook not found.' });
    const p = z.object({ isActive: z.boolean().optional(), events: z.array(z.enum(EVENTS)).min(1).optional() }).strict().safeParse(req.body);
    if (!p.success || !Object.keys(p.data).length) return void res.status(400).json({ error: p.success ? 'Nothing to change.' : p.error.issues[0].message });
    await db.query(`UPDATE lm_webhooks SET is_active = COALESCE($1,is_active), events = COALESCE($2::jsonb,events), consecutive_failures = CASE WHEN $1 THEN 0 ELSE consecutive_failures END, disabled_reason = CASE WHEN $1 THEN NULL ELSE disabled_reason END WHERE id = $3 AND workspace_id = $4`,
      [p.data.isActive ?? null, p.data.events ? JSON.stringify(p.data.events) : null, h.hid, h.ws.id]);
    await audit(db, { userId: uid(req), action: 'leadmanager.webhook_updated', entity: 'lm_webhook', entityId: String(h.hid), ip: req.ip, meta: { workspaceId: h.ws.id } });
    res.json({ ok: true });
  }));
  r.delete('/lm/workspaces/:id/webhooks/:wid', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const h = await hookOf(req); if (!h?.row) return void res.status(404).json({ error: 'Webhook not found.' });
    await db.query('DELETE FROM lm_webhooks WHERE id = $1 AND workspace_id = $2', [h.hid, h.ws.id]);
    await audit(db, { userId: uid(req), action: 'leadmanager.webhook_deleted', entity: 'lm_webhook', entityId: String(h.hid), ip: req.ip, meta: { workspaceId: h.ws.id } });
    res.json({ ok: true });
  }));
  r.post('/lm/workspaces/:id/webhooks/:wid/test', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const h = await hookOf(req); if (!h?.row) return void res.status(404).json({ error: 'Webhook not found.' });
    const ins = await db.query(`INSERT INTO lm_webhook_deliveries (workspace_id, webhook_id, event, outcome, payload, next_attempt_at) VALUES ($1,$2,'webhook.test','pending',$3::jsonb, now()) RETURNING id`,
      [h.ws.id, h.hid, JSON.stringify({ event: 'webhook.test', createdAt: new Date().toISOString(), data: { message: 'This is a test from JD Web Studios Lead Manager.' } })]);
    const outcome = await attemptDelivery(db, Number(ins.rows[0].id), deliver);
    const d = (await db.query('SELECT http_status, error FROM lm_webhook_deliveries WHERE id = $1', [ins.rows[0].id])).rows[0];
    res.json({ outcome, httpStatus: d.http_status, error: d.error });
  }));
  r.get('/lm/workspaces/:id/webhooks/:wid/deliveries', requirePermission('leadmanager.manage'), wrap(async (req, res) => {
    const h = await hookOf(req); if (!h?.row) return void res.status(404).json({ error: 'Webhook not found.' });
    res.json({ deliveries: (await db.query(`SELECT id, event, outcome, http_status, attempt, error, created_at, delivered_at, next_attempt_at FROM lm_webhook_deliveries WHERE webhook_id = $1 AND workspace_id = $2 ORDER BY id DESC LIMIT 50`, [h.hid, h.ws.id])).rows });
  }));
  return r;
}
