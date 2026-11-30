import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { hashToken, newToken } from '../auth/password.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { bad, emptyToUndef, idSchema, optText } from './common.js';
import { config } from '../config.js';

/** Staff tools for client portal access. No email is sent: a link is shown once for staff to pass on themselves. */
export function clientPortalAdminRouter(db: Db) {
  const r = Router(); const uid = (req: Request) => req.auth!.user.id;

  r.get('/clients/:id/portal', requirePermission('clients.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Client not found.' });
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1', [i.data])).rows.length) return void res.status(404).json({ error: 'Client not found.' });
    const users = (await db.query(`SELECT u.id, u.email, u.full_name, u.is_active, u.created_at, (SELECT max(a.created_at) FROM audit_logs a WHERE a.user_id = u.id AND a.action = 'login.success') AS last_login
      FROM client_users cu JOIN users u ON u.id = cu.user_id WHERE cu.client_id = $1 ORDER BY u.created_at`, [i.data])).rows;
    const invites = (await db.query(`SELECT id, email, expires_at FROM client_invites WHERE client_id = $1 AND used_at IS NULL AND expires_at > now() ORDER BY id DESC`, [i.data])).rows;
    const docs = (await db.query(`SELECT d.id, d.title, d.url, d.description, p.name AS project_name FROM client_documents d LEFT JOIN projects p ON p.id = d.project_id WHERE d.client_id = $1 ORDER BY d.id DESC`, [i.data])).rows;
    res.json({ users: users.map((u) => ({ id: u.id, email: u.email, fullName: u.full_name, isActive: u.is_active, createdAt: u.created_at, lastLogin: u.last_login })),
      invites: invites.map((v) => ({ id: Number(v.id), email: v.email, expiresAt: v.expires_at })), documents: docs.map((d) => ({ id: Number(d.id), title: d.title, url: d.url, description: d.description, projectName: d.project_name })) });
  }));

  r.post('/clients/:id/portal/invites', requirePermission('clients.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = z.object({ email: z.string().trim().toLowerCase().email().max(254) }).safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Client not found.' }); if (!p.success) return void res.status(400).json({ error: 'Enter a valid email address.', fields: { email: 'Enter a valid email address.' } });
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1 AND archived_at IS NULL', [i.data])).rows.length) return void res.status(404).json({ error: 'Client not found.' });
    if ((await db.query('SELECT 1 FROM users WHERE email = $1', [p.data.email])).rows.length) return void res.status(409).json({ error: 'An account with this email already exists. Use "Create reset link" on that person instead.' });
    const token = newToken();
    await db.transaction(async (tx) => {
      await tx.query('DELETE FROM client_invites WHERE client_id = $1 AND email = $2 AND used_at IS NULL', [i.data, p.data.email]);
      await tx.query(`INSERT INTO client_invites (client_id, email, token_hash, expires_at, created_by) VALUES ($1,$2,$3, now() + interval '7 days', $4)`, [i.data, p.data.email, hashToken(token), uid(req)]);
    });
    await audit(db, { userId: uid(req), action: 'client.invite_created', entity: 'client', entityId: String(i.data), ip: req.ip, meta: { email: p.data.email } });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({ link: `${config.PORTAL_URL}/invite?token=${token}`, expiresInDays: 7, note: 'Send this link to the client yourself. It works once and cannot be shown again.' });
  }));
  r.delete('/portal/invites/:id', requirePermission('clients.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Invitation not found.' });
    const d = await db.query('DELETE FROM client_invites WHERE id = $1 AND used_at IS NULL RETURNING id', [i.data]);
    if (!d.rows.length) return void res.status(404).json({ error: 'Invitation not found.' });
    await audit(db, { userId: uid(req), action: 'client.invite_revoked', entity: 'invite', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));

  const clientUser = async (id: string) => (await db.query(`SELECT u.id FROM users u JOIN client_users cu ON cu.user_id = u.id WHERE u.id = $1 AND u.user_type = 'client'`, [id])).rows[0];
  r.patch('/portal/users/:userId/active', requirePermission('clients.write'), wrap(async (req, res) => {
    const i = z.string().uuid().safeParse(req.params.userId); const p = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!i.success || !p.success) return void res.status(400).json({ error: 'Invalid request.' });
    if (!(await clientUser(i.data))) return void res.status(404).json({ error: 'Portal user not found.' });
    await db.query('UPDATE users SET is_active = $1, updated_at = now() WHERE id = $2', [p.data.isActive, i.data]);
    if (!p.data.isActive) await db.query('DELETE FROM sessions WHERE user_id = $1', [i.data]);
    await audit(db, { userId: uid(req), action: p.data.isActive ? 'client.user_activated' : 'client.user_deactivated', entity: 'user', entityId: i.data, ip: req.ip }); res.json({ ok: true });
  }));
  r.post('/portal/users/:userId/reset-link', requirePermission('clients.write'), wrap(async (req, res) => {
    const i = z.string().uuid().safeParse(req.params.userId); if (!i.success) return void res.status(404).json({ error: 'Portal user not found.' });
    if (!(await clientUser(i.data))) return void res.status(404).json({ error: 'Portal user not found.' });
    const token = newToken();
    await db.query(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '24 hours')`, [i.data, hashToken(token)]);
    await audit(db, { userId: uid(req), action: 'client.reset_link_created', entity: 'user', entityId: i.data, ip: req.ip });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({ link: `${config.PORTAL_URL}/reset-password?token=${token}`, expiresInHours: 24, note: 'Send this link to the client yourself. It works once.' });
  }));

  const doc = z.object({ title: z.string().trim().min(2).max(150), url: z.string().trim().max(500).url().refine((u) => u.startsWith('https://'), 'Use a secure https:// link'), description: optText(500), projectId: z.preprocess(emptyToUndef, idSchema.nullish()) });
  r.post('/clients/:id/documents', requirePermission('clients.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = doc.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Client not found.' }); if (!p.success) return void bad(res, p.error);
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1', [i.data])).rows.length) return void res.status(404).json({ error: 'Client not found.' });
    if (p.data.projectId && !(await db.query('SELECT 1 FROM projects WHERE id = $1 AND client_id = $2', [p.data.projectId, i.data])).rows.length) return void res.status(400).json({ error: 'That project does not belong to this client.' });
    const c = await db.query('INSERT INTO client_documents (client_id, project_id, title, url, description, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id', [i.data, p.data.projectId ?? null, p.data.title, p.data.url, p.data.description ?? null, uid(req)]);
    await audit(db, { userId: uid(req), action: 'document.shared', entity: 'document', entityId: String(c.rows[0].id), ip: req.ip, meta: { clientId: i.data } }); res.status(201).json({ id: Number(c.rows[0].id) });
  }));
  r.delete('/documents/:id', requirePermission('clients.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Document not found.' });
    const d = await db.query('DELETE FROM client_documents WHERE id = $1 RETURNING id', [i.data]); if (!d.rows.length) return void res.status(404).json({ error: 'Document not found.' });
    await audit(db, { userId: uid(req), action: 'document.removed', entity: 'document', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));
  return r;
}
