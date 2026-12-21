import { currentIssuer, issuerFor } from './issuer.js';
import { loadSettings } from './settings.js';
import { Router, type Request } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { divisionOk } from './departments.js';
import { MAX_PAISE, computeInvoice, parseMoney, parseQuantity, rupees } from './money.js';
import { TODAY_IST, bad, dateStr, emptyToUndef, idSchema, likeEscape, nextNumber, optText, paging, reqDate } from './common.js';

const num = z.union([z.string(), z.number()]);
const EXPENSE_CATEGORIES = ['hosting', 'domains', 'software', 'marketing', 'salaries', 'contractors', 'equipment', 'travel', 'office', 'taxes_fees', 'other'] as const;
const METHODS = ['cash', 'upi', 'bank_transfer', 'card', 'cheque', 'other'] as const;

const CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'AED'] as const;
const toInr = (minor: number, rate: bigint) => Number((BigInt(minor) * rate + 500_000n) / 1_000_000n); // rounds half up
const itemSchema = z.object({ description: z.string().trim().min(1).max(300), quantity: num, unitPrice: num });
const invoiceInput = z.object({
  clientId: idSchema, projectId: z.preprocess(emptyToUndef, idSchema.nullish()), divisionId: z.preprocess(emptyToUndef, idSchema.nullish()), issueDate: dateStr, dueDate: dateStr,
  items: z.array(itemSchema).max(50).default([]), discount: num.optional(), currency: z.enum(CURRENCIES).default('INR'), fxRate: num.optional(),
  taxLabel: optText(30), taxRatePercent: z.preprocess(emptyToUndef, z.coerce.number().min(0).max(100).multipleOf(0.01).nullish()), notes: optText(1000),
});

const INVOICE_SELECT = `SELECT i.id, i.number, i.client_id, c.name AS client_name, i.project_id, p.name AS project_name, i.division_id, dv.name AS division_name, i.status,
  to_char(i.issue_date,'YYYY-MM-DD') AS issue_date, to_char(i.due_date,'YYYY-MM-DD') AS due_date,
  i.subtotal_paise, i.discount_paise, i.tax_label, i.tax_rate_bp, i.tax_paise, i.total_paise, i.notes, i.void_reason, i.voided_at, i.created_at, i.currency, i.fx_rate_micro, i.original_total_minor, i.original_discount_minor,
  COALESCE(pp.paid, 0) AS paid_paise,
  (i.status = 'issued' AND i.due_date IS NOT NULL AND i.due_date < ${TODAY_IST} AND i.total_paise - COALESCE(pp.paid, 0) > 0) AS overdue
  FROM invoices i JOIN clients c ON c.id = i.client_id LEFT JOIN projects p ON p.id = i.project_id LEFT JOIN divisions dv ON dv.id = i.division_id
  LEFT JOIN LATERAL (SELECT sum(amount_paise) AS paid FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL) pp ON true`;

const invoiceOut = (r: any) => {
  const total = Number(r.total_paise), paid = Number(r.paid_paise), outstanding = r.status === 'issued' ? total - paid : 0;
  return {
    id: Number(r.id), number: r.number, clientId: Number(r.client_id), clientName: r.client_name, projectId: r.project_id == null ? null : Number(r.project_id), projectName: r.project_name, divisionId: r.division_id, divisionName: r.division_name,
    status: r.status, issueDate: r.issue_date, dueDate: r.due_date, subtotal: rupees(r.subtotal_paise), discount: rupees(r.discount_paise),
    taxLabel: r.tax_label, taxRatePercent: r.tax_rate_bp == null ? null : r.tax_rate_bp / 100, tax: rupees(r.tax_paise), total: total / 100, paid: paid / 100, outstanding: outstanding / 100,
    paymentState: r.status !== 'issued' ? r.status : paid === 0 ? 'unpaid' : paid >= total ? 'paid' : 'partial', overdue: r.overdue, currency: r.currency, fxRate: r.fx_rate_micro == null ? null : Number(r.fx_rate_micro) / 1_000_000, originalTotal: r.original_total_minor == null ? null : Number(r.original_total_minor) / 100, originalDiscount: r.original_discount_minor == null ? null : Number(r.original_discount_minor) / 100, notes: r.notes, voidReason: r.void_reason, voidedAt: r.voided_at, createdAt: r.created_at,
  };
};
const paymentOut = (r: any) => ({
  id: Number(r.id), invoiceId: Number(r.invoice_id), invoiceNumber: r.invoice_number, clientName: r.client_name, amount: rupees(r.amount_paise), paidOn: r.paid_on, method: r.method,
  reference: r.reference, notes: r.notes, receiptNumber: r.receipt_number, voidedAt: r.voided_at, voidReason: r.void_reason, recordedBy: r.recorded_by_name,
});

type Prepared = { clientId: number; projectId: number | null; divisionId: number | null; issueDate: string | null; dueDate: string | null; items: { description: string; q: number; u: number; line: number; orig: number | null }[]; currency: (typeof CURRENCIES)[number]; rateMicro: bigint | null; originalTotal: number | null; originalDiscount: number | null;
  subtotal: number; discount: number; taxLabel: string | null; taxBp: number | null; tax: number; total: number; notes: string | null };

function prepare(d: z.infer<typeof invoiceInput>): Prepared | { error: string; field: string } {
  // For a foreign currency, prices are typed in that currency and converted to rupees at the rate entered, so every report keeps working in rupees.
  let rate: bigint | null = null;
  if (d.currency !== 'INR') {
    const m = /^(\d{1,4})(?:\.(\d{1,6}))?$/.exec(String(d.fxRate ?? '').trim());
    rate = m ? BigInt(m[1]) * 1_000_000n + BigInt((m[2] ?? '').padEnd(6, '0') || 0) : null;
    if (!rate || rate <= 0n) return { error: 'Enter the exchange rate: how many rupees one unit of the currency is worth, for example 83.25.', field: 'fxRate' };
  }
  const items: { description: string; q: number; u: number; orig: number | null }[] = [];
  for (const [n, it] of d.items.entries()) {
    const q = parseQuantity(it.quantity); const orig = parseMoney(it.unitPrice);
    if (q == null) return { error: `Item ${n + 1}: quantity must be a positive number with up to 2 decimals (max 1000).`, field: 'items' };
    if (orig == null || orig > MAX_PAISE) return { error: `Item ${n + 1}: price must be a valid amount with up to 2 decimals.`, field: 'items' };
    const u = rate ? toInr(orig, rate) : orig; if (u > MAX_PAISE) return { error: `Item ${n + 1}: the price is too large once converted to rupees.`, field: 'items' };
    items.push({ description: it.description, q, u, orig: rate ? orig : null });
  }
  const discountOrig = d.discount === undefined || d.discount === '' ? 0 : parseMoney(d.discount);
  if (discountOrig == null) return { error: 'Discount must be a valid amount.', field: 'discount' };
  const discount = rate ? toInr(discountOrig, rate) : discountOrig;
  const bp = d.taxRatePercent ? Math.round(d.taxRatePercent * 100) : null;
  const t = computeInvoice(items.map((i) => ({ quantityX100: i.q, unitPaise: i.u })), discount, bp);
  if ('error' in t) return { error: t.error, field: 'discount' };
  const o = rate ? computeInvoice(items.map((i) => ({ quantityX100: i.q, unitPaise: i.orig! })), discountOrig, bp) : null;
  if (o && 'error' in o) return { error: o.error, field: 'discount' };
  if (d.issueDate && d.dueDate && d.dueDate < d.issueDate) return { error: 'Due date cannot be before the issue date.', field: 'dueDate' };
  return { clientId: d.clientId, projectId: d.projectId ?? null, divisionId: d.divisionId ?? null, issueDate: d.issueDate ?? null, dueDate: d.dueDate ?? null, currency: d.currency, rateMicro: rate, originalTotal: o && !('error' in o) ? o.total : null, originalDiscount: rate ? discountOrig : null,
    items: items.map((i, n) => ({ ...i, line: t.lines[n] })), subtotal: t.subtotal, discount: t.discount, taxLabel: bp ? (d.taxLabel || 'Tax') : null, taxBp: bp, tax: t.tax, total: t.total, notes: d.notes ?? null };
}

async function saveItems(tx: Db, invoiceId: number, items: Prepared['items']) {
  await tx.query('DELETE FROM invoice_items WHERE invoice_id = $1', [invoiceId]);
  for (const [n, it] of items.entries())
    await tx.query('INSERT INTO invoice_items (invoice_id, position, description, quantity_x100, unit_price_paise, line_total_paise, original_unit_minor) VALUES ($1,$2,$3,$4,$5,$6,$7)', [invoiceId, n, it.description, it.q, it.u, it.line, it.orig]);
}

export function financeRouter(db: Db) {
  const r = Router();
  const uid = (req: Request) => req.auth!.user.id;

  async function refsOk(p: Prepared) {
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1', [p.clientId])).rows.length) return 'Choose a valid client.';
    if (p.projectId) {
      const pj = (await db.query('SELECT division_id FROM projects WHERE id = $1 AND client_id = $2', [p.projectId, p.clientId])).rows[0];
      if (!pj) return 'That project does not belong to this client.';
      if (p.divisionId == null && pj.division_id != null) p.divisionId = pj.division_id; // inherit the project's department
    }
    if (!(await divisionOk(db, p.divisionId))) return 'Choose an active department.';
    return null;
  }
  async function loadInvoice(id: number) {
    const inv = (await db.query(`${INVOICE_SELECT} WHERE i.id = $1`, [id])).rows[0]; if (!inv) return null;
    const items = (await db.query('SELECT description, quantity_x100, unit_price_paise, line_total_paise, original_unit_minor FROM invoice_items WHERE invoice_id = $1 ORDER BY position', [id])).rows;
    const pays = (await db.query(`SELECT y.*, to_char(y.paid_on,'YYYY-MM-DD') AS paid_on, i.number AS invoice_number, c.name AS client_name, u.full_name AS recorded_by_name FROM payments y
      JOIN invoices i ON i.id = y.invoice_id JOIN clients c ON c.id = i.client_id LEFT JOIN users u ON u.id = y.recorded_by WHERE y.invoice_id = $1 ORDER BY y.paid_on, y.id`, [id])).rows;
    const issuer = await issuerFor(db, (await db.query('SELECT status, issuer FROM invoices WHERE id = $1', [id])).rows[0]);
    return { issuer, invoice: invoiceOut(inv), items: items.map((x) => ({ description: x.description, quantity: x.quantity_x100 / 100, unitPrice: Number(x.unit_price_paise) / 100, originalUnitPrice: x.original_unit_minor == null ? null : Number(x.original_unit_minor) / 100, lineTotal: Number(x.line_total_paise) / 100 })), payments: pays.map(paymentOut) };
  }

  // ---------- invoices ----------
  r.get('/invoices', requirePermission('finance.read'), wrap(async (req, res) => {
    const where: string[] = []; const params: unknown[] = [];
    if (typeof req.query.status === 'string' && ['draft', 'issued', 'void'].includes(req.query.status)) { params.push(req.query.status); where.push(`i.status = $${params.length}`); }
    const cid = idSchema.safeParse(req.query.clientId); if (cid.success) { params.push(cid.data); where.push(`i.client_id = $${params.length}`); }
    if (req.query.unpaid === '1') where.push(`i.status = 'issued' AND i.total_paise - COALESCE(pp.paid, 0) > 0`);
    if (typeof req.query.search === 'string' && req.query.search.trim()) { params.push(`%${likeEscape(req.query.search.trim().slice(0, 100))}%`); where.push(`(i.number ILIKE $${params.length} OR c.name ILIKE $${params.length})`); }
    const { page, size, offset } = paging(req.query); const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number((await db.query(`SELECT count(*) AS n FROM invoices i JOIN clients c ON c.id = i.client_id LEFT JOIN LATERAL (SELECT sum(amount_paise) AS paid FROM payments y WHERE y.invoice_id = i.id AND y.voided_at IS NULL) pp ON true ${w}`, params)).rows[0].n);
    const rows = (await db.query(`${INVOICE_SELECT} ${w} ORDER BY i.created_at DESC, i.id DESC LIMIT ${size} OFFSET ${offset}`, params)).rows;
    res.json({ invoices: rows.map(invoiceOut), total, page, pageSize: size });
  }));

  r.post('/invoices', requirePermission('finance.write'), wrap(async (req, res) => {
    const p = invoiceInput.safeParse(req.body); if (!p.success) return void bad(res, p.error);
    const pr = prepare(p.data); if ('error' in pr) return void res.status(400).json({ error: pr.error, fields: { [pr.field]: pr.error } });
    const refErr = await refsOk(pr); if (refErr) return void res.status(400).json({ error: refErr });
    const id = await db.transaction(async (tx) => {
      const c = await tx.query(`INSERT INTO invoices (client_id, project_id, division_id, issue_date, due_date, subtotal_paise, discount_paise, tax_label, tax_rate_bp, tax_paise, total_paise, notes, created_by, currency, fx_rate_micro, original_total_minor, original_discount_minor)
        VALUES ($1,$2,$13,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$14,$15,$16,$17) RETURNING id`, [pr.clientId, pr.projectId, pr.issueDate, pr.dueDate, pr.subtotal, pr.discount, pr.taxLabel, pr.taxBp, pr.tax, pr.total, pr.notes, uid(req), pr.divisionId, pr.currency, pr.rateMicro == null ? null : pr.rateMicro.toString(), pr.originalTotal, pr.originalDiscount]);
      await saveItems(tx, Number(c.rows[0].id), pr.items); return Number(c.rows[0].id);
    });
    await audit(db, { userId: uid(req), action: 'invoice.created', entity: 'invoice', entityId: String(id), ip: req.ip });
    res.status(201).json({ id });
  }));

  r.get('/invoices/:id', requirePermission('finance.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Invoice not found.' });
    const d = await loadInvoice(i.data); if (!d) return void res.status(404).json({ error: 'Invoice not found.' }); res.json(d);
  }));

  r.put('/invoices/:id', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = invoiceInput.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Invoice not found.' }); if (!p.success) return void bad(res, p.error);
    const pr = prepare(p.data); if ('error' in pr) return void res.status(400).json({ error: pr.error, fields: { [pr.field]: pr.error } });
    const refErr = await refsOk(pr); if (refErr) return void res.status(400).json({ error: refErr });
    const code = await db.transaction(async (tx) => {
      const cur = (await tx.query('SELECT status FROM invoices WHERE id = $1 FOR UPDATE', [i.data])).rows[0];
      if (!cur) return 404; if (cur.status !== 'draft') return 409;
      await tx.query(`UPDATE invoices SET client_id=$2, project_id=$3, division_id=$13, issue_date=$4, due_date=$5, subtotal_paise=$6, discount_paise=$7, tax_label=$8, tax_rate_bp=$9, tax_paise=$10, total_paise=$11, notes=$12, currency=$14, fx_rate_micro=$15, original_total_minor=$16, original_discount_minor=$17, updated_at=now() WHERE id=$1`,
        [i.data, pr.clientId, pr.projectId, pr.issueDate, pr.dueDate, pr.subtotal, pr.discount, pr.taxLabel, pr.taxBp, pr.tax, pr.total, pr.notes, pr.divisionId, pr.currency, pr.rateMicro == null ? null : pr.rateMicro.toString(), pr.originalTotal, pr.originalDiscount]);
      await saveItems(tx, i.data, pr.items); return 200;
    });
    if (code === 404) return void res.status(404).json({ error: 'Invoice not found.' });
    if (code === 409) return void res.status(409).json({ error: 'Only draft invoices can be edited. Issued invoices are locked.' });
    await audit(db, { userId: uid(req), action: 'invoice.updated', entity: 'invoice', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));

  r.delete('/invoices/:id', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Invoice not found.' });
    const d = await db.query(`DELETE FROM invoices WHERE id = $1 AND status = 'draft' RETURNING id`, [i.data]);
    if (!d.rows.length) return void res.status(409).json({ error: 'Only draft invoices can be deleted. Void an issued invoice instead.' });
    await audit(db, { userId: uid(req), action: 'invoice.draft_deleted', entity: 'invoice', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));

  r.post('/invoices/:id/issue', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Invoice not found.' });
    const issuer = await currentIssuer(db);
    const terms = Number((await loadSettings(db))['finance.default_payment_terms_days']);
    const out = await db.transaction(async (tx) => {
      const cur = (await tx.query('SELECT status, total_paise FROM invoices WHERE id = $1 FOR UPDATE', [i.data])).rows[0];
      if (!cur) return { code: 404 }; if (cur.status !== 'draft') return { code: 409 };
      const n = Number((await tx.query('SELECT count(*) AS n FROM invoice_items WHERE invoice_id = $1', [i.data])).rows[0].n);
      if (n === 0 || Number(cur.total_paise) <= 0) return { code: 400 };
      const number = await nextNumber(tx, 'invoice');
      await tx.query(`UPDATE invoices SET status = 'issued', number = $2, issue_date = COALESCE(issue_date, ${TODAY_IST}),
        due_date = COALESCE(due_date, COALESCE(issue_date, ${TODAY_IST}) + $3::int), issuer = $4::jsonb, updated_at = now() WHERE id = $1`, [i.data, number, terms, JSON.stringify(issuer)]);
      return { code: 200, number };
    });
    if (out.code === 404) return void res.status(404).json({ error: 'Invoice not found.' });
    if (out.code === 409) return void res.status(409).json({ error: 'This invoice has already been issued.' });
    if (out.code === 400) return void res.status(400).json({ error: 'Add at least one item with a total above zero before issuing.' });
    await audit(db, { userId: uid(req), action: 'invoice.issued', entity: 'invoice', entityId: String(i.data), ip: req.ip, meta: { number: out.number } });
    res.json({ number: out.number });
  }));

  r.post('/invoices/:id/void', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = z.object({ reason: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Invoice not found.' }); if (!p.success) return void res.status(400).json({ error: 'Give a reason (at least 3 characters).' });
    const code = await db.transaction(async (tx) => {
      const cur = (await tx.query('SELECT status FROM invoices WHERE id = $1 FOR UPDATE', [i.data])).rows[0];
      if (!cur) return 404; if (cur.status !== 'issued') return 409;
      if ((await tx.query('SELECT 1 FROM payments WHERE invoice_id = $1 AND voided_at IS NULL', [i.data])).rows.length) return 422;
      await tx.query(`UPDATE invoices SET status = 'void', void_reason = $2, voided_at = now(), updated_at = now() WHERE id = $1`, [i.data, p.data.reason]); return 200;
    });
    if (code === 404) return void res.status(404).json({ error: 'Invoice not found.' });
    if (code === 409) return void res.status(409).json({ error: 'Only issued invoices can be voided.' });
    if (code === 422) return void res.status(409).json({ error: 'Void the payments on this invoice first.' });
    await audit(db, { userId: uid(req), action: 'invoice.voided', entity: 'invoice', entityId: String(i.data), ip: req.ip, meta: { reason: p.data.reason } }); res.json({ ok: true });
  }));

  // ---------- payments ----------
  r.post('/invoices/:id/payments', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id);
    const p = z.object({ amount: num, paidOn: reqDate, method: z.enum(METHODS), reference: optText(100), notes: optText(500) }).safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Invoice not found.' }); if (!p.success) return void bad(res, p.error);
    const amount = parseMoney(p.data.amount);
    if (!amount || amount <= 0 || amount > MAX_PAISE) return void res.status(400).json({ error: 'Enter a valid amount above zero.', fields: { amount: 'Enter a valid amount above zero.' } });
    const out = await db.transaction(async (tx) => {
      const inv = (await tx.query(`SELECT status, total_paise, ${TODAY_IST} > $2::date AS future FROM invoices WHERE id = $1 FOR UPDATE`, [i.data, p.data.paidOn])).rows[0];
      if (!inv) return { code: 404 }; if (inv.status !== 'issued') return { code: 409 };
      if (p.data.paidOn > new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })) return { code: 422 };
      const paid = Number((await tx.query('SELECT COALESCE(sum(amount_paise),0) AS s FROM payments WHERE invoice_id = $1 AND voided_at IS NULL', [i.data])).rows[0].s);
      const outstanding = Number(inv.total_paise) - paid;
      if (amount > outstanding) return { code: 400, outstanding };
      const receipt = await nextNumber(tx, 'receipt');
      const ins = await tx.query(`INSERT INTO payments (invoice_id, amount_paise, paid_on, method, reference, notes, receipt_number, recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [i.data, amount, p.data.paidOn, p.data.method, p.data.reference ?? null, p.data.notes ?? null, receipt, uid(req)]);
      return { code: 201, id: Number(ins.rows[0].id), receipt };
    });
    if (out.code === 404) return void res.status(404).json({ error: 'Invoice not found.' });
    if (out.code === 409) return void res.status(409).json({ error: 'Payments can only be recorded on issued invoices.' });
    if (out.code === 422) return void res.status(400).json({ error: 'The payment date cannot be in the future.', fields: { paidOn: 'The payment date cannot be in the future.' } });
    if (out.code === 400) return void res.status(400).json({ error: `Amount is more than the outstanding balance (₹${(out.outstanding! / 100).toFixed(2)}).`, fields: { amount: 'More than the outstanding balance.' } });
    await audit(db, { userId: uid(req), action: 'payment.recorded', entity: 'payment', entityId: String(out.id), ip: req.ip, meta: { invoiceId: i.data, receipt: out.receipt, paise: amount } });
    res.status(201).json({ id: out.id, receiptNumber: out.receipt });
  }));

  r.post('/payments/:id/void', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = z.object({ reason: z.string().trim().min(3).max(300) }).safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Payment not found.' }); if (!p.success) return void res.status(400).json({ error: 'Give a reason (at least 3 characters).' });
    const u = await db.query(`UPDATE payments SET voided_at = now(), void_reason = $2 WHERE id = $1 AND voided_at IS NULL RETURNING id`, [i.data, p.data.reason]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Payment not found or already voided.' });
    await audit(db, { userId: uid(req), action: 'payment.voided', entity: 'payment', entityId: String(i.data), ip: req.ip, meta: { reason: p.data.reason } }); res.json({ ok: true });
  }));

  r.get('/payments', requirePermission('finance.read'), wrap(async (req, res) => {
    const rows = (await db.query(`SELECT y.*, to_char(y.paid_on,'YYYY-MM-DD') AS paid_on, i.number AS invoice_number, c.name AS client_name, u.full_name AS recorded_by_name FROM payments y
      JOIN invoices i ON i.id = y.invoice_id JOIN clients c ON c.id = i.client_id LEFT JOIN users u ON u.id = y.recorded_by ORDER BY y.paid_on DESC, y.id DESC LIMIT 100`)).rows;
    res.json({ payments: rows.map(paymentOut) });
  }));

  // ---------- expenses ----------
  const eFields = { category: z.enum(EXPENSE_CATEGORIES), amount: num, expenseDate: reqDate, vendor: optText(150), description: optText(500), paymentStatus: z.enum(['paid', 'unpaid']), divisionId: z.preprocess(emptyToUndef, idSchema.nullish()) };
  const createExpense = z.object({ ...eFields, paymentStatus: eFields.paymentStatus.default('paid') });
  const patchExpense = z.object(eFields).partial().strict();
  const expenseOut = (x: any) => ({ id: Number(x.id), category: x.category, amount: rupees(x.amount_paise), expenseDate: x.expense_date, vendor: x.vendor, description: x.description, paymentStatus: x.payment_status, divisionId: x.division_id });
  const ESEL = `SELECT id, category, amount_paise, to_char(expense_date,'YYYY-MM-DD') AS expense_date, vendor, description, payment_status, division_id FROM expenses`;

  r.get('/expenses', requirePermission('finance.read'), wrap(async (req, res) => {
    const where = ['voided_at IS NULL']; const params: unknown[] = [];
    const from = reqDate.safeParse(req.query.from); if (from.success) { params.push(from.data); where.push(`expense_date >= $${params.length}`); }
    const to = reqDate.safeParse(req.query.to); if (to.success) { params.push(to.data); where.push(`expense_date <= $${params.length}`); }
    if (typeof req.query.category === 'string' && (EXPENSE_CATEGORIES as readonly string[]).includes(req.query.category)) { params.push(req.query.category); where.push(`category = $${params.length}`); }
    if (req.query.paymentStatus === 'paid' || req.query.paymentStatus === 'unpaid') { params.push(req.query.paymentStatus); where.push(`payment_status = $${params.length}`); }
    const rows = (await db.query(`${ESEL} WHERE ${where.join(' AND ')} ORDER BY expense_date DESC, id DESC LIMIT 500`, params)).rows;
    res.json({ expenses: rows.map(expenseOut), totalAmount: rows.reduce((a, x) => a + Number(x.amount_paise), 0) / 100 });
  }));
  r.post('/expenses', requirePermission('finance.write'), wrap(async (req, res) => {
    const p = createExpense.safeParse(req.body); if (!p.success) return void bad(res, p.error);
    const a = parseMoney(p.data.amount); if (!a || a > MAX_PAISE) return void res.status(400).json({ error: 'Enter a valid amount above zero.', fields: { amount: 'Enter a valid amount above zero.' } });
    if (!(await divisionOk(db, p.data.divisionId))) return void res.status(400).json({ error: 'Choose an active department.', fields: { divisionId: 'Choose an active department.' } });
    const c = await db.query(`INSERT INTO expenses (category, amount_paise, expense_date, vendor, description, payment_status, recorded_by, division_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [p.data.category, a, p.data.expenseDate, p.data.vendor ?? null, p.data.description ?? null, p.data.paymentStatus, uid(req), p.data.divisionId ?? null]);
    await audit(db, { userId: uid(req), action: 'expense.created', entity: 'expense', entityId: String(c.rows[0].id), ip: req.ip, meta: { paise: a } });
    res.status(201).json({ id: Number(c.rows[0].id) });
  }));
  r.patch('/expenses/:id', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patchExpense.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Expense not found.' }); if (!p.success) return void bad(res, p.error);
    const map: Record<string, string> = { category: 'category', amount: 'amount_paise', expenseDate: 'expense_date', vendor: 'vendor', description: 'description', paymentStatus: 'payment_status', divisionId: 'division_id' };
    const data: Record<string, unknown> = { ...p.data };
    if ('amount' in data) { const a = parseMoney(data.amount); if (!a || a > MAX_PAISE) return void res.status(400).json({ error: 'Enter a valid amount above zero.', fields: { amount: 'Enter a valid amount above zero.' } }); data.amount = a; }
    const keys = Object.keys(data); if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    if ('divisionId' in data && !(await divisionOk(db, data.divisionId as number | null))) return void res.status(400).json({ error: 'Choose an active department.' });
    const u = await db.query(`UPDATE expenses SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1 AND voided_at IS NULL RETURNING id`, [i.data, ...keys.map((k) => data[k] ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Expense not found.' });
    await audit(db, { userId: uid(req), action: 'expense.updated', entity: 'expense', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));
  r.post('/expenses/:id/void', requirePermission('finance.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Expense not found.' });
    const u = await db.query('UPDATE expenses SET voided_at = now() WHERE id = $1 AND voided_at IS NULL RETURNING id', [i.data]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Expense not found.' });
    await audit(db, { userId: uid(req), action: 'expense.voided', entity: 'expense', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
  }));

  // ---------- proposals ----------
  const prFields = { clientId: idSchema, title: z.string().trim().min(2).max(150), scope: optText(4000), amount: z.preprocess(emptyToUndef, num.nullish()), status: z.enum(['draft', 'sent', 'accepted', 'rejected']), validUntil: dateStr };
  const createProposal = z.object({ ...prFields, status: prFields.status.default('draft') });
  const patchProposal = z.object(prFields).partial().omit({ clientId: true }).strict();
  const PSEL = `SELECT p.id, p.number, p.client_id, c.name AS client_name, p.title, p.scope, p.amount_paise, p.status, to_char(p.valid_until,'YYYY-MM-DD') AS valid_until, p.created_at
    FROM proposals p JOIN clients c ON c.id = p.client_id`;
  const proposalOut = (x: any) => ({ id: Number(x.id), number: x.number, clientId: Number(x.client_id), clientName: x.client_name, title: x.title, scope: x.scope, amount: rupees(x.amount_paise), status: x.status, validUntil: x.valid_until, createdAt: x.created_at });

  r.get('/proposals', requirePermission('proposals.read'), wrap(async (req, res) => {
    const params: unknown[] = []; const where: string[] = [];
    const cid = idSchema.safeParse(req.query.clientId); if (cid.success) { params.push(cid.data); where.push(`p.client_id = $${params.length}`); }
    if (typeof req.query.status === 'string' && ['draft', 'sent', 'accepted', 'rejected'].includes(req.query.status)) { params.push(req.query.status); where.push(`p.status = $${params.length}`); }
    const rows = (await db.query(`${PSEL} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.id DESC LIMIT 200`, params)).rows;
    res.json({ proposals: rows.map(proposalOut) });
  }));
  r.post('/proposals', requirePermission('proposals.write'), wrap(async (req, res) => {
    const p = createProposal.safeParse(req.body); if (!p.success) return void bad(res, p.error); const d = p.data;
    let amount: number | null = null; if (d.amount != null) { amount = parseMoney(d.amount); if (amount == null || amount > MAX_PAISE) return void res.status(400).json({ error: 'Enter a valid amount in rupees.', fields: { amount: 'Enter a valid amount in rupees.' } }); }
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1', [d.clientId])).rows.length) return void res.status(400).json({ error: 'Choose a valid client.', fields: { clientId: 'Choose a valid client.' } });
    const id = await db.transaction(async (tx) => {
      const number = await nextNumber(tx, 'proposal');
      return Number((await tx.query(`INSERT INTO proposals (number, client_id, title, scope, amount_paise, status, valid_until, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [number, d.clientId, d.title, d.scope ?? null, amount, d.status, d.validUntil ?? null, uid(req)])).rows[0].id);
    });
    await audit(db, { userId: uid(req), action: 'proposal.created', entity: 'proposal', entityId: String(id), ip: req.ip }); res.status(201).json({ id });
  }));
  r.get('/proposals/:id', requirePermission('proposals.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Proposal not found.' });
    const x = (await db.query(`${PSEL} WHERE p.id = $1`, [i.data])).rows[0]; if (!x) return void res.status(404).json({ error: 'Proposal not found.' }); res.json({ proposal: proposalOut(x) });
  }));
  r.patch('/proposals/:id', requirePermission('proposals.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = patchProposal.safeParse(req.body);
    if (!i.success) return void res.status(404).json({ error: 'Proposal not found.' }); if (!p.success) return void bad(res, p.error);
    const data: Record<string, unknown> = { ...p.data };
    if ('amount' in data) { if (data.amount == null) data.amount = null; else { const a = parseMoney(data.amount); if (a == null || a > MAX_PAISE) return void res.status(400).json({ error: 'Enter a valid amount in rupees.' }); data.amount = a; } }
    const map: Record<string, string> = { title: 'title', scope: 'scope', amount: 'amount_paise', status: 'status', validUntil: 'valid_until' };
    const keys = Object.keys(data); if (!keys.length) return void res.status(400).json({ error: 'Nothing to update.' });
    const u = await db.query(`UPDATE proposals SET ${keys.map((k, n) => `${map[k]} = $${n + 2}`).join(', ')}, updated_at = now() WHERE id = $1 RETURNING id`, [i.data, ...keys.map((k) => data[k] ?? null)]);
    if (!u.rows.length) return void res.status(404).json({ error: 'Proposal not found.' });
    await db.query(`UPDATE proposals SET issuer = $2::jsonb WHERE id = $1 AND status <> 'draft' AND issuer IS NULL`, [i.data, JSON.stringify(await currentIssuer(db))]);
    await audit(db, { userId: uid(req), action: 'proposal.updated', entity: 'proposal', entityId: String(i.data), ip: req.ip, meta: { fields: keys } }); res.json({ ok: true });
  }));
  return r;
}
