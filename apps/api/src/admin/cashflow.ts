import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';

const TODAY = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
const PAID = `SELECT COALESCE(sum(y.amount_paise), 0) FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL`;
/** Money received and paid out by month, plus what is still due in. Rupees only; every amount is a real payment or expense. */
export function cashFlowRouter(db: Db) {
  const r = Router();
  r.get('/reports/cash-flow', requirePermission('finance.read'), requirePermission('reports.read'), wrap(async (req, res) => {
    const n = z.coerce.number().int().min(1).max(24).catch(12).parse(req.query.months);
    const months = (await db.query(`WITH m AS (SELECT generate_series(date_trunc('month', ${TODAY}::timestamp) - ($1::int - 1) * interval '1 month', date_trunc('month', ${TODAY}::timestamp), interval '1 month') AS d)
      SELECT to_char(d, 'YYYY-MM') AS month,
        COALESCE((SELECT sum(amount_paise) FROM payments WHERE voided_at IS NULL AND date_trunc('month', paid_on::timestamp) = d), 0) AS money_in,
        COALESCE((SELECT sum(amount_paise) FROM expenses WHERE voided_at IS NULL AND payment_status = 'paid' AND date_trunc('month', expense_date::timestamp) = d), 0) AS money_out
      FROM m ORDER BY d`, [n])).rows.map((x) => ({ month: x.month, in: Number(x.money_in) / 100, out: Number(x.money_out) / 100, net: (Number(x.money_in) - Number(x.money_out)) / 100 }));
    const due = (await db.query(`SELECT bucket, sum(left_paise) AS amount, count(*) AS n FROM (
        SELECT CASE WHEN i.due_date < ${TODAY} THEN 'overdue' ELSE to_char(COALESCE(i.due_date, ${TODAY}), 'YYYY-MM') END AS bucket, i.total_paise - (${PAID}) AS left_paise
        FROM invoices i WHERE i.status = 'issued') t WHERE left_paise > 0 GROUP BY bucket ORDER BY (bucket <> 'overdue'), bucket`)).rows
      .map((x) => ({ bucket: x.bucket, amount: Number(x.amount) / 100, invoices: Number(x.n) }));
    const unpaid = Number((await db.query(`SELECT COALESCE(sum(amount_paise), 0) AS s FROM expenses WHERE voided_at IS NULL AND payment_status = 'unpaid'`)).rows[0].s) / 100;
    res.json({ months, receivables: due, unpaidExpenses: unpaid });
  }));
  return r;
}
