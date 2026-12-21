import { Router } from 'express';
import type { Db } from '../db.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';

const TODAY = `(now() AT TIME ZONE 'Asia/Kolkata')::date`;
/** Everything JD Web Studios has with one client, with each section shown only to people allowed to see it. */
export function clientViewRouter(db: Db) {
  const r = Router();
  r.get('/clients/:id/overview', requirePermission('clients.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const can = (p: string) => req.auth!.permissions.has(p);
    if (!i.success || !(await db.query('SELECT 1 FROM clients WHERE id = $1', [i.data])).rows.length) return void res.status(404).json({ error: 'Client not found.' });
    const q = async (sql: string) => (await db.query(sql, [i.data])).rows;
    const out: Record<string, unknown> = { money: null, invoices: null, proposals: null, projects: null, tickets: null };
    if (can('finance.read')) {
      const m = (await q(`SELECT COALESCE(sum(i.total_paise), 0) AS invoiced,
          COALESCE(sum((SELECT COALESCE(sum(y.amount_paise), 0) FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL)), 0) AS paid,
          count(*) FILTER (WHERE i.due_date < ${TODAY} AND i.total_paise > (SELECT COALESCE(sum(y.amount_paise), 0) FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL)) AS overdue
        FROM invoices i WHERE i.client_id = $1 AND i.status = 'issued'`))[0];
      out.money = { invoiced: Number(m.invoiced) / 100, collected: Number(m.paid) / 100, outstanding: (Number(m.invoiced) - Number(m.paid)) / 100, overdue: Number(m.overdue) };
      out.invoices = (await q(`SELECT id, COALESCE(number, 'Draft') AS number, status, total_paise, to_char(due_date,'YYYY-MM-DD') AS due FROM invoices WHERE client_id = $1 ORDER BY id DESC LIMIT 5`))
        .map((x) => ({ id: Number(x.id), number: x.number, status: x.status, total: Number(x.total_paise) / 100, due: x.due }));
    }
    if (can('proposals.read')) out.proposals = (await q(`SELECT id, title, status, to_char(valid_until,'YYYY-MM-DD') AS valid_until FROM proposals WHERE client_id = $1 ORDER BY id DESC LIMIT 5`))
      .map((x) => ({ id: Number(x.id), title: x.title, status: x.status, validUntil: x.valid_until }));
    if (can('projects.read')) out.projects = (await q(`SELECT id, name, status, to_char(due_date,'YYYY-MM-DD') AS due FROM projects WHERE client_id = $1 AND archived_at IS NULL ORDER BY id DESC LIMIT 10`))
      .map((x) => ({ id: Number(x.id), name: x.name, status: x.status, due: x.due }));
    if (can('support.read')) out.tickets = (await q(`SELECT id, subject, status FROM support_tickets WHERE client_id = $1 ORDER BY id DESC LIMIT 5`))
      .map((x) => ({ id: Number(x.id), subject: x.subject, status: x.status }));
    res.json(out);
  }));
  return r;
}
