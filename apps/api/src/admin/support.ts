import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { activeInternalUser, bad, emptyToUndef, idSchema, optText, optUuid } from './common.js';

const STATUSES = ['open', 'in_progress', 'waiting_on_client', 'resolved', 'closed'] as const;
const SEL = `SELECT t.id, t.client_id, c.name AS client_name, c.company, t.project_id, p.name AS project_name, t.subject, t.priority, t.status, t.assigned_to, u.full_name AS assigned_name, t.resolution_notes, t.created_at, t.updated_at, t.resolved_at
  FROM support_tickets t JOIN clients c ON c.id = t.client_id LEFT JOIN projects p ON p.id = t.project_id LEFT JOIN users u ON u.id = t.assigned_to`;
const out = (t: any) => ({ id: Number(t.id), clientId: Number(t.client_id), clientName: t.company || t.client_name, projectId: t.project_id == null ? null : Number(t.project_id), projectName: t.project_name, subject: t.subject, priority: t.priority,
  status: t.status, assignedTo: t.assigned_to, assignedName: t.assigned_name, resolutionNotes: t.resolution_notes, createdAt: t.created_at, updatedAt: t.updated_at, resolvedAt: t.resolved_at });

export function supportRouter(db: Db) {
  const r = Router(); const uid = (req: Request) => req.auth!.user.id;

  r.get('/support/tickets', requirePermission('support.read'), wrap(async (req, res) => {
    const where: string[] = []; const params: unknown[] = [];
    const s = String(req.query.status ?? '');
    if (s === 'active') where.push(`t.status NOT IN ('resolved','closed')`); else if ((STATUSES as readonly string[]).includes(s)) { params.push(s); where.push(`t.status = $${params.length}`); }
    const c = idSchema.safeParse(req.query.clientId); if (c.success) { params.push(c.data); where.push(`t.client_id = $${params.length}`); }
    if (req.query.assigned === 'me') { params.push(uid(req)); where.push(`t.assigned_to = $${params.length}`); }
    const rows = (await db.query(`${SEL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE t.priority WHEN 'high' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, t.updated_at DESC LIMIT 200`, params)).rows;
    res.json({ tickets: rows.map(out) });
  }));

  r.get('/support/tickets/:id', requirePermission('support.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Ticket not found.' });
    const t = (await db.query(`${SEL} WHERE t.id = $1`, [i.data])).rows[0]; if (!t) return void res.status(404).json({ error: 'Ticket not found.' });
    const m = (await db.query(`SELECT m.id, m.author_type, m.body, m.is_internal, m.created_at, u.full_name AS author FROM ticket_messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.ticket_id = $1 ORDER BY m.created_at, m.id`, [i.data])).rows;
    res.json({ ticket: out(t), messages: m.map((x) => ({ id: Number(x.id), from: x.author_type, author: x.author, body: x.body, internal: x.is_internal, createdAt: x.created_at })) });
  }));

  r.post('/support/tickets', requirePermission('support.write'), wrap(async (req, res) => {
    const p = z.object({ clientId: idSchema, subject: z.string().trim().min(3).max(150), message: z.string().trim().min(1).max(4000), priority: z.enum(['low', 'normal', 'high']).default('normal'), projectId: z.preprocess(emptyToUndef, idSchema.nullish()) }).safeParse(req.body);
    if (!p.success) return void bad(res, p.error); const d = p.data;
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1', [d.clientId])).rows.length) return void res.status(400).json({ error: 'Choose a valid client.', fields: { clientId: 'Choose a valid client.' } });
    if (d.projectId && !(await db.query('SELECT 1 FROM projects WHERE id = $1 AND client_id = $2', [d.projectId, d.clientId])).rows.length) return void res.status(400).json({ error: 'That project does not belong to this client.' });
    const id = await db.transaction(async (tx) => {
      const t = await tx.query('INSERT INTO support_tickets (client_id, project_id, subject, priority, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id', [d.clientId, d.projectId ?? null, d.subject, d.priority, uid(req)]);
      await tx.query(`INSERT INTO ticket_messages (ticket_id, user_id, author_type, body) VALUES ($1,$2,'staff',$3)`, [t.rows[0].id, uid(req), d.message]);
      return Number(t.rows[0].id);
    });
    await audit(db, { userId: uid(req), action: 'ticket.created', entity: 'ticket', entityId: String(id), ip: req.ip, meta: { by: 'staff' } }); res.status(201).json({ id });
  }));

  r.post('/support/tickets/:id/messages', requirePermission('support.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = z.object({ body: z.string().trim().min(1).max(4000), internal: z.boolean().default(false) }).safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Ticket not found.' }); if (!p.success) return void bad(res, p.error);
    const code = await db.transaction(async (tx) => {
      const t = (await tx.query('SELECT status FROM support_tickets WHERE id = $1 FOR UPDATE', [i.data])).rows[0];
      if (!t) return 404; if (t.status === 'closed') return 409;
      await tx.query(`INSERT INTO ticket_messages (ticket_id, user_id, author_type, body, is_internal) VALUES ($1,$2,'staff',$3,$4)`, [i.data, uid(req), p.data.body, p.data.internal]);
      await tx.query('UPDATE support_tickets SET updated_at = now() WHERE id = $1', [i.data]); return 201;
    });
    if (code === 404) return void res.status(404).json({ error: 'Ticket not found.' });
    if (code === 409) return void res.status(409).json({ error: 'This ticket is closed. Reopen it first.' });
    res.status(201).json({ ok: true });
  }));

  r.patch('/support/tickets/:id', requirePermission('support.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id);
    const p = z.object({ status: z.enum(STATUSES), priority: z.enum(['low', 'normal', 'high']), assignedTo: optUuid, resolutionNotes: optText(2000) }).partial().strict().safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Ticket not found.' }); if (!p.success) return void bad(res, p.error);
    const map: Record<string, string> = { status: 'status', priority: 'priority', assignedTo: 'assigned_to', resolutionNotes: 'resolution_notes' };
    const keys = Object.keys(p.data); if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if (!(await activeInternalUser(db, p.data.assignedTo))) return void res.status(400).json({ error: 'Assignee is not valid.' });
    const resolved = p.data.status ? `, resolved_at = CASE WHEN $${keys.length + 2}::text IN ('resolved','closed') THEN COALESCE(resolved_at, now()) ELSE NULL END` : '';
    const u = await db.query(`UPDATE support_tickets SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}${resolved}, updated_at = now() WHERE id = $1 RETURNING id`,
      [i.data, ...keys.map((k) => (p.data as any)[k] ?? null), ...(p.data.status ? [p.data.status] : [])]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Ticket not found.' });
    await audit(db, { userId: uid(req), action: 'ticket.updated', entity: 'ticket', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));
  return r;
}
