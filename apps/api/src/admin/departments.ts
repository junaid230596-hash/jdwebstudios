import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { bad, emptyToUndef, idSchema, optText, reqDate } from './common.js';
import { rupees } from './money.js';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const unitId = z.preprocess(emptyToUndef, idSchema.nullish());
const createDept = z.object({ name: z.string().trim().min(2).max(80), description: optText(500), businessUnitId: unitId });
const patchDept = z.object({ name: z.string().trim().min(2).max(80), description: optText(500), isActive: z.boolean(), businessUnitId: z.preprocess((v) => (v === '' ? null : v), idSchema.nullable()) }).partial().strict();
async function unitOk(db: Db, id: number | null | undefined) { return !id || (await db.query(`SELECT 1 FROM business_units WHERE id = $1 AND status <> 'retired'`, [id])).rows.length > 0; }

export async function divisionOk(db: Db, id: number | null | undefined) {
  return !id || (await db.query('SELECT 1 FROM divisions WHERE id = $1 AND is_active', [id])).rows.length > 0;
}

export function departmentsRouter(db: Db) {
  const r = Router();
  const uid = (req: Request) => req.auth!.user.id;
  const isManager = (req: Request) => req.auth!.permissions.has('departments.manage');
  const canSee = async (req: Request, divisionId: number) => isManager(req) || (await db.query('SELECT 1 FROM division_members WHERE division_id = $1 AND user_id = $2', [divisionId, uid(req)])).rows.length > 0;

  // Names only, for pickers on forms. Visible to any signed-in staff member.
  r.get('/department-options', wrap(async (_req, res) => {
    const q = await db.query('SELECT id, name FROM divisions WHERE is_active ORDER BY name');
    res.json({ departments: q.rows.map((d) => ({ id: d.id, name: d.name })) });
  }));

  r.get('/departments', wrap(async (req, res) => {
    const q = await db.query(
      `SELECT d.id, d.key, d.name, d.description, d.is_active, d.business_unit_id, bu.name AS business_unit_name, (SELECT count(*)::int FROM division_members m WHERE m.division_id = d.id) AS member_count
       FROM divisions d LEFT JOIN business_units bu ON bu.id = d.business_unit_id WHERE $1::boolean OR EXISTS (SELECT 1 FROM division_members m WHERE m.division_id = d.id AND m.user_id = $2) ORDER BY d.is_active DESC, d.name`, [isManager(req), uid(req)]);
    res.json({ departments: q.rows.map((d) => ({ id: d.id, key: d.key, name: d.name, description: d.description, isActive: d.is_active, memberCount: d.member_count, businessUnitId: d.business_unit_id == null ? null : Number(d.business_unit_id), businessUnitName: d.business_unit_name })) });
  }));

  // Business units (JD Web Studios agency, Blinxot ...) for pickers and report filters. Names only; visible to any signed-in staff member.
  r.get('/business-units', wrap(async (_req, res) => {
    const q = await db.query(`SELECT id, key, name, unit_type, status FROM business_units WHERE status <> 'retired' ORDER BY id`);
    res.json({ businessUnits: q.rows.map((u) => ({ id: Number(u.id), key: u.key, name: u.name, unitType: u.unit_type, status: u.status })) });
  }));

  r.post('/departments', requirePermission('departments.manage'), wrap(async (req, res) => {
    const p = createDept.safeParse(req.body); if (!p.success) return void bad(res, p.error);
    const key = slug(p.data.name); if (key.length < 2) return void res.status(400).json({ error: 'Use a name with letters or numbers.' });
    if ((await db.query('SELECT 1 FROM divisions WHERE key = $1 OR lower(name) = lower($2)', [key, p.data.name])).rows.length) return void res.status(409).json({ error: 'A department with this name already exists.' });
    if (!(await unitOk(db, p.data.businessUnitId))) return void res.status(400).json({ error: 'Choose an existing business unit.', fields: { businessUnitId: 'Choose an existing business unit.' } });
    const c = await db.query('INSERT INTO divisions (key, name, description, business_unit_id) VALUES ($1,$2,$3,$4) RETURNING id', [key, p.data.name, p.data.description ?? null, p.data.businessUnitId ?? null]);
    await audit(db, { userId: uid(req), action: 'department.created', entity: 'department', entityId: String(c.rows[0].id), ip: req.ip });
    res.status(201).json({ id: c.rows[0].id });
  }));

  r.patch('/departments/:id', requirePermission('departments.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patchDept.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Department not found.' }); if (!p.success) return void bad(res, p.error);
    const map: Record<string, string> = { name: 'name', description: 'description', isActive: 'is_active', businessUnitId: 'business_unit_id' }; const keys = Object.keys(p.data);
    if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if ('businessUnitId' in p.data && !(await unitOk(db, p.data.businessUnitId))) return void res.status(400).json({ error: 'Choose an existing business unit.', fields: { businessUnitId: 'Choose an existing business unit.' } });
    if (p.data.name && (await db.query('SELECT 1 FROM divisions WHERE lower(name) = lower($1) AND id <> $2', [p.data.name, i.data])).rows.length) return void res.status(409).json({ error: 'A department with this name already exists.' });
    const u = await db.query(`UPDATE divisions SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')} WHERE id = $1 RETURNING id`, [i.data, ...keys.map((k) => (p.data as any)[k] ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Department not found.' });
    await audit(db, { userId: uid(req), action: 'department.updated', entity: 'department', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));

  r.put('/departments/:id/members', requirePermission('departments.manage'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = z.object({ userIds: z.array(z.string().uuid()).max(100) }).safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Department not found.' }); if (!p.success) return void res.status(400).json({ error: 'Invalid member list.' });
    const ids = [...new Set(p.data.userIds)];
    if (ids.length && (await db.query(`SELECT count(*)::int AS n FROM users WHERE id = ANY($1::uuid[]) AND is_active AND user_type = 'internal'`, [ids])).rows[0].n !== ids.length)
      return void res.status(400).json({ error: 'Every member must be an active team member.' });
    const ok = await db.transaction(async (tx) => {
      if (!(await tx.query('SELECT 1 FROM divisions WHERE id = $1 FOR UPDATE', [i.data])).rows.length) return false;
      await tx.query('DELETE FROM division_members WHERE division_id = $1', [i.data]);
      for (const u of ids) await tx.query('INSERT INTO division_members (division_id, user_id) VALUES ($1,$2)', [i.data, u]);
      return true;
    });
    if (!ok) return void res.status(404).json({ error: 'Department not found.' });
    await audit(db, { userId: uid(req), action: 'department.members_set', entity: 'department', entityId: String(i.data), ip: req.ip, meta: { count: ids.length } }); res.json({ ok: true });
  }));

  // Department detail: only for managers of the whole company or assigned members. Money only for people who may read finance.
  r.get('/departments/:id', wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Department not found.' });
    const d = (await db.query('SELECT d.id, d.key, d.name, d.description, d.is_active, d.business_unit_id, bu.name AS business_unit_name FROM divisions d LEFT JOIN business_units bu ON bu.id = d.business_unit_id WHERE d.id = $1', [i.data])).rows[0];
    if (!d || !(await canSee(req, i.data))) return void res.status(404).json({ error: 'Department not found.' }); // same answer for "missing" and "not yours"
    const perms = req.auth!.permissions;
    const members = (await db.query('SELECT u.id, u.full_name FROM division_members m JOIN users u ON u.id = m.user_id WHERE m.division_id = $1 ORDER BY u.full_name', [i.data])).rows;
    const out: Record<string, unknown> = { department: { id: d.id, name: d.name, description: d.description, isActive: d.is_active, businessUnitId: d.business_unit_id == null ? null : Number(d.business_unit_id), businessUnitName: d.business_unit_name }, members: members.map((m) => ({ id: m.id, fullName: m.full_name })) };
    if (perms.has('leads.read')) {
      const l = (await db.query(`SELECT count(*) FILTER (WHERE NOT s.is_won AND NOT s.is_lost)::int AS open, count(*) FILTER (WHERE s.is_won)::int AS won, count(*)::int AS total FROM leads l JOIN pipeline_stages s ON s.id = l.stage_id WHERE l.division_id = $1 AND l.archived_at IS NULL`, [i.data])).rows[0];
      out.leads = l;
    }
    if (perms.has('projects.read')) {
      const ps = (await db.query(`SELECT p.id, p.name, p.status, c.name AS client_name FROM projects p JOIN clients c ON c.id = p.client_id WHERE p.division_id = $1 AND p.archived_at IS NULL ORDER BY p.id DESC LIMIT 20`, [i.data])).rows;
      out.projects = ps.map((p) => ({ id: Number(p.id), name: p.name, status: p.status, clientName: p.client_name }));
    }
    if (perms.has('finance.read')) {
      const range = z.object({ from: reqDate, to: reqDate }).safeParse({ from: req.query.from || `${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }).slice(0, 8)}01`, to: req.query.to || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }) });
      if (range.success) {
        const m = (await db.query(`SELECT
          COALESCE((SELECT sum(total_paise) FROM invoices WHERE division_id = $1 AND status = 'issued' AND issue_date BETWEEN $2 AND $3),0) AS invoiced,
          COALESCE((SELECT sum(y.amount_paise) FROM payments y JOIN invoices i ON i.id = y.invoice_id WHERE i.division_id = $1 AND y.voided_at IS NULL AND y.paid_on BETWEEN $2 AND $3),0) AS collected,
          COALESCE((SELECT sum(amount_paise) FROM expenses WHERE division_id = $1 AND voided_at IS NULL AND expense_date BETWEEN $2 AND $3),0) AS expenses,
          COALESCE((SELECT sum(CASE billing_interval WHEN 'monthly' THEN amount_paise ELSE amount_paise / 12.0 END) FROM recurring_services WHERE division_id = $1 AND status = 'active'),0) AS mrr`, [i.data, range.data.from, range.data.to])).rows[0];
        out.money = { range: range.data, invoiced: rupees(m.invoiced), collected: rupees(m.collected), expensesRecorded: rupees(m.expenses), profitEstimate: (Number(m.collected) - Number(m.expenses)) / 100, contractedMonthlyRecurring: Math.round(Number(m.mrr)) / 100 };
      }
    }
    res.json(out);
  }));

  // Department performance table (finance + reports permissions)
  r.get('/reports/departments', requirePermission('finance.read'), requirePermission('reports.read'), wrap(async (req, res) => {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const p = z.object({ from: reqDate, to: reqDate }).safeParse({ from: req.query.from || `${today.slice(0, 8)}01`, to: req.query.to || today });
    if (!p.success || p.data.from > p.data.to) return void res.status(400).json({ error: 'Use dates in YYYY-MM-DD format, start before end.' });
    const { from, to } = p.data;
    const rows = (await db.query(`SELECT d.id, d.name,
        COALESCE((SELECT sum(total_paise) FROM invoices WHERE division_id IS NOT DISTINCT FROM d.id AND status = 'issued' AND issue_date BETWEEN $1 AND $2),0) AS invoiced,
        COALESCE((SELECT sum(y.amount_paise) FROM payments y JOIN invoices i ON i.id = y.invoice_id WHERE i.division_id IS NOT DISTINCT FROM d.id AND y.voided_at IS NULL AND y.paid_on BETWEEN $1 AND $2),0) AS collected,
        COALESCE((SELECT sum(amount_paise) FROM expenses WHERE division_id IS NOT DISTINCT FROM d.id AND voided_at IS NULL AND expense_date BETWEEN $1 AND $2),0) AS expenses,
        COALESCE((SELECT sum(CASE billing_interval WHEN 'monthly' THEN amount_paise ELSE amount_paise / 12.0 END) FROM recurring_services WHERE division_id IS NOT DISTINCT FROM d.id AND status = 'active'),0) AS mrr
      FROM (SELECT id, name FROM divisions UNION ALL SELECT NULL::int, 'Not assigned to a department') d ORDER BY d.id NULLS LAST`, [from, to])).rows;
    res.json({ range: { from, to }, departments: rows.map((x) => ({ id: x.id, name: x.name, invoiced: rupees(x.invoiced), collected: rupees(x.collected), expensesRecorded: rupees(x.expenses), profitEstimate: (Number(x.collected) - Number(x.expenses)) / 100, contractedMonthlyRecurring: Math.round(Number(x.mrr)) / 100 })),
      note: 'Revenue is attributed by the department chosen on each invoice. Profit estimate is collected minus recorded expenses.' });
  }));
  return r;
}
