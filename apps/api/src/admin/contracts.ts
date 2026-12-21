import { Router } from 'express';
import { z } from 'zod';
import type { Db } from '../db.js';
import { audit } from '../audit.js';
import { requirePermission, wrap } from '../auth/middleware.js';
import { idSchema } from './common.js';
import { MAX_PAISE, parseMoney, rupees } from './money.js';

const STATUS = ['draft', 'active', 'expired', 'terminated'] as const;
const date = z.union([z.literal(''), z.string().date()]).optional();
const body = z.object({
  title: z.string().trim().min(2).max(150), status: z.enum(STATUS).optional(), startDate: date, endDate: date, value: z.string().max(20).optional(),
  signedUrl: z.union([z.literal(''), z.string().url().max(500).refine((u) => u.startsWith('https://'), 'Use an https link.')]).optional(), notes: z.string().trim().max(1000).optional(),
});
const COLS = `id, title, status, to_char(start_date,'YYYY-MM-DD') AS start_date, to_char(end_date,'YYYY-MM-DD') AS end_date, value_paise, signed_url, notes`;
const out = (c: any) => ({ id: Number(c.id), title: c.title, status: c.status, startDate: c.start_date, endDate: c.end_date, value: rupees(c.value_paise), signedUrl: c.signed_url, notes: c.notes });

export function contractsRouter(db: Db) {
  const r = Router();
  const money = (v?: string) => (v ? parseMoney(v) : null);
  r.get('/clients/:id/contracts', requirePermission('proposals.read'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); if (!i.success) return void res.status(404).json({ error: 'Client not found.' });
    res.json({ contracts: (await db.query(`SELECT ${COLS} FROM contracts WHERE client_id = $1 ORDER BY id DESC LIMIT 50`, [i.data])).rows.map(out) });
  }));
  r.post('/clients/:id/contracts', requirePermission('proposals.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const p = body.safeParse(req.body); const v = money(p.success ? p.data.value : undefined);
    if (!i.success || !p.success || (p.data.value && (v == null || v > MAX_PAISE))) return void res.status(400).json({ error: 'Check the title, dates, amount and that the signed link starts with https.' });
    if (!(await db.query('SELECT 1 FROM clients WHERE id = $1', [i.data])).rows.length) return void res.status(404).json({ error: 'Client not found.' });
    const d = p.data;
    try {
      const c = await db.query(`INSERT INTO contracts (client_id, title, status, start_date, end_date, value_paise, signed_url, notes, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [i.data, d.title, d.status ?? 'draft', d.startDate || null, d.endDate || null, v, d.signedUrl || null, d.notes || null, req.auth!.user.id]);
      await audit(db, { userId: req.auth!.user.id, action: 'contract.created', entity: 'contract', entityId: String(c.rows[0].id), ip: req.ip });
      res.status(201).json({ id: Number(c.rows[0].id) });
    } catch { res.status(400).json({ error: 'The end date cannot be before the start date.' }); }
  }));
  r.patch('/contracts/:id', requirePermission('proposals.write'), wrap(async (req, res) => {
    const i = idSchema.safeParse(req.params.id); const s = z.enum(STATUS).safeParse(req.body?.status); const e = date.safeParse(req.body?.endDate);
    if (!i.success || !s.success || !e.success) return void res.status(400).json({ error: 'Choose a valid status and end date.' });
    try {
      const u = await db.query(`UPDATE contracts SET status = $2, end_date = COALESCE($3::date, end_date), updated_at = now() WHERE id = $1 RETURNING id`, [i.data, s.data, e.data || null]);
      if (!u.rows.length) return void res.status(404).json({ error: 'Contract not found.' });
      await audit(db, { userId: req.auth!.user.id, action: 'contract.updated', entity: 'contract', entityId: String(i.data), ip: req.ip }); res.json({ ok: true });
    } catch { res.status(400).json({ error: 'The end date cannot be before the start date.' }); }
  }));
  return r;
}
