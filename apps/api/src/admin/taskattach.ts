import { createHash } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';
import { STORAGE_CAP_BYTES, checkFile, rawBody } from './documents.js';

/** Files attached to a task. Same accepted types, 5 MB limit and storage cap as the Documents module. */
export function taskAttachmentsRouter(db: Db) {
  const r = Router(); const uid = (req: any) => req.auth!.user.id as string;
  const taskOk = async (id: unknown) => { const i = idSchema.safeParse(id); return i.success && (await db.query('SELECT 1 FROM tasks WHERE id = $1', [i.data])).rows.length ? i.data : null; };

  r.get('/tasks/:id/attachments', requirePermission('projects.read'), wrap(async (req, res) => {
    const t = await taskOk(req.params.id); if (!t) return void res.status(404).json({ error: 'Task not found.' });
    res.json({ attachments: (await db.query(`SELECT d.id, d.title, v.filename, v.size_bytes, d.created_at FROM documents d JOIN document_versions v ON v.document_id = d.id AND v.version = d.current_version WHERE d.task_id = $1 AND NOT d.is_archived ORDER BY d.id LIMIT 50`, [t])).rows
      .map((a) => ({ id: Number(a.id), title: a.title, filename: a.filename, size: a.size_bytes, at: a.created_at })) });
  }));

  r.post('/tasks/:id/attachments', requirePermission('projects.write'), rawBody, wrap(async (req, res) => {
    const t = await taskOk(req.params.id); if (!t) return void res.status(404).json({ error: 'Task not found.' });
    const q = z.object({ filename: z.string().trim().min(1).max(200), title: z.string().trim().max(150).optional() }).safeParse(req.query); if (!q.success) return void res.status(400).json({ error: 'Choose a file.' });
    const file = checkFile(q.data.filename, req.body); if (!file.ok) return void res.status(400).json({ error: file.error });
    const out = await db.transaction(async (tx) => {
      if (Number((await tx.query('SELECT COALESCE(sum(size_bytes),0) AS n FROM document_versions')).rows[0].n) + file.buf.length > STORAGE_CAP_BYTES) return null;
      const d = (await tx.query(`INSERT INTO documents (title, category, access, task_id, created_by) VALUES ($1,'project','staff',$2,$3) RETURNING id`, [(q.data.title || file.name).slice(0, 150), t, uid(req)])).rows[0].id;
      await tx.query(`INSERT INTO document_versions (document_id, version, filename, mime_type, size_bytes, sha256, content, uploaded_by) VALUES ($1,1,$2,$3,$4,$5,$6,$7)`, [d, file.name, file.mime, file.buf.length, createHash('sha256').update(file.buf).digest('hex'), file.buf, uid(req)]);
      return d;
    });
    if (out == null) return void res.status(507).json({ error: 'File storage is full. Remove old files before adding more.' });
    await audit(db, { userId: uid(req), action: 'task.attachment_added', entity: 'task', entityId: String(t), ip: req.ip, meta: { bytes: file.buf.length } }); res.status(201).json({ id: Number(out) });
  }));

  r.get('/tasks/:id/attachments/:docId/download', requirePermission('projects.read'), wrap(async (req, res) => {
    const t = await taskOk(req.params.id); const d = idSchema.safeParse(req.params.docId);
    const f = t && d.success ? (await db.query(`SELECT v.filename, v.mime_type, v.content FROM documents x JOIN document_versions v ON v.document_id = x.id AND v.version = x.current_version WHERE x.id = $1 AND x.task_id = $2 AND NOT x.is_archived`, [d.data, t])).rows[0] : null;
    if (!f) return void res.status(404).json({ error: 'Attachment not found.' });
    res.setHeader('Content-Type', f.mime_type); res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Disposition', `attachment; filename="${f.filename.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(f.filename)}`); res.send(Buffer.from(f.content));
  }));

  r.delete('/tasks/:id/attachments/:docId', requirePermission('projects.write'), wrap(async (req, res) => {
    const t = await taskOk(req.params.id); const d = idSchema.safeParse(req.params.docId);
    const u = t && d.success ? await db.query('DELETE FROM documents WHERE id = $1 AND task_id = $2 RETURNING id', [d.data, t]) : null;
    if (!u?.rows.length) return void res.status(404).json({ error: 'Attachment not found.' });
    await audit(db, { userId: uid(req), action: 'task.attachment_removed', entity: 'task', entityId: String(t), ip: req.ip }); res.json({ ok: true });
  }));
  return r;
}
