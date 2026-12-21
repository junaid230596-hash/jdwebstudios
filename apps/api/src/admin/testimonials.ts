import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';

export const testimonialInput = z.object({ authorName: z.string().trim().min(2).max(80), authorRole: z.string().trim().max(100).optional(), body: z.string().trim().min(20).max(600) });

/** Staff review of client testimonials. Only approved ones ever reach the public website. */
export function testimonialsRouter(db: Db) {
  const r = Router();
  r.get('/testimonials', requirePermission('content.manage'), wrap(async (_req, res) => {
    const rows = (await db.query(`SELECT t.id, t.author_name, t.author_role, t.body, t.status, t.rating, t.sort_order, t.featured, t.logo, t.created_at, t.decided_at, c.name AS client FROM testimonials t JOIN clients c ON c.id = t.client_id
      ORDER BY (t.status <> 'pending'), t.sort_order, t.updated_at DESC LIMIT 100`)).rows;
    res.json({ testimonials: rows.map((t) => ({ id: Number(t.id), author: t.author_name, role: t.author_role, body: t.body, status: t.status, client: t.client, rating: t.rating, order: t.sort_order, featured: t.featured, logo: t.logo ?? '', submittedAt: t.created_at, decidedAt: t.decided_at })) });
  }));
  r.post('/testimonials/:id/decide', requirePermission('content.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const d = z.enum(['approved', 'rejected', 'archived']).safeParse(req.body?.decision);
    if (!i.success || !d.success) return void res.status(400).json({ error: 'Choose approve, reject or archive.' });
    const u = await db.query(`UPDATE testimonials SET status = $2, decided_by = $3, decided_at = now(), updated_at = now() WHERE id = $1 RETURNING id`, [i.data, d.data, req.auth!.user.id]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Testimonial not found.' });
    await audit(db, { userId: req.auth!.user.id, action: `testimonial.${d.data}`, entity: 'testimonial', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  // Staff may correct wording, add a rating or logo, order them, and mark the ones to feature. Wording changes are logged.
  r.patch('/testimonials/:id', requirePermission('content.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id);
    const p = z.object({ author: z.string().trim().min(2).max(80), role: z.string().trim().max(100).default(''), body: z.string().trim().min(20).max(600), rating: z.coerce.number().int().min(1).max(5).nullable().optional().or(z.literal('').transform(() => null)),
      order: z.coerce.number().int().min(0).max(9999).default(100), featured: z.boolean().default(false), logo: z.string().trim().max(300).regex(/^(https:\/\/[^\s"'<>]+|assets\/[A-Za-z0-9._\-/]+|media\/[a-z0-9][a-z0-9-]*\.(png|jpg|gif|webp))$/).or(z.literal('')).default('') }).safeParse(req.body);
    if (!i.success || !p.success) return void res.status(400).json({ error: 'Check the name, the text (20 to 600 characters), the rating (1 to 5) and the logo link.' });
    const d = p.data; const u = await db.query(`UPDATE testimonials SET author_name = $2, author_role = $3, body = $4, rating = $5, sort_order = $6, featured = $7, logo = $8, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, d.author, d.role || null, d.body, d.rating ?? null, d.order, d.featured, d.logo || null]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Testimonial not found.' });
    await audit(db, { userId: req.auth!.user.id, action: 'testimonial.edited', entity: 'testimonial', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  return r;
}

export function publicTestimonialsRouter(db: Db) {
  const r = Router();
  r.get('/testimonials', wrap(async (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json({ testimonials: (await db.query(`SELECT author_name, author_role, body, rating, featured, logo FROM testimonials WHERE status = 'approved' ORDER BY sort_order, decided_at DESC LIMIT 12`)).rows.map((t) => ({ author: t.author_name, role: t.author_role, body: t.body, rating: t.rating, featured: t.featured, logo: t.logo })) });
  }));
  return r;
}
