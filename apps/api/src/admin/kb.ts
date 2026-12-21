import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';

const article = z.object({ title: z.string().trim().min(3).max(150), body: z.string().trim().min(1).max(8000) });
const row = (a: any) => ({ id: Number(a.id), title: a.title, body: a.body, status: a.status, updatedAt: a.updated_at });

export function kbRouter(db: Db) {
  const r = Router();
  const uid = (req: any) => req.auth!.user.id as string;

  r.get('/kb', requirePermission('support.read'), wrap(async (_req, res) => {
    res.json({ articles: (await db.query('SELECT id, title, body, status, updated_at FROM kb_articles ORDER BY updated_at DESC LIMIT 200')).rows.map(row) });
  }));
  r.post('/kb', requirePermission('support.write'), wrap(async (req, res) => {
    const p = article.safeParse(req.body); if (!p.success) return void res.status(400).json({ error: 'Give the article a title of at least 3 characters and some text (up to 8000).' });
    const a = await db.query(`INSERT INTO kb_articles (title, body, created_by) VALUES ($1,$2,$3) RETURNING id`, [p.data.title, p.data.body, uid(req)]);
    await audit(db, { userId: uid(req), action: 'kb.created', entity: 'kb', entityId: String(a.rows[0].id), ip: req.ip }); res.status(201).json({ id: Number(a.rows[0].id) });
  }));
  // Any edit pulls a published article back to draft, so changed text is never live without a fresh approval.
  r.patch('/kb/:id', requirePermission('support.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = article.safeParse(req.body); if (!i.success || !p.success) return void res.status(400).json({ error: 'Check the title and text.' });
    const u = await db.query(`UPDATE kb_articles SET title = $2, body = $3, status = 'draft', published_at = NULL, published_by = NULL, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, p.data.title, p.data.body]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Article not found.' });
    await audit(db, { userId: uid(req), action: 'kb.edited', entity: 'kb', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  r.post('/kb/:id/publish', requirePermission('content.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const on = req.body?.publish !== false;
    const u = i.success ? await db.query(`UPDATE kb_articles SET status = $2, published_by = $3, published_at = CASE WHEN $2 = 'published' THEN now() END, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, on ? 'published' : 'draft', on ? uid(req) : null]) : null;
    if (!u?.rows.length) return void res.status(404).json({ error: 'Article not found.' });
    await audit(db, { userId: uid(req), action: on ? 'kb.published' : 'kb.unpublished', entity: 'kb', entityId: String(i.success && i.data), ip: req.ip }); res.json({ ok: true });
  }));

  r.get('/support/analytics', requirePermission('support.read'), wrap(async (_req, res) => {
    const t = (await db.query(`SELECT
        count(*) FILTER (WHERE status NOT IN ('resolved','closed')) AS open,
        count(*) FILTER (WHERE created_at >= now() - interval '30 days') AS new30,
        count(*) FILTER (WHERE resolved_at >= now() - interval '30 days') AS resolved30,
        avg(extract(epoch FROM resolved_at - created_at) / 3600) FILTER (WHERE resolved_at >= now() - interval '30 days') AS hours_to_resolve
      FROM support_tickets`)).rows[0];
    const first = (await db.query(`SELECT avg(extract(epoch FROM f.at - t.created_at) / 3600) AS h FROM support_tickets t
      JOIN LATERAL (SELECT min(m.created_at) AS at FROM ticket_messages m WHERE m.ticket_id = t.id AND m.author_type = 'staff' AND NOT m.is_internal) f ON f.at IS NOT NULL
      WHERE t.created_at >= now() - interval '30 days' AND EXISTS (SELECT 1 FROM ticket_messages c WHERE c.ticket_id = t.id AND c.author_type = 'client')`)).rows[0];
    const load = (await db.query(`SELECT COALESCE(u.full_name, 'Unassigned') AS name, count(*) AS n FROM support_tickets t LEFT JOIN users u ON u.id = t.assigned_to
      WHERE t.status NOT IN ('resolved','closed') GROUP BY 1 ORDER BY n DESC LIMIT 10`)).rows;
    const h = (v: unknown) => (v == null ? null : Math.round(Number(v) * 10) / 10);
    res.json({ open: Number(t.open), new30: Number(t.new30), resolved30: Number(t.resolved30), hoursToResolve: h(t.hours_to_resolve), hoursToFirstReply: h(first.h), workload: load.map((x) => ({ name: x.name, open: Number(x.n) })) });
  }));
  return r;
}
