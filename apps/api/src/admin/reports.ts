import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { TODAY_IST, reqDate } from './common.js';
import { rupees } from './money.js';

export async function financeSummary(db: Db, from: string, to: string) {
  const one = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows[0];
  const invoiced = await one(`SELECT COALESCE(sum(total_paise),0) AS v, count(*)::int AS n FROM invoices WHERE status = 'issued' AND issue_date BETWEEN $1 AND $2`, [from, to]);
  const collected = await one(`SELECT COALESCE(sum(amount_paise),0) AS v, count(*)::int AS n FROM payments WHERE voided_at IS NULL AND paid_on BETWEEN $1 AND $2`, [from, to]);
  const exp = await one(`SELECT COALESCE(sum(amount_paise),0) AS v, COALESCE(sum(amount_paise) FILTER (WHERE payment_status = 'paid'),0) AS paid, COALESCE(sum(amount_paise) FILTER (WHERE payment_status = 'unpaid'),0) AS unpaid FROM expenses WHERE voided_at IS NULL AND expense_date BETWEEN $1 AND $2`, [from, to]);
  const recv = await one(`SELECT count(*) FILTER (WHERE total_paise - paid > 0)::int AS n, COALESCE(sum(total_paise - paid),0) AS v,
      count(*) FILTER (WHERE total_paise - paid > 0 AND due_date IS NOT NULL AND due_date < ${TODAY_IST})::int AS overdue_n,
      COALESCE(sum(total_paise - paid) FILTER (WHERE due_date IS NOT NULL AND due_date < ${TODAY_IST}),0) AS overdue_v
    FROM (SELECT i.total_paise, i.due_date, COALESCE((SELECT sum(amount_paise) FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL),0) AS paid FROM invoices i WHERE i.status = 'issued') t`);
  const rec = await one(`SELECT count(*)::int AS n, COALESCE(sum(CASE billing_interval WHEN 'monthly' THEN amount_paise ELSE amount_paise / 12.0 END),0) AS m FROM recurring_services WHERE status = 'active'`);
  const byCat = (await db.query(`SELECT category, sum(amount_paise) AS v FROM expenses WHERE voided_at IS NULL AND expense_date BETWEEN $1 AND $2 GROUP BY category ORDER BY v DESC`, [from, to])).rows;
  return {
    range: { from, to },
    invoiced: { amount: rupees(invoiced.v), count: invoiced.n, note: 'Issued invoices dated in this range, excluding voided ones.' },
    collected: { amount: rupees(collected.v), count: collected.n, note: 'Payments received in this range, excluding voided ones.' },
    expenses: { recorded: rupees(exp.v), paid: rupees(exp.paid), unpaid: rupees(exp.unpaid), byCategory: byCat.map((c) => ({ category: c.category, amount: rupees(c.v) })) },
    outstandingReceivables: { amount: rupees(recv.v), invoices: recv.n, overdueAmount: rupees(recv.overdue_v), overdueInvoices: recv.overdue_n, note: 'All unpaid balances on issued invoices as of today, regardless of range.' },
    recurring: { contractedMonthly: Math.round(Number(rec.m)) / 100, activeServices: rec.n, note: 'Monthly amount you have agreed to bill for active recurring services. It is not money received.' },
    profitEstimate: { amount: (Number(collected.v) - Number(exp.v)) / 100, note: 'Estimate only: money collected minus expenses recorded in this range. Not an accounting profit.' },
  };
}

const istMonthStart = () => { const t = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); return `${t.slice(0, 8)}01`; };
const istToday = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

export function reportsRouter(db: Db) {
  const r = Router();
  const rangeOf = (q: Record<string, unknown>) => {
    const p = z.object({ from: reqDate.default(istMonthStart()), to: reqDate.default(istToday()) }).safeParse({ from: q.from || undefined, to: q.to || undefined });
    if (!p.success) return { error: 'Use dates in YYYY-MM-DD format.' };
    if (p.data.from > p.data.to) return { error: 'The start date must be on or before the end date.' };
    if ((Date.parse(p.data.to) - Date.parse(p.data.from)) / 86400000 > 731) return { error: 'Choose a range of two years or less.' };
    return p.data;
  };

  r.get('/dashboard/finance', requirePermission('finance.read'), wrap(async (_req, res) => {
    const s = await financeSummary(db, istMonthStart(), istToday());
    const proj = (await db.query(`SELECT count(*) FILTER (WHERE status = 'active')::int AS active, count(*) FILTER (WHERE status = 'completed')::int AS completed FROM projects WHERE archived_at IS NULL`)).rows[0];
    res.json({ ...s, projects: proj });
  }));

  r.get('/reports/finance', requirePermission('finance.read'), requirePermission('reports.read'), wrap(async (req, res) => {
    const g = rangeOf(req.query); if ('error' in g) return void res.status(400).json({ error: g.error });
    res.json(await financeSummary(db, g.from, g.to));
  }));

  r.get('/reports/outstanding', requirePermission('finance.read'), wrap(async (_req, res) => {
    const rows = (await db.query(`SELECT i.id, i.number, c.name AS client_name, to_char(i.due_date,'YYYY-MM-DD') AS due_date, i.total_paise, COALESCE(pp.paid,0) AS paid,
        (i.due_date IS NOT NULL AND i.due_date < ${TODAY_IST}) AS overdue
      FROM invoices i JOIN clients c ON c.id = i.client_id LEFT JOIN LATERAL (SELECT sum(amount_paise) AS paid FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL) pp ON true
      WHERE i.status = 'issued' AND i.total_paise - COALESCE(pp.paid,0) > 0 ORDER BY i.due_date NULLS LAST, i.id`)).rows;
    res.json({ invoices: rows.map((x) => ({ id: Number(x.id), number: x.number, clientName: x.client_name, dueDate: x.due_date, total: rupees(x.total_paise), outstanding: (Number(x.total_paise) - Number(x.paid)) / 100, overdue: x.overdue })) });
  }));

  r.get('/reports/sales', requirePermission('reports.read'), wrap(async (req, res) => {
    const g = rangeOf(req.query); if ('error' in g) return void res.status(400).json({ error: g.error });
    const l = (await db.query(`SELECT count(*)::int AS created, count(*) FILTER (WHERE s.is_won)::int AS won, count(*) FILTER (WHERE s.is_lost)::int AS lost, count(*) FILTER (WHERE l.converted_client_id IS NOT NULL)::int AS converted
      FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id WHERE (l.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1 AND $2`, [g.from, g.to])).rows[0];
    const bySource = (await db.query(`SELECT source, count(*)::int AS n FROM leads WHERE (created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1 AND $2 GROUP BY source ORDER BY n DESC LIMIT 10`, [g.from, g.to])).rows;
    const pr = (await db.query(`SELECT status, count(*)::int AS n FROM projects WHERE archived_at IS NULL GROUP BY status`)).rows;
    const done = (await db.query(`SELECT count(*)::int AS n FROM projects WHERE status = 'completed' AND (completed_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1 AND $2`, [g.from, g.to])).rows[0];
    res.json({ range: g, leads: { created: l.created, won: l.won, lost: l.lost, convertedToClients: l.converted,
        conversionPercent: l.created ? Math.round((l.converted / l.created) * 100) : null, note: 'Of leads created in this range, how many have been converted to clients so far.' },
      bySource: bySource.map((s) => ({ source: s.source, count: s.n })), projects: { byStatus: Object.fromEntries(pr.map((p) => [p.status, p.n])), completedInRange: done.n } });
  }));
  return r;
}
