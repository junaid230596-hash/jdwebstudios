import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Db } from './db.js';
import { hashToken } from './auth/password.js';
import { emptyToUndef } from './admin/common.js';
import { leadPayload, queueEvent } from './lm/webhooks.js';
import { queueNewLeadEmail } from './lm/notify.js';

const opt = <T extends z.ZodTypeAny>(s: T) => z.preprocess(emptyToUndef, s.optional()) as unknown as z.ZodOptional<T>; // blank form fields count as not sent
const body = z.object({
  name: z.string().trim().min(1).max(100),
  email: opt(z.string().trim().toLowerCase().email().max(254)),
  phone: opt(z.string().trim().regex(/^[0-9+()\-\s]{7,20}$/, 'Invalid phone')),
  company: opt(z.string().trim().max(150)),
  website: opt(z.string().trim().max(300)),
  message: opt(z.string().trim().max(4000)),
  externalId: opt(z.string().trim().max(120)),
  sourceDetail: opt(z.string().trim().max(200)),
  consent: z.boolean().optional(),
  consentText: opt(z.string().trim().max(500)),
  custom: z.record(z.string(), z.union([z.string().max(500), z.number(), z.boolean()])).optional(),
  _hp: z.string().optional(),
}).strict().refine((b) => b.email || b.phone, { message: 'Provide an email or a phone number.' });

const ipHash = (ip: string | undefined) => createHash('sha256').update(`lm-ip:${ip ?? ''}`).digest('hex').slice(0, 32);
const KEY = /^Bearer (jdlm_([0-9a-f]{10})_[A-Za-z0-9_-]{20,})$/;

/** Public lead intake for client websites. Authenticated by a workspace key; one key can only ever write to its own workspace. */
export function lmIntakeRouter(db: Db, limitPerMinute = 30) {
  const r = Router();
  r.use(rateLimit({ windowMs: 60_000, limit: limitPerMinute, standardHeaders: true, legacyHeaders: false,
    keyGenerator: (req) => `${KEY.exec(String(req.headers.authorization ?? ''))?.[2] ?? 'anon'}:${req.ip}`,
    message: { error: 'Too many requests. Please slow down.' } }));

  r.post('/intake', async (req, res, next) => {
    try {
      const m = KEY.exec(String(req.headers.authorization ?? ''));
      const cred = m ? (await db.query(`SELECT c.id, c.workspace_id, c.secret_hash, c.scopes, w.status AS ws_status, w.allowed_origins, w.settings, w.monthly_lead_limit
        FROM lm_api_credentials c JOIN lm_workspaces w ON w.id = c.workspace_id WHERE c.key_prefix = $1 AND c.status = 'active'`, [`jdlm_${m[2]}`])).rows[0] : null;
      const good = !!cred && timingSafeEqual(Buffer.from(hashToken(m![1]), 'hex'), Buffer.from(cred.secret_hash, 'hex'));
      if (!good) return void res.status(401).json({ error: 'Invalid or revoked key.' });

      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
      const channel = origin ? 'embed_form' : 'api';
      const ws = cred.workspace_id as number;
      const ip = ipHash(req.ip);
      const log = (outcome: string, status: number, reason?: string, leadId?: number) =>
        db.query(`INSERT INTO lm_integration_logs (workspace_id, credential_id, channel, outcome, http_status, reason, lead_id, ip_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [ws, cred.id, channel, outcome, status, reason ?? null, leadId ?? null, ip]).catch(() => undefined);

      if (cred.ws_status !== 'active') { await log('rejected', 403, 'workspace not active'); return void res.status(403).json({ error: 'This workspace is not accepting leads.' }); }
      const scopes = cred.scopes as string[];
      if (origin) {
        if (!scopes.includes('leads:embed') || !(cred.allowed_origins as string[]).includes(origin)) { await log('rejected', 403, 'origin not allowed'); return void res.status(403).json({ error: 'This website is not allowed to use this key.' }); }
      } else if (!scopes.includes('leads:create')) { await log('rejected', 403, 'scope'); return void res.status(403).json({ error: 'This key cannot be used from a server.' }); }

      if (typeof req.body?._hp === 'string' && req.body._hp.length > 0) { await log('spam', 201, 'honeypot'); return void res.status(201).json({ ok: true }); }
      const p = body.safeParse(req.body);
      if (!p.success) { await log('rejected', 400, p.error.issues[0].message.slice(0, 200)); return void res.status(400).json({ error: p.error.issues[0].message }); }
      const d = p.data;
      if ((cred.settings as { requireConsent?: boolean })?.requireConsent && d.consent !== true) { await log('rejected', 400, 'consent required'); return void res.status(400).json({ error: 'Consent is required.' }); }

      // Custom fields: only fields the workspace defined, with the right type; required ones must be present.
      const defs = (await db.query('SELECT key, field_type, options, is_required FROM lm_custom_fields WHERE workspace_id = $1', [ws])).rows;
      const custom: Record<string, string | number | boolean> = {};
      for (const [k, v] of Object.entries(d.custom ?? {})) {
        const def = defs.find((x) => x.key === k);
        const okType = def && ((def.field_type === 'number' && typeof v === 'number') || (def.field_type === 'boolean' && typeof v === 'boolean')
          || (def.field_type === 'select' && typeof v === 'string' && (def.options as string[]).includes(v))
          || ((def.field_type === 'text' || def.field_type === 'date') && typeof v === 'string'));
        if (!okType) { await log('rejected', 400, `custom field ${k.slice(0, 40)}`); return void res.status(400).json({ error: `Custom field "${k.slice(0, 40)}" is not valid.` }); }
        custom[k] = v;
      }
      const missing = defs.find((x) => x.is_required && !(x.key in custom));
      if (missing) { await log('rejected', 400, `missing ${missing.key}`); return void res.status(400).json({ error: `Custom field "${missing.key}" is required.` }); }

      const outcome = await db.transaction(async (tx) => {
      // Retry of the same submission, or the same person again: do not create a second lead.
      const dedupeKey = d.email ?? (d.phone ? d.phone.replace(/\D/g, '').slice(-10) : null);
      // Two submissions of the same person/external id arriving at the same moment must not both create a lead: take a lock per key (always in the same order) for the check-and-insert.
      for (const k of [d.externalId ? `x:${d.externalId}` : null, dedupeKey ? `d:${dedupeKey}` : null].filter((x): x is string => !!x).sort()) await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`lmlead:${ws}:${k}`]);
      const existing = (d.externalId ? (await tx.query('SELECT id FROM lm_leads WHERE workspace_id = $1 AND external_id = $2', [ws, d.externalId])).rows[0] : null)
        ?? (dedupeKey ? (await tx.query('SELECT id FROM lm_leads WHERE workspace_id = $1 AND dedupe_key = $2 AND archived_at IS NULL ORDER BY id LIMIT 1', [ws, dedupeKey])).rows[0] : null);
      if (existing) {
        if (!d.externalId || !(await tx.query('SELECT 1 FROM lm_leads WHERE workspace_id = $1 AND external_id = $2', [ws, d.externalId])).rowCount)
          await tx.query(`INSERT INTO lm_lead_activities (workspace_id, lead_id, type, body) VALUES ($1,$2,'system',$3)`, [ws, existing.id, `Submitted again from ${channel}${d.message ? `: ${d.message}` : ''}`.slice(0, 2000)]);
        await tx.query('UPDATE lm_leads SET is_read = false, updated_at = now() WHERE id = $1 AND workspace_id = $2', [existing.id, ws]);
        return { kind: 'duplicate' as const, id: Number(existing.id) };
      }

      if (cred.monthly_lead_limit) {
        const n = Number((await tx.query(`SELECT count(*) AS n FROM lm_leads WHERE workspace_id = $1 AND created_at >= date_trunc('month', now())`, [ws])).rows[0].n);
        if (n >= cred.monthly_lead_limit) return { kind: 'limit' as const };
      }
      const stage = (await tx.query('SELECT id FROM lm_stages WHERE workspace_id = $1 AND is_active AND NOT is_won AND NOT is_lost ORDER BY position LIMIT 1', [ws])).rows[0];
      if (!stage) return { kind: 'nostage' as const };
      const ins = await tx.query(`INSERT INTO lm_leads (workspace_id, stage_id, name, email, phone, company, website, message, source, source_detail, external_id, custom, consent, consent_text, consent_at, dedupe_key)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16) RETURNING id`,
          [ws, stage.id, d.name, d.email ?? null, d.phone ?? null, d.company ?? null, d.website ?? null, d.message ?? null, channel === 'embed_form' ? 'embed_form' : 'api',
            d.sourceDetail ?? (origin ?? null), d.externalId ?? null, JSON.stringify(custom), d.consent === true, d.consentText ?? null, d.consent === true ? new Date().toISOString() : null, dedupeKey]);
      return { kind: 'created' as const, id: Number(ins.rows[0].id) };
      });
      // Logging and replies happen after the transaction has finished (never use a second connection while it is open).
      if (outcome.kind === 'duplicate') { await log('duplicate', 200, undefined, outcome.id); return void res.status(200).json({ ok: true, duplicate: true, id: outcome.id }); }
      if (outcome.kind === 'limit') { await log('rate_limited', 429, 'monthly limit'); return void res.status(429).json({ error: 'This workspace has reached its monthly lead limit.' }); }
      if (outcome.kind === 'nostage') { await log('error', 500, 'no stage'); return void res.status(500).json({ error: 'Workspace is not set up.' }); }
      const id = outcome.id;
      await db.query('UPDATE lm_api_credentials SET last_used_at = now() WHERE id = $1', [cred.id]);
      await log('accepted', 201, undefined, id);
      const payload = await leadPayload(db, ws, id).catch(() => null); if (payload) await queueEvent(db, ws, 'lead.created', payload);
      await queueNewLeadEmail(db, ws, id);
      res.status(201).json({ ok: true, id });
    } catch (e) { next(e); }
  });
  return r;
}
