import { taskAttachmentsRouter } from './taskattach.js';
import { googleRouter } from './google.js';
import { previewRouter } from './preview.js';
import { webAnalyticsRouter } from './webanalytics.js';
import { seoRouter } from './seo.js';
import { mediaRouter } from './media.js';
import { siteItemsRouter } from './siteitems.js';
import { blogAiRouter } from './blogai.js';
import { blogRouter } from './blog.js';
import { siteContentRouter } from './sitecontent.js';
import { aiAdminRouter } from '../ai.js';
import { testimonialsRouter } from './testimonials.js';
import { kbRouter } from './kb.js';
import { peopleRouter } from './people.js';
import { cashFlowRouter } from './cashflow.js';
import { contractsRouter } from './contracts.js';
import { clientViewRouter } from './clientview.js';
import { leaveRouter } from './leave.js';
import { projectBudgetRouter } from './projectbudget.js';
import { taskCommentsRouter } from './taskcomments.js';
import { deptPlanRouter } from './deptplan.js';
import { insightsRouter } from './insights.js';
import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { hashPassword, hashToken, newToken, passwordSchema } from '../auth/password.js';
import { config } from '../config.js';
import { crmRouter } from './crm.js';
import { projectsRouter } from './projects.js';
import { financeRouter } from './finance.js';
import { reportsRouter } from './reports.js';
import { departmentsRouter } from './departments.js';
import { recurringRouter } from './recurring.js';
import { productsRouter } from './products.js';
import { clientPortalAdminRouter } from './clientportal.js';
import { supportRouter } from './support.js';
import { groupRouter } from './group.js';
import { leadManagerRouter } from './leadmanager.js';
import { lmReportsRouter } from './lmreports.js';
import { auditLogRouter } from './auditlog.js';
import { settingsRouter } from './settings.js';
import { documentsRouter } from './documents.js';
import { marketingRouter } from './marketing.js';
import { recruitmentRouter } from './recruitment.js';
import { attendanceRouter } from './attendance.js';
import { aiProvidersRouter } from './aiproviders.js';
import { tasksViewRouter } from './tasksview.js';
import type { DeliverDeps } from '../lm/webhooks.js';
import { loadSession, requireInternal, requirePermission, wrap } from '../auth/middleware.js';

const ASSIGNABLE_ROLES = ['department_manager', 'sales', 'project_member', 'finance', 'support'] as const;

export function adminRouter(db: Db, lmDeliver?: DeliverDeps) {
  const r = Router();
  r.use(loadSession(db));
  r.use(requireInternal);

  r.use(crmRouter(db));
  r.use(clientViewRouter(db));
  r.use(blogAiRouter(db));
  r.use(blogRouter(db));
  r.use(siteItemsRouter(db));
  r.use(previewRouter(db));
  r.use(webAnalyticsRouter(db));
  r.use(googleRouter());
  r.use(seoRouter(db));
  r.use(mediaRouter(db));
  r.use(siteContentRouter(db));
  r.use(aiAdminRouter(db));
  r.use(testimonialsRouter(db));
  r.use(kbRouter(db));
  r.use(peopleRouter(db));
  r.use(cashFlowRouter(db));
  r.use(contractsRouter(db));
  r.use(insightsRouter(db));
  r.use(projectsRouter(db));
  r.use(projectBudgetRouter(db));
  r.use(leaveRouter(db));
  r.use(taskCommentsRouter(db));
  r.use(taskAttachmentsRouter(db));
  r.use(financeRouter(db));
  r.use(reportsRouter(db));
  r.use(departmentsRouter(db));
  r.use(deptPlanRouter(db));
  r.use(recurringRouter(db));
  r.use(productsRouter(db));
  r.use(clientPortalAdminRouter(db));
  r.use(supportRouter(db));
  r.use(groupRouter(db));
  r.use(leadManagerRouter(db, lmDeliver));
  r.use(lmReportsRouter(db));
  r.use(auditLogRouter(db));
  r.use(settingsRouter(db));
  r.use(documentsRouter(db));
  r.use(marketingRouter(db));
  r.use(recruitmentRouter(db));
  r.use(attendanceRouter(db));
  r.use(aiProvidersRouter(db));
  r.use(tasksViewRouter(db));

  // Names of active colleagues, for assignee pickers. Visible to any signed-in staff member.
  r.get('/team', wrap(async (_req, res) => {
    const q = await db.query(`SELECT id, full_name FROM users WHERE user_type = 'internal' AND is_active ORDER BY full_name`);
    res.json({ team: q.rows.map((u) => ({ id: u.id, fullName: u.full_name })) });
  }));

  r.get('/ping', (req, res) => res.json({ ok: true, user: req.auth!.user.email }));

  r.get('/users', requirePermission('users.manage'), wrap(async (_req, res) => {
    const q = await db.query(
      `SELECT u.id, u.email, u.full_name, u.user_type, u.is_active, u.created_at,
              COALESCE(array_agg(r.key) FILTER (WHERE r.key IS NOT NULL), '{}') AS roles
       FROM users u LEFT JOIN user_roles ur ON ur.user_id = u.id LEFT JOIN roles r ON r.id = ur.role_id
       WHERE u.user_type = 'internal' GROUP BY u.id ORDER BY u.created_at`);
    res.json({ users: q.rows.map((u) => ({ id: u.id, email: u.email, fullName: u.full_name, isActive: u.is_active, createdAt: u.created_at, roles: u.roles })) });
  }));

  const createSchema = z.object({
    email: z.string().trim().toLowerCase().email().max(254),
    fullName: z.string().trim().min(2).max(100),
    password: passwordSchema,
    roles: z.array(z.enum(ASSIGNABLE_ROLES)).min(1).max(3),
  });
  r.post('/users', requirePermission('users.manage'), wrap(async (req, res) => {
    const p = createSchema.safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: p.error.issues[0].message });
    const d = p.data;
    if ((await db.query('SELECT 1 FROM users WHERE email = $1', [d.email])).rows.length) return void res.status(409).json({ error: 'A user with this email already exists.' });
    const created = await db.query(`INSERT INTO users (email, password_hash, full_name, user_type) VALUES ($1,$2,$3,'internal') RETURNING id`,
      [d.email, await hashPassword(d.password), d.fullName]);
    const id = created.rows[0].id;
    await db.query('INSERT INTO user_roles (user_id, role_id) SELECT $1, id FROM roles WHERE key = ANY($2::text[])', [id, d.roles]);
    await audit(db, { userId: req.auth!.user.id, action: 'user.created', entity: 'user', entityId: id, ip: req.ip, meta: { roles: d.roles } });
    res.status(201).json({ id });
  }));

  r.patch('/users/:id/active', requirePermission('users.manage'), wrap(async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    const body = z.object({ isActive: z.boolean() }).safeParse(req.body);
    if (!id.success || !body.success) return void res.status(400).json({ error: 'Invalid request.' });
    if (id.data === req.auth!.user.id) return void res.status(400).json({ error: 'You cannot change your own active status.' });
    const upd = await db.query(`UPDATE users SET is_active = $1, updated_at = now() WHERE id = $2 AND user_type = 'internal'`, [body.data.isActive, id.data]);
    if (!upd.rowCount) return void res.status(404).json({ error: 'User not found.' });
    if (!body.data.isActive) await db.query('DELETE FROM sessions WHERE user_id = $1', [id.data]);
    await audit(db, { userId: req.auth!.user.id, action: body.data.isActive ? 'user.activated' : 'user.deactivated', entity: 'user', entityId: id.data, ip: req.ip });
    res.json({ ok: true });
  }));

  // No email is sent: the founder copies this one-time link and gives it to the colleague.
  r.post('/users/:id/reset-link', requirePermission('users.manage'), wrap(async (req, res) => {
    const id = z.string().uuid().safeParse(req.params.id);
    if (!id.success) return void res.status(404).json({ error: 'User not found.' });
    const u = (await db.query(`SELECT id, is_active FROM users WHERE id = $1 AND user_type = 'internal'`, [id.data])).rows[0];
    if (!u) return void res.status(404).json({ error: 'User not found.' });
    if (!u.is_active) return void res.status(400).json({ error: 'Restore this person first, then create a reset link.' });
    const token = newToken();
    await db.query(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES ($1,$2, now() + interval '24 hours')`, [id.data, hashToken(token)]);
    await audit(db, { userId: req.auth!.user.id, action: 'user.reset_link_created', entity: 'user', entityId: id.data, ip: req.ip });
    res.setHeader('Cache-Control', 'no-store');
    res.status(201).json({ link: `${config.ADMIN_URL}/reset-password?token=${token}`, expiresInHours: 24, note: 'Give this link to the person yourself. It works once.' });
  }));

  return r;
}
