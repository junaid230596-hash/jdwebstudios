import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';

export function taskCommentsRouter(db: Db) {
  const r = Router();
  const exists = async (id: number) => (await db.query('SELECT 1 FROM tasks WHERE id = $1', [id])).rows.length > 0;

  r.get('/tasks/:id/comments', requirePermission('projects.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success || !(await exists(i.data))) return void res.status(404).json({ error: 'Task not found.' });
    const rows = (await db.query(`SELECT c.id, c.body, c.created_at, u.full_name FROM task_comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.task_id = $1 ORDER BY c.id LIMIT 200`, [i.data])).rows;
    res.json({ comments: rows.map((c) => ({ id: Number(c.id), body: c.body, createdAt: c.created_at, author: c.full_name ?? 'Former team member' })) });
  }));

  r.post('/tasks/:id/comments', requirePermission('projects.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = z.object({ body: z.string().trim().min(1).max(1000) }).safeParse(req.body);
    if (!i.success || !(await exists(i.data))) return void res.status(404).json({ error: 'Task not found.' });
    if (!p.success) return void res.status(400).json({ error: 'Write a comment of up to 1000 characters.' });
    const c = await db.query('INSERT INTO task_comments (task_id, user_id, body) VALUES ($1,$2,$3) RETURNING id', [i.data, req.auth!.user.id, p.data.body]);
    await audit(db, { userId: req.auth!.user.id, action: 'task.commented', entity: 'task', entityId: String(i.data), ip: req.ip });
    res.status(201).json({ id: Number(c.rows[0].id) });
  }));
  return r;
}
