import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { TODAY_IST, reqDate } from './common.js';
import { rupees } from './money.js';

/** null = everything; 'none' = records with no department, or a department that has no business unit; a number = that business unit. */
export type UnitFilter = number | 'none' | null;
/** A record's business unit is its department's business unit. `col` is the record's division_id column. */
function unitSql(unit: UnitFilter, col: string, params: unknown[]): string {
  if (unit == null) return '';
  if (unit === 'none') return ` AND NOT EXISTS (SELECT 1 FROM divisions dv WHERE dv.id = ${col} AND dv.business_unit_id IS NOT NULL)`;
  params.push(unit); return ` AND EXISTS (SELECT 1 FROM divisions dv WHERE dv.id = ${col} AND dv.business_unit_id = $${params.length})`;
}

export async function financeSummary(db: Db, from: string, to: string, unit: UnitFilter = null) {
  const q = async (sql: string, base: unknown[], col: string) => { const p = [...base]; return (await db.query(sql.replace('/*U*/', unitSql(unit, col, p)), p)).rows; };
  const invoiced = (await q(`SELECT COALESCE(sum(i.total_paise),0) AS v, count(*)::int AS n FROM invoices i WHERE i.status = 'issued' AND i.issue_date BETWEEN $1 AND $2 /*U*/`, [from, to], 'i.division_id'))[0];
  const collected = (await q(`SELECT COALESCE(sum(y.amount_paise),0) AS v, count(*)::int AS n FROM payments y LEFT JOIN invoices i ON i.id = y.invoice_id WHERE y.voided_at IS NULL AND y.paid_on BETWEEN $1 AND $2 /*U*/`, [from, to], 'i.division_id'))[0];
  const exp = (await q(`SELECT COALESCE(sum(e.amount_paise),0) AS v, COALESCE(sum(e.amount_paise) FILTER (WHERE e.payment_status = 'paid'),0) AS paid, COALESCE(sum(e.amount_paise) FILTER (WHERE e.payment_status = 'unpaid'),0) AS unpaid FROM expenses e WHERE e.voided_at IS NULL AND e.expense_date BETWEEN $1 AND $2 /*U*/`, [from, to], 'e.division_id'))[0];
  const recv = (await q(`SELECT count(*) FILTER (WHERE total_paise - paid > 0)::int AS n, COALESCE(sum(total_paise - paid),0) AS v,
      count(*) FILTER (WHERE total_paise - paid > 0 AND due_date IS NOT NULL AND due_date < ${TODAY_IST})::int AS overdue_n,
      COALESCE(sum(total_paise - paid) FILTER (WHERE due_date IS NOT NULL AND due_date < ${TODAY_IST}),0) AS overdue_v
    FROM (SELECT i.total_paise, i.due_date, COALESCE((SELECT sum(amount_paise) FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL),0) AS paid FROM invoices i WHERE i.status = 'issued' /*U*/) t`, [], 'i.division_id'))[0];
  const rec = (await q(`SELECT count(*)::int AS n, COALESCE(sum(CASE r.billing_interval WHEN 'monthly' THEN r.amount_paise ELSE r.amount_paise / 12.0 END),0) AS m FROM recurring_services r WHERE r.status = 'active' /*U*/`, [], 'r.division_id'))[0];
  const byCat = await q(`SELECT e.category, sum(e.amount_paise) AS v FROM expenses e WHERE e.voided_at IS NULL AND e.expense_date BETWEEN $1 AND $2 /*U*/ GROUP BY e.category ORDER BY v DESC`, [from, to], 'e.division_id');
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

  // ?businessUnitId=3 | none | (blank = everything). Business unit comes from the record's department.
  const unitOf = async (query: Record<string, unknown>): Promise<{ unit: UnitFilter } | { error: string }> => {
    const v = typeof query.businessUnitId === 'string' ? query.businessUnitId.trim() : '';
    if (!v) return { unit: null }; if (v === 'none') return { unit: 'none' };
    if (!/^\d{1,9}$/.test(v) || !(await db.query('SELECT 1 FROM business_units WHERE id = $1', [Number(v)])).rows.length) return { error: 'Choose an existing business unit.' };
    return { unit: Number(v) };
  };

  r.get('/dashboard/finance', requirePermission('finance.read'), wrap(async (req, res) => {
    const u = await unitOf(req.query); if ('error' in u) return void res.status(400).json({ error: u.error });
    const s = await financeSummary(db, istMonthStart(), istToday(), u.unit); const pp: unknown[] = [];
    const proj = (await db.query(`SELECT count(*) FILTER (WHERE p.status = 'active')::int AS active, count(*) FILTER (WHERE p.status = 'completed')::int AS completed FROM projects p WHERE p.archived_at IS NULL${unitSql(u.unit, 'p.division_id', pp)}`, pp)).rows[0];
    res.json({ ...s, projects: proj });
  }));

  // Every business unit side by side, plus records not assigned to one. The rows add up to the overall figures.
  r.get('/reports/finance/by-unit', requirePermission('finance.read'), requirePermission('reports.read'), wrap(async (req, res) => {
    const g = rangeOf(req.query); if ('error' in g) return void res.status(400).json({ error: g.error });
    const units = (await db.query(`SELECT id, name, unit_type FROM business_units WHERE status <> 'retired' ORDER BY id`)).rows;
    const row = (s: Awaited<ReturnType<typeof financeSummary>>) => ({ invoiced: s.invoiced.amount, collected: s.collected.amount, expenses: s.expenses.recorded, outstandingReceivables: s.outstandingReceivables.amount, contractedMonthly: s.recurring.contractedMonthly, profitEstimate: s.profitEstimate.amount });
    const rows = [] as { businessUnit: { id: number | null; name: string }; figures: ReturnType<typeof row> }[];
    for (const u of units) rows.push({ businessUnit: { id: Number(u.id), name: u.name }, figures: row(await financeSummary(db, g.from, g.to, Number(u.id))) });
    rows.push({ businessUnit: { id: null, name: 'Not assigned' }, figures: row(await financeSummary(db, g.from, g.to, 'none')) });
    res.json({ range: g, rows, overall: row(await financeSummary(db, g.from, g.to)),
      note: 'A record belongs to the business unit of its department. Records with no department, or a department that is not linked to a business unit, are shown as Not assigned. Blinxot subscription income is recorded in Blinxot, not here.' });
  }));

  r.get('/reports/finance', requirePermission('finance.read'), requirePermission('reports.read'), wrap(async (req, res) => {
    const g = rangeOf(req.query); if ('error' in g) return void res.status(400).json({ error: g.error });
    const u = await unitOf(req.query); if ('error' in u) return void res.status(400).json({ error: u.error });
    res.json(await financeSummary(db, g.from, g.to, u.unit));
  }));

  r.get('/reports/outstanding', requirePermission('finance.read'), wrap(async (req, res) => {
    const u = await unitOf(req.query); if ('error' in u) return void res.status(400).json({ error: u.error }); const up: unknown[] = [];
    const rows = (await db.query(`SELECT i.id, i.number, c.name AS client_name, to_char(i.due_date,'YYYY-MM-DD') AS due_date, i.total_paise, COALESCE(pp.paid,0) AS paid,
        (i.due_date IS NOT NULL AND i.due_date < ${TODAY_IST}) AS overdue
      FROM invoices i JOIN clients c ON c.id = i.client_id LEFT JOIN LATERAL (SELECT sum(amount_paise) AS paid FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL) pp ON true
      WHERE i.status = 'issued' AND i.total_paise - COALESCE(pp.paid,0) > 0${unitSql(u.unit, 'i.division_id', up)} ORDER BY i.due_date NULLS LAST, i.id`, up)).rows;
    res.json({ invoices: rows.map((x) => ({ id: Number(x.id), number: x.number, clientName: x.client_name, dueDate: x.due_date, total: rupees(x.total_paise), outstanding: (Number(x.total_paise) - Number(x.paid)) / 100, overdue: x.overdue })) });
  }));

  r.get('/reports/sales', requirePermission('reports.read'), wrap(async (req, res) => {
    const g = rangeOf(req.query); if ('error' in g) return void res.status(400).json({ error: g.error });
    const u = await unitOf(req.query); if ('error' in u) return void res.status(400).json({ error: u.error });
    const w = (col: string, base: unknown[]) => { const p = [...base]; return { f: unitSql(u.unit, col, p), p }; };
    const w1 = w('l.division_id', [g.from, g.to]); const w2 = w('l.division_id', [g.from, g.to]); const w3 = w('p.division_id', []); const w4 = w('p.division_id', [g.from, g.to]);
    const l = (await db.query(`SELECT count(*)::int AS created, count(*) FILTER (WHERE s.is_won)::int AS won, count(*) FILTER (WHERE s.is_lost)::int AS lost, count(*) FILTER (WHERE l.converted_client_id IS NOT NULL)::int AS converted
      FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id WHERE (l.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1 AND $2${w1.f}`, w1.p)).rows[0];
    const bySource = (await db.query(`SELECT l.source, count(*)::int AS n FROM leads l WHERE (l.created_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1 AND $2${w2.f} GROUP BY l.source ORDER BY n DESC LIMIT 10`, w2.p)).rows;
    const pr = (await db.query(`SELECT p.status, count(*)::int AS n FROM projects p WHERE p.archived_at IS NULL${w3.f} GROUP BY p.status`, w3.p)).rows;
    const done = (await db.query(`SELECT count(*)::int AS n FROM projects p WHERE p.status = 'completed' AND (p.completed_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $1 AND $2${w4.f}`, w4.p)).rows[0];
    res.json({ range: g, leads: { created: l.created, won: l.won, lost: l.lost, convertedToClients: l.converted,
        conversionPercent: l.created ? Math.round((l.converted / l.created) * 100) : null, note: 'Of leads created in this range, how many have been converted to clients so far.' },
      bySource: bySource.map((s) => ({ source: s.source, count: s.n })), projects: { byStatus: Object.fromEntries(pr.map((p) => [p.status, p.n])), completedInRange: done.n } });
  }));
  return r;
}
