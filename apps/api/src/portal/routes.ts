import { testimonialInput } from '../admin/testimonials.js';
import { issuerFor } from '../admin/issuer.js';
import { Router, type RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { hashPassword, hashToken, passwordSchema } from '../auth/password.js';
import { loadSession, wrap } from '../auth/middleware.js';
import { TODAY_IST, bad, idSchema } from '../admin/common.js';
import { rupees } from '../admin/money.js';
import { portalLeadManagerRouter } from './leadmanager.js';

declare global { namespace Express { interface Request { clientId?: number } } }

/**
 * Everything here is scoped to the signed-in client's own company. The client id comes ONLY from the
 * server-side account link (client_users), never from the URL, query string or request body.
 */
export function portalRouter(db: Db, opts: { ticketLimit: number }) {
  const r = Router();
  r.use(loadSession(db));

  // ---------- public: invitations ----------
  const inviteLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many attempts. Try again later.' } });
  const inviteRow = async (token: unknown) => {
    if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null;
    return (await db.query(`SELECT i.id, i.client_id, i.email, c.name AS client_name, c.company FROM client_invites i JOIN clients c ON c.id = i.client_id
      WHERE i.token_hash = $1 AND i.used_at IS NULL AND i.expires_at > now()`, [hashToken(token)])).rows[0] ?? null;
  };
  r.post('/invite-info', inviteLimiter, wrap(async (req, res) => {
    const i = await inviteRow(req.body?.token);
    if (!i) return void res.status(400).json({ error: 'This invitation is invalid or has expired. Ask JD Web Studios for a new one.' });
    res.json({ email: i.email, clientName: i.company || i.client_name });
  }));
  r.post('/accept-invite', inviteLimiter, wrap(async (req, res) => {
    const p = z.object({ token: z.string().min(20).max(200), fullName: z.string().trim().min(2).max(100), password: passwordSchema }).safeParse(req.body);
    if (!p.success) return void bad(res, p.error);
    const i = await inviteRow(p.data.token);
    if (!i) return void res.status(400).json({ error: 'This invitation is invalid or has expired. Ask JD Web Studios for a new one.' });
    if ((await db.query('SELECT 1 FROM users WHERE email = $1', [i.email])).rows.length) return void res.status(409).json({ error: 'An account with this email already exists. Ask for a password reset link instead.' });
    const hash = await hashPassword(p.data.password);
    const userId = await db.transaction(async (tx) => {
      const used = await tx.query('UPDATE client_invites SET used_at = now() WHERE id = $1 AND used_at IS NULL RETURNING id', [i.id]);
      if (!used.rows.length) return null;
      const u = await tx.query(`INSERT INTO users (email, password_hash, full_name, user_type, email_verified_at) VALUES ($1,$2,$3,'client', now()) RETURNING id`, [i.email, hash, p.data.fullName]);
      await tx.query('INSERT INTO client_users (user_id, client_id) VALUES ($1,$2)', [u.rows[0].id, i.client_id]);
      return u.rows[0].id as string;
    });
    if (!userId) return void res.status(400).json({ error: 'This invitation has already been used.' });
    await audit(db, { userId, action: 'client.invite_accepted', entity: 'client', entityId: String(i.client_id), ip: req.ip });
    res.status(201).json({ ok: true });
  }));

  // ---------- everything below needs a signed-in client account ----------
  const requireClient: RequestHandler = wrap(async (req, res, next) => {
    if (!req.auth) return void res.status(401).json({ error: 'Please sign in.' });
    if (req.auth.user.userType !== 'client') return void res.status(403).json({ error: 'This area is for client accounts.' });
    const m = (await db.query('SELECT client_id FROM client_users WHERE user_id = $1', [req.auth.user.id])).rows[0];
    if (!m) return void res.status(403).json({ error: 'This account is not linked to a client.' });
    req.clientId = Number(m.client_id); next();
  });
  r.use(requireClient);
  r.use(portalLeadManagerRouter(db));
  const cid = (req: { clientId?: number }) => req.clientId as number;
  const notFound = (res: any, what: string) => res.status(404).json({ error: `${what} not found.` });

  r.get('/me', wrap(async (req, res) => {
    const c = (await db.query('SELECT name, company FROM clients WHERE id = $1', [cid(req)])).rows[0];
    res.json({ user: { fullName: req.auth!.user.fullName, email: req.auth!.user.email }, client: { name: c.name, company: c.company } });
  }));
  r.patch('/profile', wrap(async (req, res) => {
    const p = z.object({ fullName: z.string().trim().min(2).max(100) }).strict().safeParse(req.body);
    if (!p.success) return void bad(res, p.error);
    await db.query('UPDATE users SET full_name = $1, updated_at = now() WHERE id = $2', [p.data.fullName, req.auth!.user.id]);
    await audit(db, { userId: req.auth!.user.id, action: 'client.profile_updated', ip: req.ip }); res.json({ ok: true });
  }));

  r.get('/testimonial', wrap(async (req, res) => {
    const t = (await db.query('SELECT author_name, author_role, body, status FROM testimonials WHERE client_id = $1', [cid(req)])).rows[0];
    res.json({ testimonial: t ? { authorName: t.author_name, authorRole: t.author_role, body: t.body, status: t.status } : null });
  }));
  // One per client. It can be changed until it is approved; a change sends it back for review.
  r.post('/testimonial', wrap(async (req, res) => {
    const p = testimonialInput.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: 'Add your name and a testimonial of 20 to 600 characters.' });
    const u = await db.query(`INSERT INTO testimonials (client_id, author_name, author_role, body) VALUES ($1,$2,$3,$4)
      ON CONFLICT (client_id) DO UPDATE SET author_name = EXCLUDED.author_name, author_role = EXCLUDED.author_role, body = EXCLUDED.body, status = 'pending', decided_by = NULL, decided_at = NULL, updated_at = now()
      WHERE testimonials.status <> 'approved' RETURNING id`, [cid(req), p.data.authorName, p.data.authorRole || null, p.data.body]);
    if (!u.rows.length) return void res.status(409).json({ error: 'Your testimonial is already published. Contact us if you would like it changed.' });
    res.status(201).json({ ok: true });
  }));

  r.get('/knowledge', wrap(async (_req, res) => {
    res.json({ articles: (await db.query(`SELECT id, title, body FROM kb_articles WHERE status = 'published' ORDER BY title LIMIT 100`)).rows.map((a) => ({ id: Number(a.id), title: a.title, body: a.body })) });
  }));

  r.get('/dashboard', wrap(async (req, res) => {
    const c = cid(req);
    const proj = (await db.query(`SELECT count(*) FILTER (WHERE status IN ('planning','active','on_hold'))::int AS active, count(*) FILTER (WHERE status = 'completed')::int AS completed FROM projects WHERE client_id = $1 AND archived_at IS NULL AND client_visible`, [c])).rows[0];
    const inv = (await db.query(`SELECT count(*) FILTER (WHERE total_paise - paid > 0)::int AS unpaid, COALESCE(sum(total_paise - paid),0) AS due,
        count(*) FILTER (WHERE total_paise - paid > 0 AND due_date IS NOT NULL AND due_date < ${TODAY_IST})::int AS overdue
      FROM (SELECT i.total_paise, i.due_date, COALESCE((SELECT sum(amount_paise) FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL),0) AS paid FROM invoices i WHERE i.client_id = $1 AND i.status = 'issued') t`, [c])).rows[0];
    const t = (await db.query(`SELECT count(*)::int AS open FROM support_tickets WHERE client_id = $1 AND status NOT IN ('resolved','closed')`, [c])).rows[0];
    res.json({ projects: proj, invoices: { unpaid: inv.unpaid, balanceDue: rupees(inv.due), overdue: inv.overdue }, openTickets: t.open });
  }));

  // ---------- projects (no internal notes, no tasks) ----------
  r.get('/projects', wrap(async (req, res) => {
    const q = await db.query(`SELECT p.id, p.name, p.description, p.status, to_char(p.start_date,'YYYY-MM-DD') AS start_date, to_char(p.due_date,'YYYY-MM-DD') AS due_date,
        (SELECT count(*)::int FROM project_milestones m WHERE m.project_id = p.id) AS ms_total, (SELECT count(*)::int FROM project_milestones m WHERE m.project_id = p.id AND m.status = 'done') AS ms_done
      FROM projects p WHERE p.client_id = $1 AND p.archived_at IS NULL AND p.client_visible ORDER BY p.id DESC`, [cid(req)]);
    res.json({ projects: q.rows.map((p) => ({ id: Number(p.id), name: p.name, description: p.description, status: p.status, startDate: p.start_date, dueDate: p.due_date, milestonesDone: p.ms_done, milestonesTotal: p.ms_total })) });
  }));
  r.get('/projects/:id', wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void notFound(res, 'Project');
    const p = (await db.query(`SELECT id, name, description, status, to_char(start_date,'YYYY-MM-DD') AS start_date, to_char(due_date,'YYYY-MM-DD') AS due_date FROM projects WHERE id = $1 AND client_id = $2 AND archived_at IS NULL AND client_visible`, [i.data, cid(req)])).rows[0];
    if (!p) return void notFound(res, 'Project');
    const ms = (await db.query(`SELECT id, title, description, to_char(due_date,'YYYY-MM-DD') AS due_date, status FROM project_milestones WHERE project_id = $1 ORDER BY due_date NULLS LAST, id`, [i.data])).rows;
    const docs = (await db.query('SELECT id, title, url, description FROM client_documents WHERE client_id = $1 AND project_id = $2 ORDER BY id DESC', [cid(req), i.data])).rows;
    res.json({ project: { id: Number(p.id), name: p.name, description: p.description, status: p.status, startDate: p.start_date, dueDate: p.due_date },
      milestones: ms.map((m) => ({ id: Number(m.id), title: m.title, description: m.description, dueDate: m.due_date, status: m.status })), documents: docs.map((d) => ({ id: Number(d.id), title: d.title, url: d.url, description: d.description })) });
  }));

  // ---------- invoices (issued only; drafts and voided invoices stay internal) ----------
  const INV = `SELECT i.currency, i.fx_rate_micro, i.original_total_minor, i.id, i.number, i.status, to_char(i.issue_date,'YYYY-MM-DD') AS issue_date, to_char(i.due_date,'YYYY-MM-DD') AS due_date, i.subtotal_paise, i.discount_paise, i.tax_label, i.tax_rate_bp, i.tax_paise, i.total_paise, i.notes,
    COALESCE((SELECT sum(amount_paise) FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL),0) AS paid FROM invoices i WHERE i.client_id = $1 AND i.status = 'issued'`;
  const invOut = (x: any) => {
    const total = Number(x.total_paise), paid = Number(x.paid);
    return { currency: x.currency, fxRate: x.fx_rate_micro == null ? null : Number(x.fx_rate_micro) / 1_000_000, originalTotal: x.original_total_minor == null ? null : Number(x.original_total_minor) / 100, id: Number(x.id), number: x.number, issueDate: x.issue_date, dueDate: x.due_date, subtotal: rupees(x.subtotal_paise), discount: rupees(x.discount_paise), taxLabel: x.tax_label, taxRatePercent: x.tax_rate_bp == null ? null : x.tax_rate_bp / 100,
      tax: rupees(x.tax_paise), total: total / 100, paid: paid / 100, outstanding: (total - paid) / 100, state: paid === 0 ? 'unpaid' : paid >= total ? 'paid' : 'partial', overdue: !!x.due_date && total - paid > 0 && x.due_date < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), notes: x.notes };
  };
  r.get('/invoices', wrap(async (req, res) => { res.json({ invoices: (await db.query(`${INV} ORDER BY i.issue_date DESC, i.id DESC`, [cid(req)])).rows.map(invOut) }); }));
  r.get('/invoices/:id', wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void notFound(res, 'Invoice');
    const x = (await db.query(`${INV} AND i.id = $2`, [cid(req), i.data])).rows[0]; if (!x) return void notFound(res, 'Invoice');
    const items = (await db.query('SELECT description, quantity_x100, unit_price_paise, line_total_paise FROM invoice_items WHERE invoice_id = $1 ORDER BY position', [i.data])).rows;
    const pays = (await db.query(`SELECT amount_paise, to_char(paid_on,'YYYY-MM-DD') AS paid_on, method, receipt_number FROM payments WHERE invoice_id = $1 AND voided_at IS NULL ORDER BY paid_on, id`, [i.data])).rows;
    const issuer = await issuerFor(db, (await db.query('SELECT status, issuer FROM invoices WHERE id = $1', [i.data])).rows[0]);
    res.json({ issuer, invoice: invOut(x), items: items.map((m) => ({ description: m.description, quantity: m.quantity_x100 / 100, unitPrice: Number(m.unit_price_paise) / 100, lineTotal: Number(m.line_total_paise) / 100 })),
      payments: pays.map((y) => ({ amount: rupees(y.amount_paise), paidOn: y.paid_on, method: y.method, receiptNumber: y.receipt_number })) });
  }));

  // ---------- proposals (sent, accepted or rejected; never drafts) ----------
  const PR = `SELECT id, number, title, scope, amount_paise, status, to_char(valid_until,'YYYY-MM-DD') AS valid_until, issuer FROM proposals WHERE client_id = $1 AND status <> 'draft'`;
  const prOut = (x: any) => ({ id: Number(x.id), number: x.number, title: x.title, scope: x.scope, amount: rupees(x.amount_paise), status: x.status, validUntil: x.valid_until, issuer: x.issuer });
  r.get('/proposals', wrap(async (req, res) => { res.json({ proposals: (await db.query(`${PR} ORDER BY id DESC`, [cid(req)])).rows.map(prOut) }); }));
  r.get('/proposals/:id', wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void notFound(res, 'Proposal');
    const x = (await db.query(`${PR} AND id = $2`, [cid(req), i.data])).rows[0]; if (!x) return void notFound(res, 'Proposal'); res.json({ proposal: prOut(x) });
  }));

  // ---------- maintenance plans and documents ----------
  r.get('/plans', wrap(async (req, res) => {
    const q = await db.query(`SELECT id, name, amount_paise, billing_interval, to_char(start_date,'YYYY-MM-DD') AS start_date, to_char(end_date,'YYYY-MM-DD') AS end_date, status FROM recurring_services WHERE client_id = $1 AND status IN ('active','paused') ORDER BY id DESC`, [cid(req)]);
    res.json({ plans: q.rows.map((s) => ({ id: Number(s.id), name: s.name, amount: rupees(s.amount_paise), interval: s.billing_interval, startDate: s.start_date, endDate: s.end_date, status: s.status })) });
  }));
  r.get('/documents', wrap(async (req, res) => {
    const q = await db.query(`SELECT d.id, d.title, d.url, d.description, p.name AS project_name FROM client_documents d LEFT JOIN projects p ON p.id = d.project_id WHERE d.client_id = $1 ORDER BY d.id DESC`, [cid(req)]);
    res.json({ documents: q.rows.map((d) => ({ id: Number(d.id), title: d.title, url: d.url, description: d.description, projectName: d.project_name })) });
  }));

  // ---------- support ----------
  const writeLimiter = rateLimit({ windowMs: 60 * 60_000, limit: opts.ticketLimit, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many messages. Please try again later.' } });
  const TK = `SELECT t.id, t.subject, t.priority, t.status, t.created_at, t.updated_at, t.project_id, p.name AS project_name FROM support_tickets t LEFT JOIN projects p ON p.id = t.project_id WHERE t.client_id = $1`;
  const tkOut = (t: any) => ({ id: Number(t.id), subject: t.subject, priority: t.priority, status: t.status, createdAt: t.created_at, updatedAt: t.updated_at, projectName: t.project_name });
  r.get('/tickets', wrap(async (req, res) => { res.json({ tickets: (await db.query(`${TK} ORDER BY t.updated_at DESC, t.id DESC LIMIT 200`, [cid(req)])).rows.map(tkOut) }); }));
  r.post('/tickets', writeLimiter, wrap(async (req, res) => {
    const p = z.object({ subject: z.string().trim().min(3).max(150), message: z.string().trim().min(1).max(4000), priority: z.enum(['low', 'normal', 'high']).default('normal'), projectId: z.preprocess((v) => (v === '' ? undefined : v), idSchema.nullish()) }).strict().safeParse(req.body);
    if (!p.success) return void bad(res, p.error);
    if (p.data.projectId && !(await db.query('SELECT 1 FROM projects WHERE id = $1 AND client_id = $2 AND client_visible AND archived_at IS NULL', [p.data.projectId, cid(req)])).rows.length)
      return void res.status(400).json({ error: 'Choose one of your own projects.', fields: { projectId: 'Choose one of your own projects.' } });
    const id = await db.transaction(async (tx) => {
      const t = await tx.query('INSERT INTO support_tickets (client_id, project_id, subject, priority, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id', [cid(req), p.data.projectId ?? null, p.data.subject, p.data.priority, req.auth!.user.id]);
      await tx.query(`INSERT INTO ticket_messages (ticket_id, user_id, author_type, body) VALUES ($1,$2,'client',$3)`, [t.rows[0].id, req.auth!.user.id, p.data.message]);
      return Number(t.rows[0].id);
    });
    await audit(db, { userId: req.auth!.user.id, action: 'ticket.created', entity: 'ticket', entityId: String(id), ip: req.ip, meta: { by: 'client' } });
    res.status(201).json({ id });
  }));
  r.get('/tickets/:id', wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void notFound(res, 'Ticket');
    const t = (await db.query(`${TK} AND t.id = $2`, [cid(req), i.data])).rows[0]; if (!t) return void notFound(res, 'Ticket');
    const m = (await db.query(`SELECT m.id, m.author_type, m.body, m.created_at, CASE WHEN m.author_type = 'staff' THEN 'JD Web Studios' ELSE u.full_name END AS author FROM ticket_messages m LEFT JOIN users u ON u.id = m.user_id WHERE m.ticket_id = $1 AND NOT m.is_internal ORDER BY m.created_at, m.id`, [i.data])).rows;
    res.json({ ticket: tkOut(t), messages: m.map((x) => ({ id: Number(x.id), from: x.author_type, author: x.author, body: x.body, createdAt: x.created_at })) });
  }));
  r.post('/tickets/:id/messages', writeLimiter, wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = z.object({ body: z.string().trim().min(1).max(4000) }).strict().safeParse(req.body);
    if (!i.success) return void notFound(res, 'Ticket'); if (!p.success) return void bad(res, p.error);
    const code = await db.transaction(async (tx) => {
      const t = (await tx.query('SELECT status FROM support_tickets WHERE id = $1 AND client_id = $2 FOR UPDATE', [i.data, cid(req)])).rows[0];
      if (!t) return 404; if (t.status === 'closed') return 409;
      await tx.query(`INSERT INTO ticket_messages (ticket_id, user_id, author_type, body) VALUES ($1,$2,'client',$3)`, [i.data, req.auth!.user.id, p.data.body]);
      await tx.query(`UPDATE support_tickets SET status = CASE WHEN status IN ('resolved','waiting_on_client') THEN 'open' ELSE status END, resolved_at = CASE WHEN status = 'resolved' THEN NULL ELSE resolved_at END, updated_at = now() WHERE id = $1`, [i.data]);
      return 201;
    });
    if (code === 404) return void notFound(res, 'Ticket');
    if (code === 409) return void res.status(409).json({ error: 'This request is closed. Please start a new one.' });
    res.status(201).json({ ok: true });
  }));
  return r;
}
