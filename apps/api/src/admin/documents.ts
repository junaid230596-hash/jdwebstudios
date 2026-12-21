import { Router, raw, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { bad, idSchema, likeEscape, optText } from './common.js';

export const MAX_BYTES = 5 * 1024 * 1024;
export const STORAGE_CAP_BYTES = 250 * 1024 * 1024; // keeps a free-tier database from filling up
const CATEGORIES = ['company', 'policy', 'contract', 'proposal', 'client', 'project', 'financial', 'technical', 'hr', 'other'] as const;
/** The only file types accepted. The type we store and serve comes from this table, never from what the browser claims. */
const TYPES: Record<string, { mime: string; ok: (b: Buffer) => boolean }> = {
  pdf: { mime: 'application/pdf', ok: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  png: { mime: 'image/png', ok: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  jpg: { mime: 'image/jpeg', ok: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: 'image/jpeg', ok: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', ok: (b) => b[0] === 0x50 && b[1] === 0x4b },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ok: (b) => b[0] === 0x50 && b[1] === 0x4b },
  pptx: { mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', ok: (b) => b[0] === 0x50 && b[1] === 0x4b },
  txt: { mime: 'text/plain; charset=utf-8', ok: (b) => !b.includes(0) },
  csv: { mime: 'text/csv; charset=utf-8', ok: (b) => !b.includes(0) },
};
export const ALLOWED_EXTENSIONS = Object.keys(TYPES);
const safeName = (n: string) => n.split(/[\\/]/).pop()!.replace(/[^\w.\- ()]/g, '_').replace(/^\.+/, '').slice(0, 120);

const meta = z.object({
  title: z.string().trim().min(2).max(150), category: z.enum(CATEGORIES), access: z.enum(['staff', 'restricted']).default('staff'),
  description: optText(500), clientId: z.preprocess((v) => (v === '' || v == null ? undefined : v), idSchema.optional()),
  filename: z.string().trim().min(1).max(200),
});
const patch = z.object({ title: z.string().trim().min(2).max(150), category: z.enum(CATEGORIES), access: z.enum(['staff', 'restricted']), description: optText(500),
  clientId: z.preprocess((v) => (v === '' ? null : v), idSchema.nullable()), isArchived: z.boolean() }).partial().strict();

/** Reads the raw upload, turning an oversize body into a clear 413 instead of a server error. */
export const rawBody: RequestHandler = (req: Request, res: Response, next: NextFunction) =>
  raw({ type: () => true, limit: MAX_BYTES })(req, res, (err?: any) => {
    if (err?.type === 'entity.too.large') return void res.status(413).json({ error: 'That file is larger than 5 MB.' });
    if (err) return void res.status(400).json({ error: 'Could not read the upload.' });
    next();
  });

export function checkFile(filename: string, body: unknown): { ok: true; name: string; mime: string; buf: Buffer } | { ok: false; error: string } {
  const buf = Buffer.isBuffer(body) ? body : Buffer.alloc(0);
  if (!buf.length) return { ok: false, error: 'The file is empty.' };
  const name = safeName(filename); const ext = name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';
  const t = TYPES[ext];
  if (!t) return { ok: false, error: `This file type is not allowed. Use: ${ALLOWED_EXTENSIONS.join(', ')}.` };
  if (!t.ok(buf)) return { ok: false, error: `The file does not look like a real .${ext} file.` };
  return { ok: true, name, mime: t.mime, buf };
}

export function documentsRouter(db: Db) {
  const r = Router();
  const uid = (req: Request) => req.auth!.user.id;
  const canManage = (req: Request) => req.auth!.permissions.has('documents.manage');
  const used = async (tx: Db) => Number((await tx.query('SELECT COALESCE(sum(size_bytes),0) AS n FROM document_versions')).rows[0].n);
  const clientOk = async (id?: number | null) => !id || (await db.query('SELECT 1 FROM clients WHERE id = $1', [id])).rows.length > 0;
  const shape = (d: any) => ({ id: Number(d.id), title: d.title, category: d.category, access: d.access, description: d.description, clientId: d.client_id == null ? null : Number(d.client_id),
    clientName: d.client_name ?? null, currentVersion: d.current_version, isArchived: d.is_archived, updatedAt: d.updated_at, filename: d.filename, sizeBytes: d.size_bytes });

  r.get('/documents', requirePermission('documents.read'), wrap(async (req, res) => {
    const f = z.object({ category: z.enum(CATEGORIES).optional(), q: z.string().trim().max(100).optional(), archived: z.enum(['true', 'false']).default('false') })
      .safeParse(Object.fromEntries(Object.entries(req.query).filter(([, v]) => typeof v === 'string' && v !== '')));
    if (!f.success) return void bad(res, f.error);
    const params: unknown[] = [canManage(req), f.data.archived === 'true']; const where = [`($1::boolean OR d.access = 'staff')`, 'd.is_archived = $2'];
    if (f.data.category) { params.push(f.data.category); where.push(`d.category = $${params.length}`); }
    if (f.data.q) { params.push(`%${likeEscape(f.data.q)}%`); where.push(`(d.title ILIKE $${params.length} ESCAPE '\\' OR d.description ILIKE $${params.length} ESCAPE '\\')`); }
    const rows = (await db.query(`SELECT d.*, c.name AS client_name, v.filename, v.size_bytes FROM documents d LEFT JOIN clients c ON c.id = d.client_id
      JOIN document_versions v ON v.document_id = d.id AND v.version = d.current_version WHERE ${where.join(' AND ')} ORDER BY d.updated_at DESC LIMIT 200`, params)).rows;
    res.json({ documents: rows.map(shape), allowedTypes: ALLOWED_EXTENSIONS, maxBytes: MAX_BYTES, ...(canManage(req) ? { storageUsedBytes: await used(db), storageCapBytes: STORAGE_CAP_BYTES } : {}) });
  }));

  // A restricted document looks like it does not exist to people without documents.manage.
  const visible = async (req: Request, id: number) => {
    const d = (await db.query(`SELECT d.*, c.name AS client_name FROM documents d LEFT JOIN clients c ON c.id = d.client_id WHERE d.id = $1`, [id])).rows[0];
    return d && (d.access === 'staff' || canManage(req)) ? d : null;
  };

  r.get('/documents/:id', requirePermission('documents.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Document not found.' });
    const d = await visible(req, i.data); if (!d) return void res.status(404).json({ error: 'Document not found.' });
    const v = (await db.query(`SELECT v.version, v.filename, v.size_bytes, v.sha256, v.created_at, u.full_name AS uploaded_by FROM document_versions v LEFT JOIN users u ON u.id = v.uploaded_by WHERE v.document_id = $1 ORDER BY v.version DESC`, [i.data])).rows;
    res.json({ document: { ...shape({ ...d, filename: v[0]?.filename, size_bytes: v[0]?.size_bytes }) }, versions: v.map((x) => ({ version: x.version, filename: x.filename, sizeBytes: x.size_bytes, sha256: x.sha256, uploadedAt: x.created_at, uploadedBy: x.uploaded_by })) });
  }));

  r.get('/documents/:id/download', requirePermission('documents.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const ver = z.coerce.number().int().positive().optional().safeParse(req.query.version);
    if (!i.success || !ver.success) return void res.status(404).json({ error: 'Document not found.' });
    const d = await visible(req, i.data); if (!d) return void res.status(404).json({ error: 'Document not found.' });
    const f = (await db.query('SELECT filename, mime_type, content FROM document_versions WHERE document_id = $1 AND version = $2', [i.data, ver.data ?? d.current_version])).rows[0];
    if (!f) return void res.status(404).json({ error: 'Version not found.' });
    await audit(db, { userId: uid(req), action: 'document.downloaded', entity: 'document', entityId: String(i.data), ip: req.ip, meta: { version: ver.data ?? d.current_version } });
    res.setHeader('Content-Type', f.mime_type); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${f.filename.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`);
    res.send(Buffer.from(f.content));
  }));

  r.post('/documents', requirePermission('documents.manage'), rawBody, wrap(async (req, res) => {
    const m = meta.safeParse({ ...req.query }); if (!m.success) return void bad(res, m.error);
    const file = checkFile(m.data.filename, req.body); if (!file.ok) return void res.status(400).json({ error: file.error });
    if (!(await clientOk(m.data.clientId))) return void res.status(400).json({ error: 'Choose an existing client.' });
    const out = await db.transaction(async (tx) => {
      if ((await used(tx)) + file.buf.length > STORAGE_CAP_BYTES) return null;
      const d = (await tx.query(`INSERT INTO documents (title, category, access, description, client_id, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
        [m.data.title, m.data.category, m.data.access, m.data.description ?? null, m.data.clientId ?? null, uid(req)])).rows[0].id;
      await tx.query(`INSERT INTO document_versions (document_id, version, filename, mime_type, size_bytes, sha256, content, uploaded_by) VALUES ($1,1,$2,$3,$4,$5,$6,$7)`,
        [d, file.name, file.mime, file.buf.length, createHash('sha256').update(file.buf).digest('hex'), file.buf, uid(req)]);
      return d;
    });
    if (out == null) return void res.status(507).json({ error: 'Document storage is full. Archive or move files before adding more.' });
    await audit(db, { userId: uid(req), action: 'document.created', entity: 'document', entityId: String(out), ip: req.ip, meta: { category: m.data.category, access: m.data.access, bytes: file.buf.length } });
    res.status(201).json({ id: Number(out) });
  }));

  r.post('/documents/:id/versions', requirePermission('documents.manage'), rawBody, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const fn = z.string().trim().min(1).max(200).safeParse(req.query.filename);
    if (!i.success) return void res.status(404).json({ error: 'Document not found.' }); if (!fn.success) return void res.status(400).json({ error: 'Send the file name.' });
    const file = checkFile(fn.data, req.body); if (!file.ok) return void res.status(400).json({ error: file.error });
    const out = await db.transaction(async (tx) => {
      const d = (await tx.query('SELECT current_version FROM documents WHERE id = $1 FOR UPDATE', [i.data])).rows[0]; if (!d) return 'missing' as const;
      if ((await used(tx)) + file.buf.length > STORAGE_CAP_BYTES) return 'full' as const;
      const n = d.current_version + 1;
      await tx.query(`INSERT INTO document_versions (document_id, version, filename, mime_type, size_bytes, sha256, content, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
        [i.data, n, file.name, file.mime, file.buf.length, createHash('sha256').update(file.buf).digest('hex'), file.buf, uid(req)]);
      await tx.query('UPDATE documents SET current_version = $2, updated_at = now() WHERE id = $1', [i.data, n]);
      return n;
    });
    if (out === 'missing') return void res.status(404).json({ error: 'Document not found.' });
    if (out === 'full') return void res.status(507).json({ error: 'Document storage is full. Archive or move files before adding more.' });
    await audit(db, { userId: uid(req), action: 'document.version_added', entity: 'document', entityId: String(i.data), ip: req.ip, meta: { version: out } });
    res.status(201).json({ version: out });
  }));

  r.patch('/documents/:id', requirePermission('documents.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patch.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Document not found.' }); if (!p.success) return void bad(res, p.error);
    const map: Record<string, string> = { title: 'title', category: 'category', access: 'access', description: 'description', clientId: 'client_id', isArchived: 'is_archived' }; const keys = Object.keys(p.data);
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if ('clientId' in p.data && !(await clientOk(p.data.clientId))) return void res.status(400).json({ error: 'Choose an existing client.' });
    const u = await db.query(`UPDATE documents SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, ...keys.map((k) => (p.data as any)[k] ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Document not found.' });
    await audit(db, { userId: uid(req), action: keys.includes('isArchived') ? (p.data.isArchived ? 'document.archived' : 'document.restored') : keys.includes('access') ? 'document.access_changed' : 'document.updated', entity: 'document', entityId: String(i.data), ip: req.ip, meta: { fields: keys } });
    res.json({ ok: true });
  }));
  return r;
}
