import { isPreview } from './preview.js';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { config } from '../config.js';
import { likeEscape, idSchema } from './common.js';
import { readMinutes, renderMarkdown } from './blogmd.js';

const imgPath = z.string().trim().max(300).regex(/^(https:\/\/[^\s"'<>]+|assets\/[A-Za-z0-9._\-/]+|media\/[a-z0-9][a-z0-9-]*\.(png|jpg|gif|webp))$/, 'Use an https link, a file under assets/, or an image from the library.');
const post = z.object({
  title: z.string().trim().min(3).max(150), slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lower-case words joined by hyphens.').max(80),
  excerpt: z.string().trim().max(300).default(''), body: z.string().max(50000).default(''), category: z.string().trim().min(2).max(40).default('General'),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).default([]), author: z.string().trim().min(2).max(80).default('JD Web Studios'),
  featuredImage: imgPath.or(z.literal('')).default(''), featuredAlt: z.string().trim().max(150).default(''),
  seoTitle: z.string().trim().max(70).default(''), seoDescription: z.string().trim().max(170).default(''), aiAssisted: z.boolean().optional(),
});
type Post = z.infer<typeof post>;
// The fields a visitor can see. Stored as a snapshot when a post is published or scheduled.
export const snapshot = (p: any) => ({ slug: p.slug, title: p.title, excerpt: p.excerpt, html: renderMarkdown(p.body_md), minutes: readMinutes(p.body_md), category: p.category, tags: p.tags, author: p.author_name,
  featuredImage: p.featured_image, featuredAlt: p.featured_alt, seoTitle: p.seo_title, seoDescription: p.seo_description });
const out = (p: any) => ({ id: Number(p.id), slug: p.slug, title: p.title, excerpt: p.excerpt, body: p.body_md, category: p.category, tags: p.tags, author: p.author_name, featuredImage: p.featured_image ?? '', featuredAlt: p.featured_alt ?? '',
  seoTitle: p.seo_title ?? '', seoDescription: p.seo_description ?? '', status: p.status, publishAt: p.publish_at, publishedAt: p.published_at, aiAssisted: p.ai_assisted, isLive: p.live != null, updatedAt: p.updated_at });

export async function deployWebsite(): Promise<string> {
  const url = config.SITE_DEPLOY_HOOK_URL; if (!url) return 'not_configured';
  try { return (await fetch(url, { method: 'POST', signal: AbortSignal.timeout(10_000) })).ok ? 'sent' : 'failed'; } catch { return 'failed'; }
}
/** Scheduled posts whose time has come go live. Returns how many. */
export async function promoteDue(db: Db): Promise<number> {
  const r = await db.query(`UPDATE blog_posts SET live = scheduled, scheduled = NULL, status = 'published', published_at = publish_at, updated_at = now()
    WHERE status = 'scheduled' AND scheduled IS NOT NULL AND publish_at <= now() RETURNING id`);
  return r.rows.length;
}

export function blogRouter(db: Db) {
  const r = Router(); const manage = requirePermission('content.manage'); const uid = (req: any) => req.auth!.user.id as string;
  const log = (req: any, action: string, id: unknown) => audit(db, { userId: uid(req), action, entity: 'blog_post', entityId: String(id), ip: req.ip });
  const cols = (p: Post) => [p.title, p.slug, p.excerpt, p.body, p.category, p.tags, p.author, p.featuredImage || null, p.featuredAlt || null, p.seoTitle || null, p.seoDescription || null];

  r.get('/blog', manage, wrap(async (req, res) => {
    await promoteDue(db);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : ''; const st = typeof req.query.status === 'string' ? req.query.status : ''; const cat = typeof req.query.category === 'string' ? req.query.category : '';
    const rows = (await db.query(`SELECT * FROM blog_posts WHERE ($1 = '' OR title ILIKE $2 OR $1 = ANY(tags)) AND ($3 = '' OR status = $3) AND ($4 = '' OR category = $4) ORDER BY updated_at DESC LIMIT 200`, [q, `%${likeEscape(q)}%`, st, cat])).rows;
    res.json({ posts: rows.map(out), categories: (await db.query('SELECT DISTINCT category FROM blog_posts ORDER BY 1')).rows.map((c) => c.category), deployConfigured: !!config.SITE_DEPLOY_HOOK_URL });
  }));
  r.get('/blog/:id', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = i.success ? (await db.query('SELECT * FROM blog_posts WHERE id = $1', [i.data])).rows[0] : null;
    if (!p) return void res.status(404).json({ error: 'Post not found.' }); res.json(out(p));
  }));
  r.post('/blog/preview', manage, wrap(async (req, res) => { res.json({ html: renderMarkdown(String(req.body?.body ?? '').slice(0, 50000)) }); }));

  r.post('/blog', manage, wrap(async (req, res) => {
    const p = post.safeParse(req.body); if (!p.success) return void res.status(400).json({ error: `${p.error.issues[0].path.join(' › ')}: ${p.error.issues[0].message}` });
    try {
      const c = await db.query(`INSERT INTO blog_posts (title, slug, excerpt, body_md, category, tags, author_name, featured_image, featured_alt, seo_title, seo_description, ai_assisted, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
        [...cols(p.data), p.data.aiAssisted === true, uid(req)]);
      await log(req, 'blog.created', c.rows[0].id); res.status(201).json({ id: Number(c.rows[0].id) });
    } catch { res.status(409).json({ error: 'That address is already used by another post.' }); }
  }));
  r.put('/blog/:id', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = post.safeParse(req.body); if (!i.success) return void res.status(404).json({ error: 'Post not found.' });
    if (!p.success) return void res.status(400).json({ error: `${p.error.issues[0].path.join(' › ')}: ${p.error.issues[0].message}` });
    const cur = (await db.query('SELECT slug, live FROM blog_posts WHERE id = $1', [i.data])).rows[0]; if (!cur) return void res.status(404).json({ error: 'Post not found.' });
    if (cur.live && cur.slug !== p.data.slug) return void res.status(409).json({ error: 'A post that has been published keeps its address, so links and search results keep working.' });
    try {
      await db.query(`UPDATE blog_posts SET title=$1, slug=$2, excerpt=$3, body_md=$4, category=$5, tags=$6, author_name=$7, featured_image=$8, featured_alt=$9, seo_title=$10, seo_description=$11, ai_assisted = ai_assisted OR $13, updated_at=now() WHERE id=$12`, [...cols(p.data), i.data, p.data.aiAssisted === true]);
    } catch { return void res.status(409).json({ error: 'That address is already used by another post.' }); }
    await log(req, 'blog.edited', i.data); res.json({ ok: true });
  }));

  r.post('/blog/:id/publish', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const at = req.body?.publishAt ? new Date(String(req.body.publishAt)) : null;
    if (!i.success) return void res.status(404).json({ error: 'Post not found.' });
    if (at && (isNaN(+at) || +at < Date.now() + 60_000)) return void res.status(400).json({ error: 'Choose a time at least a minute from now, or publish now.' });
    const p = (await db.query('SELECT * FROM blog_posts WHERE id = $1', [i.data])).rows[0]; if (!p) return void res.status(404).json({ error: 'Post not found.' });
    if (!p.body_md.trim() || !p.excerpt.trim()) return void res.status(400).json({ error: 'Add an excerpt and some text before publishing.' });
    if (p.ai_assisted && req.body?.confirmAi !== true) return void res.status(409).json({ error: 'This post used AI suggestions. Read it through and confirm before it goes live.' });
    const snap = JSON.stringify(snapshot(p));
    if (at) await db.query(`UPDATE blog_posts SET scheduled = $2::jsonb, status = 'scheduled', publish_at = $3, updated_at = now() WHERE id = $1`, [i.data, snap, at]);
    else await db.query(`UPDATE blog_posts SET live = $2::jsonb, scheduled = NULL, status = 'published', published_at = COALESCE(published_at, now()), publish_at = NULL, updated_at = now() WHERE id = $1`, [i.data, snap]);
    await log(req, at ? 'blog.scheduled' : 'blog.published', i.data);
    const deploy = at ? 'not_needed' : await deployWebsite();
    res.json({ status: at ? 'scheduled' : 'published', deploy });
  }));
  r.post('/blog/:id/unpublish', manage, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const to = req.body?.archive === true ? 'archived' : 'draft';
    const u = i.success ? await db.query(`UPDATE blog_posts SET live = NULL, scheduled = NULL, status = $2, publish_at = NULL, updated_at = now() WHERE id = $1 RETURNING id, slug`, [i.data, to]) : null;
    if (!u?.rows.length) return void res.status(404).json({ error: 'Post not found.' });
    await log(req, to === 'archived' ? 'blog.archived' : 'blog.unpublished', i.data);
    res.json({ status: to, deploy: await deployWebsite() });
  }));
  return r;
}

export function publicBlogRouter(db: Db) {
  const r = Router();
  r.get('/blog', wrap(async (req, res) => {
    await promoteDue(db);
    if (isPreview(req)) { res.setHeader('Cache-Control', 'no-store'); return void res.json({ posts: (await db.query(`SELECT * FROM blog_posts WHERE status <> 'archived' ORDER BY updated_at DESC LIMIT 200`)).rows.map((p) => ({ ...snapshot(p), publishedAt: p.published_at ?? new Date().toISOString() })) }); }
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json({ posts: (await db.query(`SELECT live, published_at FROM blog_posts WHERE status = 'published' AND live IS NOT NULL ORDER BY published_at DESC LIMIT 200`)).rows.map((p) => ({ ...p.live, publishedAt: p.published_at })) });
  }));
  return r;
}
