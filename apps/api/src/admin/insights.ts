import { Router, type Request } from 'express';
import type { Db } from '../db.js';
import { wrap } from '../auth/middleware.js';
import { likeEscape } from './common.js';

const TODAY = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
/** Search, alerts and work summary. Every section is filtered by the caller's own permissions. */
export function insightsRouter(db: Db) {
  const r = Router();
  const can = (req: Request, p: string) => req.auth!.permissions.has(p);
  const count = async (sql: string) => Number((await db.query(sql)).rows[0].n);

  r.get('/search', wrap(async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 80) : '';
    const results: { type: string; label: string; to: string }[] = [];
    if (q.length >= 2) {
      for (const [perm, type, path, sql] of [
        ['leads.read', 'Lead', '/leads', `SELECT id, concat_ws(' · ', name, company) AS label FROM leads WHERE archived_at IS NULL AND (name ILIKE $1 OR company ILIKE $1)`],
        ['clients.read', 'Client', '/clients', `SELECT id, name AS label FROM clients WHERE name ILIKE $1`],
        ['projects.read', 'Project', '/projects', `SELECT id, name AS label FROM projects WHERE name ILIKE $1`],
        ['projects.read', 'Task', '/tasks', `SELECT id, title AS label FROM tasks WHERE title ILIKE $1`],
        ['finance.read', 'Invoice', '/invoices', `SELECT i.id, concat_ws(' · ', COALESCE(i.number, 'Draft'), c.name) AS label FROM invoices i JOIN clients c ON c.id = i.client_id WHERE i.number ILIKE $1 OR c.name ILIKE $1`],
      ] as const) {
        if (!can(req, perm)) continue;
        for (const x of (await db.query(`${sql} ORDER BY 1 DESC LIMIT 5`, [`%${likeEscape(q)}%`])).rows)
          results.push({ type, label: x.label, to: type === 'Task' ? path : `${path}/${x.id}` });
      }
    }
    res.json({ results });
  }));

  r.get('/alerts', wrap(async (req, res) => {
    const alerts: { label: string; count: number; to: string }[] = [];
    for (const [perm, label, to, sql] of [
      ['leads.read', 'Lead follow-ups due', '/leads', `SELECT count(*) AS n FROM leads WHERE archived_at IS NULL AND next_follow_up <= ${TODAY}`],
      ['projects.read', 'Overdue tasks', '/tasks', `SELECT count(*) AS n FROM tasks WHERE status <> 'done' AND due_date < ${TODAY}`],
      ['projects.read', 'Overdue projects', '/projects', `SELECT count(*) AS n FROM projects WHERE status IN ('planning','active','on_hold') AND due_date < ${TODAY}`],
      ['finance.read', 'Overdue invoices', '/invoices', `SELECT count(*) AS n FROM invoices i WHERE i.status = 'issued' AND i.due_date < ${TODAY} AND i.total_paise > COALESCE((SELECT sum(amount_paise) FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL), 0)`],
      ['proposals.read', 'Contracts ending within 30 days', '/clients', `SELECT count(*) AS n FROM contracts WHERE status = 'active' AND end_date BETWEEN ${TODAY} AND ${TODAY} + 30`],
      ['support.read', 'Open support tickets', '/support', `SELECT count(*) AS n FROM support_tickets WHERE status IN ('open','in_progress')`],
    ] as const) {
      if (!can(req, perm)) continue;
      const n = await count(sql); if (n) alerts.push({ label, count: n, to });
    }
    res.json({ alerts });
  }));

  r.get('/trend', wrap(async (req, res) => {
    if (!can(req, 'finance.read')) return void res.json({ months: [] });
    const rows = (await db.query(`SELECT to_char(m, 'Mon') AS month,
      COALESCE((SELECT sum(amount_paise) FROM payments WHERE voided_at IS NULL AND date_trunc('month', paid_on::timestamp) = m), 0) AS collected,
      COALESCE((SELECT sum(amount_paise) FROM expenses WHERE voided_at IS NULL AND date_trunc('month', expense_date::timestamp) = m), 0) AS expenses
      FROM generate_series(date_trunc('month', ${TODAY}::timestamp) - interval '5 months', date_trunc('month', ${TODAY}::timestamp), interval '1 month') AS m ORDER BY m`)).rows;
    res.json({ months: rows.map((x) => ({ month: x.month, collected: Number(x.collected) / 100, expenses: Number(x.expenses) / 100 })) });
  }));
  return r;
}
