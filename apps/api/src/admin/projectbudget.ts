import { Router } from 'express';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';
import { MAX_PAISE, parseMoney, rupees } from './money.js';

/** An agreed project budget compared with what has been invoiced and collected. Expenses are not linked to projects yet. */
export function projectBudgetRouter(db: Db) {
  const r = Router();
  r.get('/projects/:id/finance', requirePermission('finance.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Project not found.' });
    const x = (await db.query(`SELECT p.budget_paise,
      COALESCE((SELECT sum(total_paise) FROM invoices WHERE project_id = p.id AND status = 'issued'), 0) AS invoiced,
      COALESCE((SELECT sum(y.amount_paise) FROM payments y JOIN invoices v ON v.id = y.invoice_id WHERE v.project_id = p.id AND v.status = 'issued' AND y.voided_at IS NULL), 0) AS collected
      FROM projects p WHERE p.id = $1`, [i.data])).rows[0];
    if (!x) return void res.status(404).json({ error: 'Project not found.' });
    res.json({ budget: rupees(x.budget_paise), invoiced: Number(x.invoiced) / 100, collected: Number(x.collected) / 100 });
  }));
  r.put('/projects/:id/budget', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const clear = req.body?.amount === '' || req.body?.amount === null;
    const amount = clear ? null : parseMoney(req.body?.amount);
    if (!i.success || (!clear && (amount == null || amount < 0 || amount > MAX_PAISE))) return void res.status(400).json({ error: 'Enter a valid amount, or leave it empty to remove the budget.' });
    const u = await db.query('UPDATE projects SET budget_paise = $2, updated_at = now() WHERE id = $1 RETURNING id', [i.data, amount]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Project not found.' });
    await audit(db, { userId: req.auth!.user.id, action: 'project.budget_set', entity: 'project', entityId: String(i.data), ip: req.ip });
    res.json({ ok: true });
  }));
  return r;
}
