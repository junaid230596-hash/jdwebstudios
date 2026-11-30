import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { bad, emptyToUndef, idSchema, optText } from './common.js';
import { divisionOk } from './departments.js';
import { rupees } from './money.js';

const url = z.preprocess(emptyToUndef, z.string().trim().max(300).url().refine((u) => u.startsWith('https://'), 'Use a secure https:// address').nullish());
const f = { name: z.string().trim().min(2).max(80), brand: z.string().trim().min(2).max(80), description: optText(1000), status: z.enum(['concept', 'in_development', 'beta', 'live', 'retired']),
  websiteUrl: url, appUrl: url, divisionId: z.preprocess(emptyToUndef, idSchema.nullish()), releaseVersion: optText(30), internalNotes: optText(4000), isPublic: z.boolean() };
const create = z.object({ ...f, status: f.status.default('in_development'), isPublic: f.isPublic.default(false) });
const patch = z.object(f).partial().strict();
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const sha = (s: string) => createHash('sha256').update(s).digest();
const SEL = `SELECT p.id, p.name, p.slug, p.brand, p.description, p.status, p.website_url, p.app_url, p.division_id, d.name AS division_name, p.release_version, p.internal_notes, p.is_public, p.updated_at
  FROM products p LEFT JOIN divisions d ON d.id = p.division_id`;
const out = (r: any) => ({ id: r.id, name: r.name, slug: r.slug, brand: r.brand, description: r.description, status: r.status, websiteUrl: r.website_url, appUrl: r.app_url, divisionId: r.division_id,
  divisionName: r.division_name, releaseVersion: r.release_version, internalNotes: r.internal_notes, isPublic: r.is_public });

export function productsRouter(db: Db) {
  const r = Router(); const uid = (req: Request) => req.auth!.user.id;
  r.get('/products', requirePermission('products.manage'), wrap(async (_req, res) => { res.json({ products: (await db.query(`${SEL} ORDER BY p.name`)).rows.map(out) }); }));

  r.post('/products', requirePermission('products.manage'), wrap(async (req, res) => {
    const p = create.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    const s = slug(d.name); if (s.length < 2) return void res.status(400).json({ error: 'Use a name with letters or numbers.' });
    if ((await db.query('SELECT 1 FROM products WHERE slug = $1', [s])).rows.length) return void res.status(409).json({ error: 'A product with this name already exists.' });
    if (!(await divisionOk(db, d.divisionId))) return void res.status(400).json({ error: 'Choose an active department.', fields: { divisionId: 'Choose an active department.' } });
    const c = await db.query(`INSERT INTO products (name, slug, brand, description, status, website_url, app_url, division_id, release_version, internal_notes, is_public) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
      [d.name, s, d.brand, d.description ?? null, d.status, d.websiteUrl ?? null, d.appUrl ?? null, d.divisionId ?? null, d.releaseVersion ?? null, d.internalNotes ?? null, d.isPublic]);
    await audit(db, { userId: uid(req), action: 'product.created', entity: 'product', entityId: String(c.rows[0].id), ip: req.ip }); res.status(201).json({ id: c.rows[0].id });
  }));

  r.get('/products/:id', requirePermission('products.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Product not found.' });
    const p = (await db.query(`${SEL} WHERE p.id = $1`, [i.data])).rows[0]; if (!p) return void res.status(404).json({ error: 'Product not found.' });
    const key = (await db.query('SELECT key_prefix, created_at, last_used_at FROM product_integrations WHERE product_id = $1 AND revoked_at IS NULL', [i.data])).rows[0];
    const m = (await db.query(`SELECT to_char(metric_date,'YYYY-MM-DD') AS d, total_accounts, active_accounts, paid_accounts, mrr_paise, reported_at FROM product_metrics WHERE product_id = $1 ORDER BY metric_date DESC LIMIT 30`, [i.data])).rows;
    res.json({ product: out(p), integration: key ? { keyPrefix: key.key_prefix, createdAt: key.created_at, lastUsedAt: key.last_used_at } : null,
      metrics: m.map((x) => ({ date: x.d, totalAccounts: x.total_accounts, activeAccounts: x.active_accounts, paidAccounts: x.paid_accounts, monthlyRecurringRevenue: rupees(x.mrr_paise), reportedAt: x.reported_at })),
      metricsNote: 'Numbers reported by the product itself. They are not verified by JD Central and are not part of company revenue.' });
  }));

  r.patch('/products/:id', requirePermission('products.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patch.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Product not found.' }); if (!p.success) return void bad(res, p.error);
    const map: Record<string, string> = { name: 'name', brand: 'brand', description: 'description', status: 'status', websiteUrl: 'website_url', appUrl: 'app_url', divisionId: 'division_id', releaseVersion: 'release_version', internalNotes: 'internal_notes', isPublic: 'is_public' };
    const keys = Object.keys(p.data); if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if ('divisionId' in p.data && !(await divisionOk(db, p.data.divisionId))) return void res.status(400).json({ error: 'Choose an active department.' });
    const u = await db.query(`UPDATE products SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, ...keys.map((k) => (p.data as any)[k] ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Product not found.' });
    if (p.data.status === 'retired') await db.query('UPDATE product_integrations SET revoked_at = now() WHERE product_id = $1 AND revoked_at IS NULL', [i.data]);
    await audit(db, { userId: uid(req), action: 'product.updated', entity: 'product', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));

  // Creates (or rotates) the product's reporting key. The full key is shown once and never stored.
  r.post('/products/:id/integration-key', requirePermission('products.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Product not found.' });
    const prefix = randomBytes(5).toString('hex'); const key = `jdw_${prefix}_${randomBytes(32).toString('base64url')}`;
    const code = await db.transaction(async (tx) => {
      const p = (await tx.query('SELECT status FROM products WHERE id = $1 FOR UPDATE', [i.data])).rows[0];
      if (!p) return 404; if (p.status === 'retired') return 409;
      await tx.query('UPDATE product_integrations SET revoked_at = now() WHERE product_id = $1 AND revoked_at IS NULL', [i.data]);
      await tx.query('INSERT INTO product_integrations (product_id, key_prefix, key_hash) VALUES ($1,$2,$3)', [i.data, prefix, sha(key).toString('hex')]); return 201;
    });
    if (code === 404) return void res.status(404).json({ error: 'Product not found.' });
    if (code === 409) return void res.status(409).json({ error: 'Retired products cannot report.' });
    await audit(db, { userId: uid(req), action: 'product.key_created', entity: 'product', entityId: String(i.data), ip: req.ip, meta: { prefix } });
    res.setHeader('Cache-Control', 'no-store'); res.status(201).json({ key, note: 'Copy this key now. It cannot be shown again.' });
  }));
  r.delete('/products/:id/integration-key', requirePermission('products.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Product not found.' });
    const u = await db.query('UPDATE product_integrations SET revoked_at = now() WHERE product_id = $1 AND revoked_at IS NULL RETURNING id', [i.data]);
    if (!u.rows.length) return void res.status(404).json({ error: 'No active key.' });
    await audit(db, { userId: uid(req), action: 'product.key_revoked', entity: 'product', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  return r;
}

/** Public, read-only product directory. Only products marked public, and only safe fields. */
export function publicProductsRouter(db: Db) {
  const r = Router();
  r.get('/products', wrap(async (_req, res) => {
    const q = await db.query(`SELECT name, slug, brand, description, status, website_url, app_url, release_version FROM products WHERE is_public AND status <> 'retired' ORDER BY name`);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ products: q.rows.map((p) => ({ name: p.name, slug: p.slug, brand: p.brand, description: p.description, status: p.status, websiteUrl: p.website_url, appUrl: p.app_url, version: p.release_version })) });
  }));
  return r;
}

/** Restricted inbound interface for product reporting: aggregate numbers only, key-authenticated, no cookies. */
const metricNum = z.number().int().min(0).max(100_000_000);
const metricsBody = z.object({
  metricDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), totalAccounts: metricNum.optional(), activeAccounts: metricNum.optional(), paidAccounts: metricNum.optional(),
  monthlyRecurringRevenue: z.number().min(0).max(1_000_000_000).multipleOf(0.01).optional(),
}).strict().refine((b) => b.totalAccounts !== undefined || b.activeAccounts !== undefined || b.paidAccounts !== undefined || b.monthlyRecurringRevenue !== undefined, { message: 'Send at least one metric.' });

export function integrationsRouter(db: Db, limit = 60) {
  const r = Router();
  r.use(rateLimit({ windowMs: 60_000, limit, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests.' } }));
  r.post('/metrics', wrap(async (req, res) => {
    const m = /^Bearer (jdw_([0-9a-f]{10})_[A-Za-z0-9_-]{20,})$/.exec(String(req.headers.authorization ?? ''));
    const row = m ? (await db.query(`SELECT i.id, i.product_id, i.key_hash FROM product_integrations i JOIN products p ON p.id = i.product_id WHERE i.key_prefix = $1 AND i.revoked_at IS NULL AND p.status <> 'retired'`, [m[2]])).rows[0] : null;
    const ok = !!row && timingSafeEqual(sha(m![1]), Buffer.from(row.key_hash, 'hex'));
    if (!ok) return void res.status(401).json({ error: 'Invalid or revoked key.' });
    const p = metricsBody.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: p.error.issues[0].message });
    const d = p.data; const date = d.metricDate ?? new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const mrr = d.monthlyRecurringRevenue === undefined ? null : Math.round(d.monthlyRecurringRevenue * 100);
    try {
      await db.query(`INSERT INTO product_metrics (product_id, metric_date, total_accounts, active_accounts, paid_accounts, mrr_paise) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (product_id, metric_date) DO UPDATE SET total_accounts = COALESCE($3, product_metrics.total_accounts), active_accounts = COALESCE($4, product_metrics.active_accounts),
          paid_accounts = COALESCE($5, product_metrics.paid_accounts), mrr_paise = COALESCE($6, product_metrics.mrr_paise), reported_at = now()`,
        [row.product_id, date, d.totalAccounts ?? null, d.activeAccounts ?? null, d.paidAccounts ?? null, mrr]);
    } catch { return void res.status(400).json({ error: 'Active and paid accounts cannot be more than total accounts.' }); }
    await db.query('UPDATE product_integrations SET last_used_at = now() WHERE id = $1', [row.id]);
    res.json({ ok: true });
  }));
  return r;
}
