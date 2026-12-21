import { randomBytes } from 'node:crypto';
import { Router, raw, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { config } from '../config.js';
import { idSchema, likeEscape } from './common.js';

export const MAX_FILE = 1_000_000; export const MAX_TOTAL = 60_000_000;
/** The real type comes from the file's own first bytes, never from the name or the declared type. */
export function sniff(b: Buffer): { ext: 'png' | 'jpg' | 'gif' | 'webp'; mime: string } | null {
  if (b.length > 12 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (b.length > 6 && /^GIF8[79]a$/.test(b.subarray(0, 6).toString('latin1'))) return { ext: 'gif', mime: 'image/gif' };
  if (b.length > 12 && b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  return null;
}
const slug = (s: string) => s.toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'image';
const rawBody: RequestHandler = (req: Request, res: Response, next: NextFunction) => raw({ type: () => true, limit: MAX_FILE + 1 })(req, res, (err?: any) => (err ? res.status(413).json({ error: 'Images can be up to 1 MB.' }) : next()));
const meta = z.object({ name: z.string().trim().max(80).default(''), alt: z.string().trim().max(150).default(''), folder: z.string().trim().max(30).default('') });

/** Where a file is used, in drafts or live. A file in use cannot be deleted. */
export async function usage(db: Db, filename: string): Promise<string[]> {
  const like = `%media/${likeEscape(filename)}%`; const found: string[] = [];
  for (const x of (await db.query(`SELECT title FROM blog_posts WHERE body_md ILIKE $1 OR featured_image ILIKE $1 OR live::text ILIKE $1 LIMIT 5`, [like])).rows) found.push(`Blog: ${x.title}`);
  for (const x of (await db.query(`SELECT kind, data FROM site_items WHERE data::text ILIKE $1 OR live::text ILIKE $1 LIMIT 5`, [like])).rows) found.push(`${x.kind === 'service' ? 'Service' : 'Project'}: ${x.data.title ?? x.data.name}`);
  for (const x of (await db.query(`SELECT author_name FROM testimonials WHERE logo ILIKE $1 LIMIT 5`, [like])).rows) found.push(`Testimonial: ${x.author_name}`);
  for (const x of (await db.query(`SELECT key FROM site_content WHERE draft::text ILIKE $1 OR published::text ILIKE $1`, [like])).rows) found.push(`Website: ${x.key}`);
  return found;
}

export function mediaRouter(db: Db) {
  const r = Router(); const manage = requirePermission('content.manage'); const uid = (req: any) => req.auth!.user.id as string;
  const on: RequestHandler = (_req, res, next) => (config.MEDIA_LIBRARY_ENABLED ? next() : void res.status(404).json({ error: 'The image library is turned off. Set MEDIA_LIBRARY_ENABLED=1 on the API host to use it.' }));
  const used = async () => Number((await db.query('SELECT COALESCE(sum(size_bytes), 0) AS n FROM media_files')).rows[0].n);
  const out = async (m: any) => ({ id: Number(m.id), filename: m.filename, path: `media/${m.filename}`, title: m.title, mime: m.mime, size: m.size_bytes, alt: m.alt, folder: m.folder, usedIn: await usage(db, m.filename), createdAt: m.created_at });

  r.get('/media/status', manage, wrap(async (_req, res) => { res.json({ enabled: config.MEDIA_LIBRARY_ENABLED, usedBytes: config.MEDIA_LIBRARY_ENABLED ? await used() : 0, maxBytes: MAX_TOTAL, maxFile: MAX_FILE }); }));
  r.get('/media', manage, on, wrap(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 60) : ''; const f = typeof req.query.folder === 'string' ? req.query.folder : '';
    const rows = (await db.query(`SELECT id, filename, title, mime, size_bytes, alt, folder, created_at FROM media_files WHERE ($1 = '' OR title ILIKE $2 OR filename ILIKE $2) AND ($3 = '' OR folder = $3) ORDER BY id DESC LIMIT 100`, [q, `%${likeEscape(q)}%`, f])).rows;
    res.json({ files: await Promise.all(rows.map(out)), folders: (await db.query(`SELECT DISTINCT folder FROM media_files WHERE folder <> '' ORDER BY 1`)).rows.map((x) => x.folder) });
  }));
  r.post('/media/upload', manage, on, rawBody, wrap(async (req, res) => {
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0); const m = meta.safeParse(req.query);
    if (!buf.length || !m.success) return void res.status(400).json({ error: 'Choose an image file.' });
    if (buf.length > MAX_FILE) return void res.status(413).json({ error: 'Images can be up to 1 MB.' });
    const t = sniff(buf); if (!t) return void res.status(400).json({ error: 'Only PNG, JPEG, GIF and WebP images are accepted.' });
    if ((await used()) + buf.length > MAX_TOTAL) return void res.status(409).json({ error: 'The image library is full. Delete unused images first.' });
    const filename = `${slug(m.data.name)}-${randomBytes(3).toString('hex')}.${t.ext}`;
    const c = await db.query(`INSERT INTO media_files (filename, title, mime, size_bytes, alt, folder, data, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [filename, (m.data.name || filename).slice(0, 80), t.mime, buf.length, m.data.alt, m.data.folder, buf, uid(req)]);
    await audit(db, { userId: uid(req), action: 'media.uploaded', entity: 'media', entityId: String(c.rows[0].id), ip: req.ip }); res.status(201).json({ id: Number(c.rows[0].id), path: `media/${filename}` });
  }));
  r.patch('/media/:id', manage, on, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = z.object({ title: z.string().trim().min(1).max(80), alt: z.string().trim().max(150), folder: z.string().trim().max(30) }).safeParse(req.body);
    if (!i.success || !p.success) return void res.status(400).json({ error: 'Check the name, description and folder.' });
    const u = await db.query('UPDATE media_files SET title = $2, alt = $3, folder = $4, updated_at = now() WHERE id = $1 RETURNING id', [i.data, p.data.title, p.data.alt, p.data.folder]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Image not found.' }); res.json({ ok: true });
  }));
  // Replacing keeps the file name, so every page that uses the image picks up the new one at the next website build.
  r.post('/media/:id/replace', manage, on, rawBody, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0); const cur = i.success ? (await db.query('SELECT filename, size_bytes FROM media_files WHERE id = $1', [i.data])).rows[0] : null;
    if (!cur) return void res.status(404).json({ error: 'Image not found.' }); const t = sniff(buf);
    if (!t || !buf.length || buf.length > MAX_FILE) return void res.status(400).json({ error: 'Choose a PNG, JPEG, GIF or WebP image up to 1 MB.' });
    if (!cur.filename.endsWith(`.${t.ext}`)) return void res.status(400).json({ error: `The new image must be the same type (.${cur.filename.split('.').pop()}).` });
    if ((await used()) - cur.size_bytes + buf.length > MAX_TOTAL) return void res.status(409).json({ error: 'The image library is full.' });
    await db.query('UPDATE media_files SET data = $2, size_bytes = $3, mime = $4, updated_at = now() WHERE id = $1', [i.data, buf, buf.length, t.mime]);
    await audit(db, { userId: uid(req), action: 'media.replaced', entity: 'media', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  r.delete('/media/:id', manage, on, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const cur = i.success ? (await db.query('SELECT filename FROM media_files WHERE id = $1', [i.data])).rows[0] : null;
    if (!cur) return void res.status(404).json({ error: 'Image not found.' });
    const where = await usage(db, cur.filename); if (where.length) return void res.status(409).json({ error: `This image is still used in: ${where.join(', ')}. Remove it there first.` });
    await db.query('DELETE FROM media_files WHERE id = $1', [i.data]); await audit(db, { userId: uid(req), action: 'media.deleted', entity: 'media', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  r.get('/media/:id/preview', manage, on, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const m = i.success ? (await db.query('SELECT mime, data FROM media_files WHERE id = $1', [i.data])).rows[0] : null;
    if (!m) return void res.status(404).json({ error: 'Image not found.' }); res.json({ dataUrl: `data:${m.mime};base64,${Buffer.from(m.data).toString('base64')}` });
  }));
  return r;
}

/** What the website build downloads. Stays available even if the library is later switched off, so live pages never lose their images. */
export function publicMediaRouter(db: Db) {
  const r = Router();
  r.get('/media/:filename', wrap(async (req, res) => {
    const m = /^[a-z0-9][a-z0-9-]*\.(png|jpg|gif|webp)$/.test(req.params.filename) ? (await db.query('SELECT mime, data FROM media_files WHERE filename = $1', [req.params.filename])).rows[0] : null;
    if (!m) return void res.status(404).json({ error: 'Not found.' });
    res.setHeader('Content-Type', m.mime); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'public, max-age=300'); res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); res.end(Buffer.from(m.data));
  }));
  return r;
}
