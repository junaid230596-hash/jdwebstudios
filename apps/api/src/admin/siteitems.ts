import { isPreview } from './preview.js';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';
import { deployWebsite } from './blog.js';
import { renderMarkdown } from './blogmd.js';

const t = (n: number) => z.string().trim().max(n);
const page = /^([a-z0-9][a-z0-9\-/]*\.html(#[\w-]+)?|https:\/\/[^\s"'<>]+)$/;
const link = t(300).regex(page, 'Use a page on this site (about.html) or an https link.').or(z.literal(''));
const image = t(300).regex(/^(https:\/\/[^\s"'<>]+|assets\/[A-Za-z0-9._\-/]+|media\/[a-z0-9][a-z0-9-]*\.(png|jpg|gif|webp))$/, 'Use an https link, a file under assets/, or an image from the library.').or(z.literal(''));
export const ITEM = {
  service: z.object({
    title: t(60).min(2), eyebrow: t(40), heading: t(120).min(3), lede: t(300), summary: t(240).min(3),
    cards: z.array(z.object({ title: t(50).min(1), text: t(200).min(1) })).min(1).max(9),
    faqs: z.array(z.object({ q: t(150).min(1), a: t(500).min(1) })).max(8),
    ctaTitle: t(100), ctaText: t(240), ctaLabel: t(30), secondaryLabel: t(30), secondaryHref: link,
    seoTitle: t(70), seoDescription: t(170),
  }),
  project: z.object({
    name: t(80).min(2), tag: t(80).min(2), description: t(240).min(3), tech: t(160), problem: t(200), url: link, image, featured: z.boolean(),
    caseStudy: z.string().max(8000), seoTitle: t(70), seoDescription: t(170),
  }),
} as const;
type Kind = keyof typeof ITEM;
const slugSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lower-case words joined by hyphens.').max(60);
const kindOf = (v: unknown): Kind | null => (v === 'service' || v === 'project' ? v : null);
const out = (r: any) => ({ id: Number(r.id), kind: r.kind, slug: r.slug, data: r.data, status: r.status, order: r.sort_order, isLive: r.live != null, updatedAt: r.updated_at });
// What visitors see is frozen at publish time; case study text becomes safe HTML here.
export const freeze = (r: any) => ({ slug: r.slug, order: r.sort_order, ...r.data, ...(r.kind === 'project' && r.data.caseStudy ? { caseStudyHtml: renderMarkdown(r.data.caseStudy) } : {}) });

export function siteItemsRouter(db: Db) {
  const r = Router(); const manage = requirePermission('content.manage'); const uid = (req: any) => req.auth!.user.id as string;
  const log = (req: any, action: string, id: unknown) => audit(db, { userId: uid(req), action, entity: 'site_item', entityId: String(id), ip: req.ip });
  const err = (e: z.ZodError) => `${e.issues[0].path.join(' › ')}: ${e.issues[0].message}`.replace(/^: /, '');

  r.get('/site/items', manage, wrap(async (req, res) => {
    const k = kindOf(req.query.kind);
    res.json({ items: (await db.query(`SELECT * FROM site_items WHERE ($1::text IS NULL OR kind = $1) ORDER BY kind, sort_order, id LIMIT 300`, [k])).rows.map(out) });
  }));
  r.post('/site/items', manage, wrap(async (req, res) => {
    const k = kindOf(req.body?.kind); if (!k) return void res.status(400).json({ error: 'Choose service or project.' });
    const s = slugSchema.safeParse(req.body?.slug); const d = ITEM[k].safeParse(req.body?.data);
    if (!s.success || !d.success) return void res.status(400).json({ error: s.success ? err(d.error!) : 'Use lower-case words joined by hyphens for the address.' });
    try { const c = await db.query('INSERT INTO site_items (kind, slug, data, updated_by) VALUES ($1,$2,$3::jsonb,$4) RETURNING id', [k, s.data, JSON.stringify(d.data), uid(req)]); await log(req, 'site_item.created', c.rows[0].id); res.status(201).json({ id: Number(c.rows[0].id) }); }
    catch { res.status(409).json({ error: 'That address is already used.' }); }
  }));
  r.put('/site/items/:id', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const cur = i.success ? (await db.query('SELECT kind, slug, live FROM site_items WHERE id = $1', [i.data])).rows[0] : null;
    if (!cur) return void res.status(404).json({ error: 'Not found.' });
    const d = ITEM[cur.kind as Kind].safeParse(req.body?.data); const s = slugSchema.safeParse(req.body?.slug ?? cur.slug); const order = z.coerce.number().int().min(0).max(9999).catch(100).parse(req.body?.order ?? 100);
    if (!d.success || !s.success) return void res.status(400).json({ error: d.success ? 'Use lower-case words joined by hyphens for the address.' : err(d.error) });
    if (cur.live && s.data !== cur.slug) return void res.status(409).json({ error: 'Once published, the address stays the same so links and search results keep working.' });
    try { await db.query('UPDATE site_items SET data = $2::jsonb, slug = $3, sort_order = $4, updated_by = $5, updated_at = now() WHERE id = $1', [i.data, JSON.stringify(d.data), s.data, order, uid(req)]); }
    catch { return void res.status(409).json({ error: 'That address is already used.' }); }
    await log(req, 'site_item.edited', i.data); res.json({ ok: true });
  }));
  r.post('/site/items/:id/publish', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const row = i.success ? (await db.query('SELECT * FROM site_items WHERE id = $1', [i.data])).rows[0] : null;
    if (!row) return void res.status(404).json({ error: 'Not found.' });
    await db.query(`UPDATE site_items SET live = $2::jsonb, status = 'published', published_at = COALESCE(published_at, now()), updated_at = now() WHERE id = $1`, [row.id, JSON.stringify(freeze(row))]);
    await log(req, 'site_item.published', row.id); res.json({ status: 'published', deploy: await deployWebsite() });
  }));
  r.post('/site/items/:id/unpublish', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const to = req.body?.archive === true ? 'archived' : 'draft';
    const u = i.success ? await db.query(`UPDATE site_items SET live = NULL, status = $2, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, to]) : null;
    if (!u?.rows.length) return void res.status(404).json({ error: 'Not found.' });
    await log(req, to === 'archived' ? 'site_item.archived' : 'site_item.unpublished', i.data); res.json({ status: to, deploy: await deployWebsite() });
  }));
  return r;
}

export function publicSiteItemsRouter(db: Db) {
  const r = Router();
  r.get('/site-items', wrap(async (req, res) => {
    if (isPreview(req)) {
      res.setHeader('Cache-Control', 'no-store'); const all = (await db.query(`SELECT * FROM site_items WHERE status <> 'archived' ORDER BY sort_order, id`)).rows.map((x) => ({ kind: x.kind, ...freeze(x), publishedAt: x.published_at ?? new Date().toISOString() }));
      return void res.json({ services: all.filter((x) => x.kind === 'service'), projects: all.filter((x) => x.kind === 'project') });
    }
    res.setHeader('Cache-Control', 'public, max-age=30');
    const rows = (await db.query(`SELECT kind, live, published_at FROM site_items WHERE status = 'published' AND live IS NOT NULL ORDER BY sort_order, id`)).rows;
    const pick = (k: string) => rows.filter((x) => x.kind === k).map((x) => ({ ...x.live, publishedAt: x.published_at }));
    res.json({ services: pick('service'), projects: pick('project') });
  }));
  return r;
}
