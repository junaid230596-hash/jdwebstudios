import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { bad, dateStr, emptyToUndef, idSchema, optText, reqDate } from './common.js';
import { divisionOk } from './departments.js';
import { MAX_PAISE, parseMoney, rupees } from './money.js';

const f = {
  clientId: idSchema, divisionId: z.preprocess(emptyToUndef, idSchema.nullish()), name: z.string().trim().min(2).max(150), amount: z.union([z.string(), z.number()]),
  interval: z.enum(['monthly', 'yearly']), startDate: reqDate, endDate: dateStr, status: z.enum(['active', 'paused', 'ended']), notes: optText(1000),
};
const create = z.object({ ...f, status: f.status.default('active') });
const patch = z.object(f).partial().omit({ clientId: true }).strict();
const SEL = `SELECT s.id, s.client_id, c.name AS client_name, s.division_id, d.name AS division_name, s.name, s.amount_paise, s.billing_interval, to_char(s.start_date,'YYYY-MM-DD') AS start_date,
  to_char(s.end_date,'YYYY-MM-DD') AS end_date, s.status, s.notes FROM recurring_services s JOIN clients c ON c.id = s.client_id LEFT JOIN divisions d ON d.id = s.division_id`;
const out = (r: any) => ({ id: Number(r.id), clientId: Number(r.client_id), clientName: r.client_name, divisionId: r.division_id, divisionName: r.division_name, name: r.name, amount: rupees(r.amount_paise),
  interval: r.billing_interval, startDate: r.start_date, endDate: r.end_date, status: r.status, notes: r.notes,
  monthlyEquivalent: Math.round(r.billing_interval === 'monthly' ? Number(r.amount_paise) : Number(r.amount_paise) / 12) / 100 });

export function recurringRouter(db: Db) {
  const r = Router(); const uid = (req: Request) => req.auth!.user.id;
  r.get('/recurring', requirePermission('finance.read'), wrap(async (_req, res) => {
    const rows = (await db.query(`${SEL} ORDER BY CASE s.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, s.id DESC LIMIT 300`)).rows.map(out);
    const mrr = rows.filter((x) => x.status === 'active').reduce((a, x) => a + x.monthlyEquivalent, 0);
    res.json({ services: rows, contractedMonthly: Math.round(mrr * 100) / 100, note: 'Contracted monthly recurring income from active services. This is what you have agreed to bill, not money received.' });
  }));
  r.post('/recurring', requirePermission('finance.write'), wrap(async (req, res) => {
    const p = create.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    const a = parseMoney(d.amount); if (!a || a > MAX_PAISE) return void res.status(400).json({ error: 'Enter a valid amount above zero.', fields: { amount: 'Enter a valid amount above zero.' } });
    if (d.endDate && d.endDate < d.startDate) return void res.status(400).json({ error: 'End date cannot be before the start date.', fields: { endDate: 'End date cannot be before the start date.' } });
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1', [d.clientId])).rows.length) return void res.status(400).json({ error: 'Choose a valid client.', fields: { clientId: 'Choose a valid client.' } });
    if (!(await divisionOk(db, d.divisionId))) return void res.status(400).json({ error: 'Choose an active department.', fields: { divisionId: 'Choose an active department.' } });
    const c = await db.query(`INSERT INTO recurring_services (client_id, division_id, name, amount_paise, billing_interval, start_date, end_date, status, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [d.clientId, d.divisionId ?? null, d.name, a, d.interval, d.startDate, d.endDate ?? null, d.status, d.notes ?? null, uid(req)]);
    await audit(db, { userId: uid(req), action: 'recurring.created', entity: 'recurring_service', entityId: String(c.rows[0].id), ip: req.ip, meta: { paise: a } }); res.status(201).json({ id: Number(c.rows[0].id) });
  }));
  r.patch('/recurring/:id', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patch.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Service not found.' }); if (!p.success) return void bad(res, p.error);
    const data: Record<string, unknown> = { ...p.data };
    if ('amount' in data) { const a = parseMoney(data.amount); if (!a || a > MAX_PAISE) return void res.status(400).json({ error: 'Enter a valid amount above zero.' }); data.amount = a; }
    if ('divisionId' in data && !(await divisionOk(db, data.divisionId as number | null))) return void res.status(400).json({ error: 'Choose an active department.' });
    const map: Record<string, string> = { divisionId: 'division_id', name: 'name', amount: 'amount_paise', interval: 'billing_interval', startDate: 'start_date', endDate: 'end_date', status: 'status', notes: 'notes' };
    const keys = Object.keys(data); if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    const cur = (await db.query(`SELECT to_char(start_date,'YYYY-MM-DD') AS s, to_char(end_date,'YYYY-MM-DD') AS e FROM recurring_services WHERE id = $1`, [i.data])).rows[0];
    if (!cur) return void res.status(404).json({ error: 'Service not found.' });
    const s = (data.startDate as string | undefined) ?? cur.s; const e = 'endDate' in data ? (data.endDate as string | null | undefined) : cur.e;
    if (e && e < s) return void res.status(400).json({ error: 'End date cannot be before the start date.' });
    await db.query(`UPDATE recurring_services SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1`, [i.data, ...keys.map((k) => data[k] ?? null)]);
    await audit(db, { userId: uid(req), action: 'recurring.updated', entity: 'recurring_service', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));
  return r;
}
