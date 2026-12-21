import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';
import { MAX_PAISE, parseMoney, rupees } from './money.js';

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const STATUS = ['planned', 'active', 'at_risk', 'completed', 'cancelled'] as const;
/** Monthly budget and goals for one department. */
export function deptPlanRouter(db: Db) {
  const r = Router();
  const find = async (req: Request, res: Response) => {
    const i = idSchema.safeParse(req.params.id); const perms = req.auth!.permissions;
    const d = i.success ? (await db.query(`SELECT id, org_department_id FROM divisions WHERE id = $1 AND ($2::boolean OR EXISTS
      (SELECT 1 FROM division_members m WHERE m.division_id = divisions.id AND m.user_id = $3))`, [i.data, perms.has('departments.manage'), req.auth!.user.id])).rows[0] : null;
    if (!d) res.status(404).json({ error: 'Department not found.' });
    return d;
  };
  const log = (req: Request, action: string, id: unknown) => audit(db, { userId: req.auth!.user.id, action, entity: 'department', entityId: String(id), ip: req.ip });

  r.get('/departments/:id/plan', wrap(async (req, res) => {
    const d = await find(req, res); if (!d) return;
    const m = month.safeParse(req.query.month); const first = `${m.success ? m.data : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 7)}-01`;
    let money = null;
    if (req.auth!.permissions.has('finance.read')) {
      const x = (await db.query(`SELECT (SELECT amount_paise FROM department_budgets WHERE division_id = $1 AND month = $2::date) AS budget,
        COALESCE((SELECT sum(amount_paise) FROM expenses WHERE division_id = $1 AND voided_at IS NULL AND expense_date >= $2::date AND expense_date < $2::date + interval '1 month'), 0) AS spent`, [d.id, first])).rows[0];
      money = { budget: x.budget == null ? null : Number(x.budget) / 100, spent: Number(x.spent) / 100 };
    }
    const goals = (await db.query(`SELECT id, title, status, to_char(due_on, 'YYYY-MM-DD') AS due_on FROM strategic_goals WHERE department_id = $1 ORDER BY status IN ('completed','cancelled'), due_on NULLS LAST, id`, [d.org_department_id])).rows;
    res.json({ month: first.slice(0, 7), money, goals: goals.map((g) => ({ id: Number(g.id), title: g.title, status: g.status, dueOn: g.due_on })) });
  }));

  r.put('/departments/:id/budget', requirePermission('finance.write'), wrap(async (req, res) => {
    const d = await find(req, res); if (!d) return;
    const m = month.safeParse(req.body?.month); const amount = parseMoney(req.body?.amount);
    if (!m.success || amount == null || amount < 0 || amount > MAX_PAISE) return void res.status(400).json({ error: 'Enter a month and a valid amount.' });
    await db.query(`INSERT INTO department_budgets (division_id, month, amount_paise, updated_by) VALUES ($1,$2,$3,$4)
      ON CONFLICT (division_id, month) DO UPDATE SET amount_paise = EXCLUDED.amount_paise, updated_by = EXCLUDED.updated_by, updated_at = now()`, [d.id, `${m.data}-01`, amount, req.auth!.user.id]);
    await log(req, 'department.budget_set', d.id); res.json({ ok: true });
  }));

  r.post('/departments/:id/goals', requirePermission('goals.manage'), wrap(async (req, res) => {
    const d = await find(req, res); if (!d) return;
    const p = z.object({ title: z.string().trim().min(3).max(180), dueOn: z.union([z.literal(''), z.string().date()]).optional() }).safeParse(req.body);
    if (!p.success) return void res.status(400).json({ error: 'Give the goal a title of at least 3 characters.' });
    await db.query(`INSERT INTO strategic_goals (department_id, title, due_on, status, created_by) VALUES ($1,$2,$3,'active',$4)`, [d.org_department_id, p.data.title, p.data.dueOn || null, req.auth!.user.id]);
    await log(req, 'department.goal_added', d.id); res.status(201).json({ ok: true });
  }));

  r.patch('/departments/:id/goals/:goalId', requirePermission('goals.manage'), wrap(async (req, res) => {
    const d = await find(req, res); if (!d) return;
    const g = idSchema.safeParse(req.params.goalId); const s = z.enum(STATUS).safeParse(req.body?.status);
    if (!g.success || !s.success) return void res.status(400).json({ error: 'Choose a valid status.' });
    const u = await db.query('UPDATE strategic_goals SET status = $3, updated_at = now() WHERE id = $1 AND department_id = $2 RETURNING id', [g.data, d.org_department_id, s.data]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Goal not found.' });
    await log(req, 'department.goal_updated', d.id); res.json({ ok: true });
  }));
  return r;
}
