import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { encrypt, encryptionKey } from '../lm/crypto.js';
import { bad } from './common.js';
import { parseMoney, rupees } from './money.js';

const PROVIDERS = ['openai', 'anthropic', 'other'] as const;
const nullable = <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === '' ? null : v), s.nullable());
const patch = z.object({
  enabled: z.boolean(), displayName: z.string().trim().min(2).max(60),
  defaultModel: nullable(z.string().trim().regex(/^[A-Za-z0-9._:/-]{2,100}$/, 'Use letters, numbers and . _ : / - only.')),
  monthlyLimit: z.preprocess((v) => (v === '' ? null : v), z.union([z.string(), z.number()]).nullable()).transform((v, ctx) => { if (v == null) return null; const p = parseMoney(v); if (p == null || p > 10_000_000_000) { ctx.addIssue({ code: 'custom', message: 'Enter an amount like 5000.' }); return z.NEVER; } return p; }),
}).partial().strict();
const keyBody = z.object({ apiKey: z.string().trim().min(16, 'That key looks too short.').max(400, 'That key looks too long.').regex(/^[\x21-\x7e]+$/, 'A key has no spaces or special characters.') }).strict();

/** The browser can set or remove a key but can never read one back: only a hint of the last four characters is ever returned. */
export function aiProvidersRouter(db: Db) {
  const r = Router(); const uid = (req: Request) => req.auth!.user.id; const guard = requirePermission('ai_providers.manage');
  const pOut = (p: any) => ({ provider: p.provider, displayName: p.display_name, enabled: p.enabled, defaultModel: p.default_model, monthlyLimit: rupees(p.monthly_limit_paise), hasKey: !!p.api_key_enc, keyLast4: p.key_last4, keyUpdatedAt: p.key_updated_at });
  const SEL = 'SELECT provider, display_name, enabled, default_model, monthly_limit_paise, api_key_enc, key_last4, key_updated_at FROM ai_provider_settings';

  r.get('/ai-providers', guard, wrap(async (_req, res) => {
    const rows = (await db.query(`${SEL} ORDER BY provider = 'other', display_name`)).rows;
    res.json({ providers: rows.map(pOut), encryptionReady: !!encryptionKey(),
      notes: ['Keys are stored encrypted and are never shown again. You can replace or remove them.', 'Nothing in JD Central calls an AI provider yet, so keys are not tested and the monthly limit is recorded but not enforced.', 'AI assistants can never spend money, send messages, publish, deploy, change permissions or delete data without human approval. This cannot be switched off here.'] });
  }));
  r.patch('/ai-providers/:provider', guard, wrap(async (req, res) => {
    const pr = z.enum(PROVIDERS).safeParse(req.params.provider); const p = patch.safeParse(req.body);
    if (!pr.success) return void res.status(404).json({ error: 'Provider not found.' }); if (!p.success) return void bad(res, p.error); const d = p.data as Record<string, any>; const keys = Object.keys(d);
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if ('displayName' in d && pr.data !== 'other') return void res.status(400).json({ error: 'Only the "Other provider" name can be changed.' });
    const cur = (await db.query(`${SEL} WHERE provider = $1`, [pr.data])).rows[0]; if (!cur) return void res.status(404).json({ error: 'Provider not found.' });
    if (d.enabled === true && !cur.api_key_enc) return void res.status(400).json({ error: 'Save an API key before enabling this provider.' });
    const map: Record<string, string> = { enabled: 'enabled', displayName: 'display_name', defaultModel: 'default_model', monthlyLimit: 'monthly_limit_paise' };
    await db.query(`UPDATE ai_provider_settings SET ${keys.map((k, n) => `${map[k]} = $${n + 3}`).join(', ')}, updated_by = $2, updated_at = now() WHERE provider = $1`, [pr.data, uid(req), ...keys.map((k) => d[k] ?? null)]);
    await audit(db, { userId: uid(req), action: 'ai_provider.updated', entity: 'ai_provider', entityId: pr.data, ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));
  r.put('/ai-providers/:provider/key', guard, wrap(async (req, res) => {
    const pr = z.enum(PROVIDERS).safeParse(req.params.provider); const b = keyBody.safeParse(req.body);
    if (!pr.success) return void res.status(404).json({ error: 'Provider not found.' }); if (!b.success) return void bad(res, b.error);
    const k = encryptionKey(); if (!k) return void res.status(503).json({ error: 'Keys cannot be stored until LM_ENCRYPTION_KEY is set on the server.' });
    const u = await db.query(`UPDATE ai_provider_settings SET api_key_enc = $2, key_last4 = $3, key_updated_at = now(), updated_by = $4, updated_at = now() WHERE provider = $1 RETURNING provider`, [pr.data, encrypt(b.data.apiKey, k), b.data.apiKey.slice(-4), uid(req)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Provider not found.' });
    await audit(db, { userId: uid(req), action: 'ai_provider.key_set', entity: 'ai_provider', entityId: pr.data, ip: req.ip }); res.json({ ok: true });
  }));
  r.delete('/ai-providers/:provider/key', guard, wrap(async (req, res) => {
    const pr = z.enum(PROVIDERS).safeParse(req.params.provider); if (!pr.success) return void res.status(404).json({ error: 'Provider not found.' });
    const u = await db.query(`UPDATE ai_provider_settings SET api_key_enc = NULL, key_last4 = NULL, key_updated_at = NULL, enabled = false, updated_by = $2, updated_at = now() WHERE provider = $1 RETURNING provider`, [pr.data, uid(req)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Provider not found.' });
    await audit(db, { userId: uid(req), action: 'ai_provider.key_removed', entity: 'ai_provider', entityId: pr.data, ip: req.ip }); res.json({ ok: true });
  }));
  return r;
}
